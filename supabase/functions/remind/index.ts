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

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  if (CRON_SECRET && req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return new Response('no', { status: 401 });
  }

  const res = await fetch(SUPABASE_URL + '/rest/v1/streak_users?select=user_id,last_ping', { headers: headers() });
  if (!res.ok) return new Response('ok');
  const rows = await res.json();
  const day = today();

  for (const row of rows) {
    if (row.last_ping === day) continue;
    const result = await tg('sendMessage', {
      chat_id: row.user_id,
      text: '🔥 Время отметить привычки. Пара тапов — и серия живёт.',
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
