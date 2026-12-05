// @ts-nocheck
/**
 * Supabase Edge Function «telegram»: вебхук бота.
 * Telegram сам присылает сюда обновления — поллинг не нужен.
 *
 * Деплой: Dashboard → Edge Functions → имя telegram → выключить «Verify JWT».
 * Секреты: BOT_TOKEN, WEBAPP_URL, WEBHOOK_SECRET.
 * Затем один раз откройте в браузере:
 *   https://api.telegram.org/bot<ТОКЕН>/setWebhook?url=https://<проект>.supabase.co/functions/v1/telegram&secret_token=<WEBHOOK_SECRET>
 *   &allowed_updates=["message","pre_checkout_query"]
 */
const BOT_TOKEN = Deno.env.get('BOT_TOKEN') || '';
const WEBAPP_URL = (Deno.env.get('WEBAPP_URL') || '').replace(/\/+$/, '');
const SITE = WEBAPP_URL;
const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET') || '';
// Владелец бота: только ему отвечает /stars. Пусто — команда молчит для всех.
const OWNER_ID = (Deno.env.get('OWNER_ID') || '').trim().replace(/^@/, '');
const SUB_PERIOD = 2592000;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

function headers() {
  return { apikey: SERVICE_KEY, authorization: 'Bearer ' + SERVICE_KEY, 'content-type': 'application/json' };
}

async function readRow(userId) {
  const query = '/rest/v1/streak_users?user_id=eq.' + encodeURIComponent(userId) + '&select=user_id,plan,until';
  const res = await fetch(SUPABASE_URL + query, { headers: headers() });
  if (!res.ok) return null;
  const rows = await res.json();
  return rows && rows[0] ? rows[0] : null;
}

async function writeRow(row) {
  const res = await fetch(SUPABASE_URL + '/rest/v1/streak_users?on_conflict=user_id', {
    method: 'POST',
    headers: Object.assign({ prefer: 'resolution=merge-duplicates' }, headers()),
    body: JSON.stringify(row)
  });
  return res.ok;
}

function tg(method, payload) {
  return fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/' + method, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload || {})
  }).then((res) => res.json()).catch(() => ({}));
}

function appButton(text) {
  return WEBAPP_URL ? { inline_keyboard: [[{ text: text, web_app: { url: WEBAPP_URL } }]] } : undefined;
}

function untilLabel(ms) {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long' })
    .format(new Date(ms));
}

async function onPaid(chatId, payment) {
  const parts = String(payment.invoice_payload || '').split(':');
  const plan = parts[1] === 'monthly' ? 'monthly' : 'lifetime';
  const until = plan === 'monthly'
    ? Number(payment.subscription_expiration_date || 0) * 1000 || Date.now() + SUB_PERIOD * 1000
    : 0;

  const row = (await readRow(chatId)) || {};
  await writeRow({
    user_id: Number(chatId),
    plan: plan,
    until: plan === 'monthly' ? new Date(until).toISOString() : null,
    paid_at: new Date().toISOString(),
    charge_id: payment.telegram_payment_charge_id || null,
    created_at: row.created_at || new Date().toISOString()
  });

  await tg('sendMessage', {
    chat_id: chatId,
    text: plan === 'lifetime'
      ? 'PRO навсегда включён. Все привычки, 3 заморозки в месяц и своё время напоминаний — твои. Спасибо!'
      : 'PRO на месяц включён до ' + untilLabel(until) + '. Он продлится сам, если не отменить.',
    reply_markup: appButton('Открыть «Стрик»'),
    link_preview_options: { is_disabled: true }
  });
}

// Один и тот же апдейт Telegram может прислать несколько раз: отмечаем
// обработанные, чтобы бот не отвечал по кругу.
async function seen(updateId) {
  if (!updateId) return false;
  try {
    const res = await fetch(SUPABASE_URL + '/rest/v1/streak_updates', {
      method: 'POST',
      headers: Object.assign({ prefer: 'resolution=ignore-duplicates,return=representation' }, headers()),
      body: JSON.stringify({ update_id: updateId })
    });
    if (!res.ok) return false;
    const rows = await res.json().catch(() => null);
    return Array.isArray(rows) && rows.length === 0;
  } catch (err) {
    console.error('seen:', err && err.message ? err.message : err);
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  if (WEBHOOK_SECRET && req.headers.get('x-telegram-bot-api-secret-token') !== WEBHOOK_SECRET) {
    return new Response('no', { status: 401 });
  }

  let update = {};
  try {
    update = await req.json();
  } catch (err) {
    return new Response('ok');
  }

  // Всегда отвечаем ok: иначе Telegram повторяет апдейт, и бот отвечает по кругу.
  try {
    if (!(await seen(update.update_id))) await handleUpdate(update);
  } catch (err) {
    console.error('update:', err && err.message ? err.message : err);
  }

  return new Response('ok');
});

