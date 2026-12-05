// @ts-nocheck
/**
 * Supabase Edge Function «pay»: PRO в Stars и сохранение прогресса привычек.
 *
 * Деплой: Dashboard → Edge Functions → Deploy a new function → имя pay →
 * вставить этот код → в настройках функции выключить «Verify JWT».
 * Секреты (Edge Functions → Secrets): BOT_TOKEN, PRICE_LIFETIME, PRICE_MONTH.
 *
 * Запрос: POST с заголовком X-Init-Data (это Telegram.WebApp.initData) и телом:
 *   {action:'sync', savedAt, state}  → {pro, plan, until, state, savedAt}
 *   {action:'status'}               → {pro, plan, until}
 *   {action:'invoice', plan}        → {url}
 */
const BOT_TOKEN = Deno.env.get('BOT_TOKEN') || '';
const PRICE_LIFETIME = Number(Deno.env.get('PRICE_LIFETIME') || 1490);
const PRICE_MONTH = Number(Deno.env.get('PRICE_MONTH') || 149);
// Как freeLimit в config.js: сколько привычек доступно без PRO.
const FREE_LIMIT = Number(Deno.env.get('FREE_LIMIT') || 3);
// Валюта разового платежа: XTR (Stars) по умолчанию, RUB — с ЮKassa.
const PAY_CURRENCY = (Deno.env.get('PAY_CURRENCY') || 'XTR').toUpperCase();
// Токен провайдера из BotFather → Payments; для Stars не нужен.
const PROVIDER_TOKEN = Deno.env.get('PROVIDER_TOKEN') || '';
const SUB_PERIOD = 2592000;
const INIT_MAX_AGE = 86400;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, x-init-data',
  'access-control-allow-methods': 'POST, OPTIONS'
};

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, CORS)
  });
}

const encoder = new TextEncoder();

async function hmac(key, data) {
  const imported = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', imported, encoder.encode(data)));
}

function toHex(bytes) {
  return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Проверка Telegram.WebApp.initData: подпись и срок годности сутки.
async function checkInitData(initData) {
  if (!initData || !BOT_TOKEN) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') || '';
  params.delete('hash');
  const check = Array.from(params.entries()).map(([key, value]) => key + '=' + value).sort().join('\n');
  const secret = await hmac(encoder.encode('WebAppData'), BOT_TOKEN);
  if (toHex(await hmac(secret, check)) !== hash) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > INIT_MAX_AGE) return null;
  try {
    const user = JSON.parse(params.get('user') || 'null');
    return user && user.id ? user : null;
  } catch (err) {
    return null;
  }
}

function headers() {
  return { apikey: SERVICE_KEY, authorization: 'Bearer ' + SERVICE_KEY, 'content-type': 'application/json' };
}

async function readRow(userId) {
  const query = '/rest/v1/streak_users?user_id=eq.' + encodeURIComponent(userId) + '&select=plan,until,state,state_at';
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

function statusOf(row) {
  if (!row) return { pro: false, plan: '', until: 0 };
  const until = row.until ? new Date(row.until).getTime() : 0;
  const pro = row.plan === 'lifetime' || (row.plan === 'monthly' && until > Date.now());
  return { pro: pro, plan: pro ? row.plan : '', until: pro && row.plan === 'monthly' ? until : 0 };
}

async function createInvoice(userId, plan) {
  const lifetime = plan === 'lifetime';
  // Подписка в Telegram бывает только в Stars (XTR), разовый платёж — в PAY_CURRENCY.
  const currency = lifetime ? PAY_CURRENCY : 'XTR';
  const price = lifetime ? PRICE_LIFETIME : PRICE_MONTH;
  const request = {
    title: lifetime ? 'Стрик PRO навсегда' : 'Стрик PRO на месяц',
    description: lifetime
      ? 'Все привычки, 3 заморозки в месяц и своё время напоминаний. Один платёж, без продлений.'
      : 'Все привычки, 3 заморозки в месяц и своё время напоминаний. Продлевается каждый месяц.',
    payload: 'pro:' + plan + ':' + userId + ':' + Date.now().toString(36),
    currency: currency,
    prices: [{
      label: lifetime ? 'PRO навсегда' : 'PRO на месяц',
      // У рублей минимальная единица — копейка, у Stars — звезда.
      amount: currency === 'RUB' ? price * 100 : price
    }]
  };
  if (!lifetime) request.subscription_period = SUB_PERIOD;
  if (PROVIDER_TOKEN) request.provider_token = PROVIDER_TOKEN;
  const res = await fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/createInvoiceLink', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request)
  });
  return res.json();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'только POST' });

  let body = {};
  try {
    body = await req.json();
  } catch (err) {
    body = {};
  }

  // Проверка «проект жив»: без initData и без изменений — чтобы Supabase не засыпал.
  if (body.action === 'ping') return json(200, { ok: true });

  const user = await checkInitData(req.headers['x-init-data'] || '');
  if (!user) return json(401, { error: 'неверная initData' });

  const action = body.action || 'sync';
  const userId = String(user.id);
  const row = await readRow(userId);
  const status = statusOf(row);

  if (action === 'invoice') {
    if (status.pro) return json(200, Object.assign({ error: 'PRO уже активен' }, status));
    const result = await createInvoice(userId, body.plan === 'monthly' ? 'monthly' : 'lifetime');
    if (!result.ok) return json(502, { error: result.description || 'Telegram не создал счёт' });
    return json(200, { url: result.result });
  }

  if (action === 'status') return json(200, status);

  // sync: сохраняем прогресс, если он свежее, и отдаём итог.
  const savedAt = Number(body.savedAt) || 0;
  const incoming = body.state && Array.isArray(body.state.habits) ? body.state : null;
  const storedAt = row && row.state_at ? new Date(row.state_at).getTime() : 0;

  // Лимит бесплатной версии проверяем и здесь: без PRO число привычек не растёт.
  // Уже существующие привычки не удаляем — иначе PRO-пользователь потерял бы их при отмене.
  if (incoming && !status.pro) {
    const before = row && row.state && Array.isArray(row.state.habits) ? row.state.habits.length : 0;
    if (incoming.habits.length > Math.max(before, FREE_LIMIT)) {
      return json(200, Object.assign({
        state: row ? row.state : null,
        savedAt: storedAt,
        over: true,
        error: 'В бесплатной версии — ' + FREE_LIMIT + ' привычки, PRO снимает лимит'
      }, status));
    }
  }

  if (incoming && savedAt > storedAt) {
    await writeRow({ user_id: userId, state: incoming, state_at: new Date(savedAt).toISOString() });
    return json(200, Object.assign({ state: incoming, savedAt: savedAt }, status));
  }

  return json(200, Object.assign({ state: row ? row.state : null, savedAt: storedAt }, status));
});
