#!/usr/bin/env node
/**
 * Бот «Стрик»: ежедневное напоминание, оплата PRO в Telegram Stars и API для мини-приложения.
 * Без зависимостей: нужен Node 18+ (нативные fetch, node:http и node:crypto).
 *
 * Запуск:
 *   BOT_TOKEN=123:ABC \
 *   WEBAPP_URL=https://xxx--preview.freemilk.app \
 *   PRICE_LIFETIME=1490 PRICE_MONTH=149 \
 *   node bot/bot.mjs
 *
 * API (адрес впишите в config.js → apiUrl целиком):
 *   POST /api/pay  {action:'sync', savedAt, state} → {pro, plan, until, state, savedAt}
 *                  {action:'status'}              → {pro, plan, until}
 *                  {action:'invoice', plan}       → {url}
 *   Заголовок X-Init-Data — это Telegram.WebApp.initData, он проверяется по HMAC.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOKEN = process.env.BOT_TOKEN || '';
const WEBAPP_URL = (process.env.WEBAPP_URL || '').replace(/\/+$/, '');
const REMIND_HOUR = Number(process.env.REMIND_HOUR || 9);
const TZ = process.env.TZ || 'Europe/Moscow';
const PORT = Number(process.env.PORT || 8080);
const PRICE_LIFETIME = Number(process.env.PRICE_LIFETIME || 1490);
const PRICE_MONTH = Number(process.env.PRICE_MONTH || 149);
const SUB_PERIOD = 2592000; // 30 дней в секундах — период подписки
const INIT_MAX_AGE = 86400; // initData годна сутки

if (!TOKEN) {
  console.error('Не задан BOT_TOKEN. Получите его у @BotFather и передайте в переменной окружения.');
  process.exit(1);
}

const API = 'https://api.telegram.org/bot' + TOKEN;
const STORE = join(dirname(fileURLToPath(import.meta.url)), 'data', 'users.json');
const SECRET = createHmac('sha256', 'WebAppData').update(TOKEN).digest();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let users = new Map(); // chatId -> { chatId, firstName, addedAt, lastPing, proPlan, proUntil, paidAt, state, savedAt }
let offset = 0;
let lastRemindDay = '';

async function call(method, payload) {
  const res = await fetch(API + '/' + method, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload || {})
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) console.error(method + ':', data.description || res.status);
  return data;
}

async function loadUsers() {
  try {
    const raw = JSON.parse(await readFile(STORE, 'utf8'));
    users = new Map(raw.map((user) => [user.chatId, user]));
  } catch (err) {
    users = new Map();
  }
}

async function saveUsers() {
  await mkdir(dirname(STORE), { recursive: true });
  await writeFile(STORE, JSON.stringify([...users.values()], null, 2));
}

/* ---------- PRO ---------- */

// Навсегда: pro без срока. Подписка: pro до proUntil (мс).
function isPro(user) {
  if (!user) return false;
  if (user.proPlan === 'lifetime' && user.pro) return true;
  return Boolean(user.proUntil && user.proUntil > Date.now());
}

function statusOf(user) {
  const pro = isPro(user);
  return {
    pro: pro,
    plan: pro ? user.proPlan || 'lifetime' : '',
    until: pro && user.proPlan === 'monthly' ? user.proUntil : 0
  };
}

async function grantPro(chatId, plan, until) {
  let user = users.get(chatId);
  if (!user) {
    user = { chatId: chatId, firstName: '', addedAt: Date.now(), lastPing: '' };
    users.set(chatId, user);
  }
  user.proPlan = plan;
  user.pro = plan === 'lifetime';
  user.proUntil = plan === 'monthly' ? until || Date.now() + SUB_PERIOD * 1000 : 0;
  user.paidAt = Date.now();
  await saveUsers();
  return user;
}

// Проверка Telegram.WebApp.initData: подпись и срок годности. Возвращает пользователя или null.
function checkInitData(initData) {
  if (!initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') || '';
  params.delete('hash');
  const check = [...params.entries()].map(([key, value]) => key + '=' + value).sort().join('\n');
  const sign = createHmac('sha256', SECRET).update(check).digest('hex');
  if (sign.length !== hash.length) return null;
  if (!timingSafeEqual(Buffer.from(sign), Buffer.from(hash))) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > INIT_MAX_AGE) return null;
  try {
    const user = JSON.parse(params.get('user') || 'null');
    return user && user.id ? user : null;
  } catch (err) {
    return null;
  }
}

/* ---------- время ---------- */

function localNow() {
  const format = new Intl.DateTimeFormat('ru-RU', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false
  });
  const parts = Object.fromEntries(format.formatToParts(new Date()).map((part) => [part.type, part.value]));
  return { day: parts.year + '-' + parts.month + '-' + parts.day, hour: Number(parts.hour) };
}

function untilLabel(ms) {
  const format = new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, day: 'numeric', month: 'long' });
  return format.format(new Date(ms));
}

function appButton(text) {
  return WEBAPP_URL ? { inline_keyboard: [[{ text: text, web_app: { url: WEBAPP_URL } }]] } : undefined;
}

/* ---------- обновления ---------- */

async function onPaid(chatId, payment) {
  const parts = String(payment.invoice_payload || '').split(':');
  const plan = parts[1] === 'monthly' ? 'monthly' : 'lifetime';
  const until = plan === 'monthly'
    ? Number(payment.subscription_expiration_date || 0) * 1000 || Date.now() + SUB_PERIOD * 1000
    : 0;
  await grantPro(chatId, plan, until);

  await call('sendMessage', {
    chat_id: chatId,
    text: plan === 'lifetime'
      ? 'PRO навсегда включён. Все привычки, 3 заморозки в месяц и своё время напоминаний — твои. Спасибо!'
      : 'PRO на месяц включён до ' + untilLabel(until) + '. Он продлится сам, если не отменить.',
    reply_markup: appButton('Открыть «Стрик»'),
    link_preview_options: { is_disabled: true }
  });
}