// Что делать с апдейтом: оплата и команды.
async function handleUpdate(update) {
  if (update.pre_checkout_query) {
    const query = update.pre_checkout_query;
    const known = /^pro:(lifetime|monthly):\d+:/.test(String(query.invoice_payload || ''));
    await tg('answerPreCheckoutQuery', {
      pre_checkout_query_id: query.id,
      ok: known,
      error_message: known ? undefined : 'Неизвестный платёж'
    });
    return new Response('ok');
  }

  const message = update.message;
  if (!message || !message.chat) return new Response('ok');
  const chatId = message.chat.id;

  if (message.successful_payment) {
    await onPaid(chatId, message.successful_payment);
    return new Response('ok');
  }

  const text = (message.text || '').trim();
  // Команды принимаем и с «/», и без, и по-русски: «Старс», «баланс».
  const command = text.split(/[\s@]+/)[0].toLowerCase().replace(/^\//, '');
  const STARS = ['stars', 'старс', 'звёзды', 'звезды', 'баланс', 'balance'];

  // По правилам Telegram бот обязан отвечать на /terms и /paysupport.
  // Баланс Stars у бота: getMyStarBalance — это Bot API.
  if (STARS.indexOf(command) >= 0) {
    const from = message.from && String(message.from.id);
    if (!OWNER_ID) {
      await tg('sendMessage', {
        chat_id: chatId,
        text: 'Баланс не настроен: в секретах функции нет OWNER_ID. Добавьте его и запустите workflow.',
        link_preview_options: { is_disabled: true }
      });
      return;
    }
    if (from !== OWNER_ID) {
      await tg('sendMessage', {
        chat_id: chatId,
        text: 'Это личное: баланс показывает только владелец бота. Ваш id: ' + (from || 'неизвестен') + '. Помощь по оплате — /paysupport.',
        link_preview_options: { is_disabled: true }
      });
      return;
    }

    const answer = await tg('getMyStarBalance', {});
    const amount = answer && answer.ok ? answer.result : null;
    const reply = amount && typeof amount.amount === 'number'
      ? 'Stars у бота: ' + amount.amount + (amount.nanostar_amount ? '.' + amount.nanostar_amount : '') + '. Это ещё не рубли: вывод идёт через Fragment в TON.'
      : 'Не удалось узнать баланс: ' + ((answer && answer.description) || 'нет ответа от Telegram');
    await tg('sendMessage', {
      chat_id: chatId,
      text: reply,
      link_preview_options: { is_disabled: true }
    });
    return;
  }

  if (command === 'terms' || command === 'права') {
    await tg('sendMessage', {
      chat_id: chatId,
      text: 'Условия PRO: разовый платёж за PRO навсегда или подписка на 30 дней. Что даёт PRO, сколько стоит и как вернуть деньги — на странице ниже.',
      reply_markup: {
        inline_keyboard: [[{ text: 'Условия PRO', url: SITE + '/terms.html' }]]
      },
      link_preview_options: { is_disabled: true }
    });
    return;
  }

  if (command === 'paysupport' || command === 'support' || command === 'поддержка' || command === 'помощь') {
    await tg('sendMessage', {
      chat_id: chatId,
      text: 'Помощь по оплате: напишите сюда, что случилось, и номер платежа, если он есть (он в чеке в этом чате). Если PRO не включился после оплаты — вернём Stars на тот же аккаунт. Отвечаем в течение пары дней.',
      reply_markup: appButton('Открыть «Стрик»'),
      link_preview_options: { is_disabled: true }
    });
    return;
  }

  if (command === 'start' || command === 'help' || command === 'привет') {
    // Кнопки собираем по одной: пустая ссылка ломает всю клавиатуру.
    const buttons = [];
    if (WEBAPP_URL) buttons.push([{ text: 'Открыть «Стрик»', web_app: { url: WEBAPP_URL } }]);
    if (SITE) buttons.push([{ text: 'Что умеет «Стрик»', url: SITE + '/terms.html' }]);

    await tg('sendMessage', {
      chat_id: chatId,
      text: [
        'Привет! Это «Стрик» — трекер привычек на 30 секунд в день.',
        '',
        'Как это работает:',
        '1. Добавьте одну привычку — чтение, вода или зарядка.',
        '2. Отмечайте её одним тапом каждый день — серия растёт.',
        '3. Пропустили вчера? Заморозьте серию, чтобы она не оборвалась.',
        '',
        'Бесплатно — до 3 привычек. PRO снимает лимит, даёт 3 заморозки в месяц',
        'и своё время напоминаний. Оплата — в Telegram Stars.',
        '',
        'Нажмите кнопку ниже, чтобы начать.'
      ].join('\n'),
      reply_markup: buttons.length ? { inline_keyboard: buttons } : undefined,
      link_preview_options: { is_disabled: true }
    });
    return;
  }

  return new Response('ok');
}
