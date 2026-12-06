// @ts-nocheck
/**
 * Supabase Edge Function «remind»: ежедневное напоминание всем, кому ещё не писали сегодня.
 * Запускается по расписанию (pg_cron + pg_net, см. supabase/schema.sql).
 *
 * Деплой: Dashboard → Edge Functions → имя remind → выключить «Verify JWT».
 * Секреты: BOT_TOKEN, WEBAPP_URL, CRON_SECRET, TZ.
 */
const BOT_TOKEN = Deno.env.get('BOT_TOKEN') || '';
const WEBAPP_URL = (Deno.env.get('WEBAPP_URL') || '').replace(/\/+$/, '');
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const TZ = Deno.env.get('TZ') || 'Europe/Moscow';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

function headers() {
  return { apikey: SERVICE_KEY, authorization: 'Bearer ' + SERVICE_KEY, 'content-type': 'application/json' };
}

function today() {
  const format = new Intl.DateTimeFormat('ru-RU', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const parts = Object.fromEntries(format.formatToParts(new Date()).map((part) => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

function tg(method, payload) {
  return fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/' + method, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload || {})
  }).then((res) => res.json()).catch(() => ({}));
}

// Факты об отказе: что восстановилось к этому сроку (дни).
const SMOKE_FACTS = [
  { d: 0, t: 'Через 20 минут пульс и давление приходят в норму' },
  { d: 1, t: 'Через 12 часов угарный газ в крови падает до нормы' },
  { d: 2, t: 'Через сутки сердце и сосуды получают меньше нагрузки' },
  { d: 3, t: 'Никотин вышел, вкус и запах возвращаются' },
  { d: 7, t: 'Неделя: дышать легче, бронхи расслабились' },
  { d: 14, t: 'Две недели: кровообращение и лёгкие работают лучше' },
  { d: 30, t: 'Месяц: кашель и одышка уходят, лёгкие чище' },
  { d: 90, t: 'Три месяца: функция лёгких прибавила до 10%' },
  { d: 365, t: 'Год: риск болезней сердца вдвое ниже' },
  { d: 1825, t: 'Пять лет: риск инсульта как у некурящих' }
];

const SNUS_FACTS = [
  { d: 0, t: 'Через час никотин в крови начинает падать' },
  { d: 1, t: 'Сутки: никотина нет, пульс и давление ровнее' },
  { d: 3, t: 'Три дня: дёсны и слизистая перестают неметь' },
  { d: 7, t: 'Неделя: вкус и запах острее, тяга слабее' },
  { d: 14, t: 'Две недели: дёсны заживают, слюна в норме' },
  { d: 30, t: 'Месяц: пульс и давление спокойнее, сон глубже' },
  { d: 90, t: 'Три месяца: дёсны восстановились, налёт уходит' },
  { d: 365, t: 'Год: риск болезней дёсен и сердца ниже' }
];

const WINE_FACTS = [
  { d: 0, t: 'Через 24 часа организм вывел продукты распада' },
  { d: 2, t: 'Два дня: сон глубже, тревога ниже' },
  { d: 7, t: 'Неделя: печень начинает восстанавливаться' },
  { d: 30, t: 'Месяц: давление и вес стабильнее' },
  { d: 90, t: 'Три месяца: сон и настроение ровнее' },
  { d: 365, t: 'Год: печень и сердце заметно здоровее' }
];

const CHEERS = ['Ты молодец.', 'Так держать.', 'Это не случайность — это ты.'];

// Текст про отказ: сколько дней без привычки и что уже восстановилось.
function quitText(state) {
  const habits = state && Array.isArray(state.habits) ? state.habits : [];
  let best = null;
  for (const habit of habits) {
    if (!habit || !habit.quitAt) continue;
    const days = Math.max(0, Math.floor((Date.now() - Number(habit.quitAt)) / 86400000));
    if (!best || days > best.days) best = { days: days, habit: habit };
  }
  if (!best) return '';

  const list = best.habit.icon === 'wine'
    ? WINE_FACTS
    : best.habit.icon === 'snus' ? SNUS_FACTS : SMOKE_FACTS;
  let fact = list[0].t;
  for (const item of list) if (best.days >= item.d) fact = item.t;

  const cheer = best.days >= 1 ? ' ' + CHEERS[best.days % CHEERS.length] : '';
  const since = best.days > 0
    ? best.days + ' дн. без «' + best.habit.name + '»'
    : 'меньше дня без «' + best.habit.name + '»';
  return since + '. ' + fact + '.' + cheer;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  if (CRON_SECRET && req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return new Response('no', { status: 401 });
  }

  const res = await fetch(SUPABASE_URL + '/rest/v1/streak_users?select=user_id,last_ping,state', { headers: headers() });
  if (!res.ok) return new Response('ok');
  const rows = await res.json();
  const day = today();

  for (const row of rows) {
    if (row.last_ping === day) continue;
    const quit = quitText(row.state);
    const result = await tg('sendMessage', {
      chat_id: row.user_id,
      text: quit
        ? '🔥 ' + quit + '\n\nОтметь остальные привычки — пара тапов.'
        : '🔥 Время отметить привычки. Пара тапов — и серия живёт.',
      reply_markup: WEBAPP_URL ? { inline_keyboard: [[{ text: 'Отметить', web_app: { url: WEBAPP_URL } }]] } : undefined,
      link_preview_options: { is_disabled: true }
    });
    if (result.ok) {
      await fetch(SUPABASE_URL + '/rest/v1/streak_users?user_id=eq.' + row.user_id, {
        method: 'PATCH',
        headers: Object.assign({ prefer: 'return=minimal' }, headers()),
        body: JSON.stringify({ last_ping: day })
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }

  return new Response('ok');
});