async function handleUpdate(update) {
  if (update.pre_checkout_query) {
    const query = update.pre_checkout_query;
    const known = /^pro:(lifetime|monthly):\d+:/.test(String(query.invoice_payload || ''));
    await call('answerPreCheckoutQuery', {
      pre_checkout_query_id: query.id,
      ok: known,
      error_message: known ? undefined : 'Неизвестный платёж'
    });
    return;
  }

  const message = update.message;
  if (!message || !message.chat) return;
  const chatId = message.chat.id;

  if (message.successful_payment) {
    await onPaid(chatId, message.successful_payment);
    return;
  }

  const text = (message.text || '').trim();
  if (text.indexOf('/start') !== 0) return;

  if (!users.has(chatId)) {
    users.set(chatId, {
      chatId: chatId,
      firstName: (message.from && message.from.first_name) || '',
      addedAt: Date.now(),
      lastPing: '',
      proPlan: '',
      proUntil: 0
    });
    await saveUsers();
  }

  await call('sendMessage', {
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
    reply_markup: appButton('Открыть «Стрик»'),
    link_preview_options: { is_disabled: true }
  });
}

async function poll() {
  for (;;) {
    try {
      const data = await call('getUpdates', {
        offset: offset,
        timeout: 30,
        allowed_updates: ['message', 'pre_checkout_query']
      });
      for (const update of data.result || []) {
        offset = update.update_id + 1;
        await handleUpdate(update);
      }
    } catch (err) {
      console.error('poll:', err.message);
      await sleep(3000);
    }
  }
}

async function tick() {
  const { day, hour } = localNow();
  if (hour !== REMIND_HOUR || lastRemindDay === day) return;
  lastRemindDay = day;

  for (const user of users.values()) {
    if (user.lastPing === day) continue;
    const result = await call('sendMessage', {
      chat_id: user.chatId,
      text: '🔥 Время отметить привычки. Пара тапов — и серия живёт.',
      reply_markup: appButton('Отметить')
    });
    if (result.ok) {
      user.lastPing = day;
      await saveUsers();
    }
    await sleep(60);
  }
}

/* ---------- API для мини-приложения ---------- */

function send(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, x-init-data',
    'access-control-allow-methods': 'POST, OPTIONS',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text)
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 4096) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch (err) {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function makeInvoice(user, plan) {
  const lifetime = plan === 'lifetime';
  const request = {
    title: lifetime ? 'Стрик PRO навсегда' : 'Стрик PRO на месяц',
    description: lifetime
      ? 'Все привычки, 3 заморозки в месяц и своё время напоминаний. Один платёж, без продлений.'
      : 'Все привычки, 3 заморозки в месяц и своё время напоминаний. Продлевается каждый месяц.',
    payload: 'pro:' + plan + ':' + user.id + ':' + Date.now().toString(36),
    currency: 'XTR',
    prices: [{ label: lifetime ? 'PRO навсегда' : 'PRO на месяц', amount: lifetime ? PRICE_LIFETIME : PRICE_MONTH }]
  };
  if (!lifetime) request.subscription_period = SUB_PERIOD;
  return call('createInvoiceLink', request);
}

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type, x-init-data',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-max-age': '86400'
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');
  if (req.method !== 'POST') {
    send(res, 404, { error: 'not found' });
    return;
  }

  const user = checkInitData(String(req.headers['x-init-data'] || ''));
  if (!user) {
    send(res, 401, { error: 'bad init data' });
    return;
  }

  if (url.pathname === '/api/pay') {
    const body = await readBody(req);
    const action = String(body.action || 'sync');
    const record = users.get(user.id);
    const status = statusOf(record);

    if (action === 'invoice') {
      if (isPro(record)) { send(res, 200, { error: 'PRO уже активен' }); return; }
      const result = await makeInvoice(user, body.plan === 'monthly' ? 'monthly' : 'lifetime');
      if (!result.ok) {
        send(res, 502, { error: result.description || 'Telegram не создал счёт' });
        return;
      }
      send(res, 200, { url: result.result });
      return;
    }

    if (action === 'status') { send(res, 200, status); return; }

    // sync: сохраняем прогресс, если он свежее, и отдаём итог.
    const savedAt = Number(body.savedAt) || 0;
    const state = body.state && Array.isArray(body.state.habits) ? body.state : null;
    if (!record) {
      const created = {
        chatId: Number(user.id),
        firstName: user.first_name || '',
        addedAt: Date.now(),
        lastPing: '',
        proPlan: '',
        proUntil: 0,
        state: state,
        savedAt: savedAt
      };
      users.set(created.chatId, created);
      await saveUsers();
      send(res, 200, Object.assign({ state: state, savedAt: savedAt }, statusOf(created)));
      return;
    }
    const storedAt = Number(record.savedAt) || 0;
    if (state && savedAt > storedAt) {
      record.state = state;
      record.savedAt = savedAt;
      await saveUsers();
      send(res, 200, Object.assign({ state: state, savedAt: savedAt }, status));
      return;
    }
    send(res, 200, Object.assign({ state: record.state || null, savedAt: storedAt }, status));
    return;
  }

  send(res, 404, { error: 'not found' });
});

await loadUsers();
server.listen(PORT, '0.0.0.0', () => console.log('API слушает 0.0.0.0:' + PORT));
setInterval(() => { tick().catch((err) => console.error('tick:', err.message)); }, 60 * 1000);
poll();
