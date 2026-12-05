# Сервер на Supabase: сохранение, бот и оплата

Что это даёт: прогресс привычек и платная подписка лежат в базе Supabase, а не только в телефоне.
Бот работает без своего сервера: Telegram сам присылает обновления на вебхук.

Нужно всё делать в браузере на телефоне — терминал не нужен.

## 1. Проект и таблица

1. [supabase.com](https://supabase.com) → New project → имя, регион ближе к вам, пароль базы.
2. SQL Editor → New query → вставьте [schema.sql](schema.sql) → Run.

## 2. Секреты

Edge Functions → Secrets (или Project Settings → Edge Functions → Secrets), добавьте:

| Имя | Значение |
| --- | --- |
| `BOT_TOKEN` | токен из [@BotFather](https://t.me/BotFather) |
| `WEBAPP_URL` | `https://zhs6s24wsn-hue.github.io/Streak/` |
| `PRICE_LIFETIME` | `1490` |
| `PRICE_MONTH` | `149` |
| `WEBHOOK_SECRET` | любая длинная строка, например 30 случайных символов |
| `CRON_SECRET` | другая длинная строка |
| `OWNER_ID` | ваш номер в Telegram: только вам отвечает `/stars` с балансом |
| `TZ` | `Europe/Moscow` |

## 3. Функции

Код уже в репозитории, вставлять его руками не нужно — выкладывает GitHub Actions,
workflow [.github/workflows/supabase.yml](../.github/workflows/supabase.yml).

1. [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens) → Generate new token.
2. GitHub → Settings → Secrets and variables → Actions → New repository secret, две:
   `SUPABASE_ACCESS_TOKEN` — токен из пункта 1, `SUPABASE_PROJECT_REF` — Reference ID проекта.
3. GitHub → Actions → **Supabase** → **Run workflow**. Через минуту запуск зелёный,
   функции появляются в Supabase → Edge Functions (проверка JWT выключается workflow).

| Имя | Файл | Зачем |
| --- | --- | --- |
| `pay` | [pay/index.ts](functions/pay/index.ts) | синк прогресса, статус PRO, счёт в Stars |
| `telegram` | [telegram/index.ts](functions/telegram/index.ts) | вебхук: оплата и `/start` |
| `remind` | [remind/index.ts](functions/remind/index.ts) | ежедневное напоминание |

Дальше функции обновляются сами: пуш, меняющий `supabase/functions/`, перевыкладывает их.
Если запуск красный — откройте его: причина обычно в `SUPABASE_PROJECT_REF` или в токене без прав.
Выложить руками тоже можно: Edge Functions → Deploy a new function → имя → вставить код →
выключить «Verify JWT» → Deploy.

## 4. Вебхук бота

Один раз откройте в браузере, подставив токен, адрес проекта и `WEBHOOK_SECRET`:

```
https://api.telegram.org/bot<ТОКЕН>/setWebhook?url=https://<проект>.supabase.co/functions/v1/telegram&secret_token=<WEBHOOK_SECRET>&allowed_updates=["message","pre_checkout_query"]
```

Ответ должен быть `{"ok":true,"result":true,"description":"Webhook was set"}`.
Проверить: `.../getWebhookInfo`. Если вы запускали `bot/bot.mjs`, сначала остановите его —
Telegram не отдаёт обновления и по вебхуку, и по поллингу одновременно.

## 5. Напоминание по расписанию

Database → Extensions → включите `pg_cron` и `pg_net`. Затем SQL Editor:

```sql
select cron.schedule('streak-remind', '0 6 * * *', $job$
  select net.http_post(
    url := 'https://<проект>.supabase.co/functions/v1/remind',
    headers := '{"content-type":"application/json","x-cron-secret":"<CRON_SECRET>"}'::jsonb,
    body := '{}'::jsonb
  );
$job$);
```

`0 6 * * *` — это 6:00 UTC, то есть 9:00 по Москве. Проверить: `select * from cron.job;`.

## 6. Подключить приложение

В `config.js`:

```js
apiUrl: 'https://<проект>.supabase.co/functions/v1/pay',
```

После этого кнопка в приложении должна показывать «Купить навсегда · 1490 Stars»,
а прогресс — синхронизироваться. Первая настоящая покупка и есть проверка: если PRO не появился,
вернуть Stars можно по `charge_id` из таблицы `streak_users` запросом
`https://api.telegram.org/bot<ТОКЕН>/refundStarPayment?user_id=<id>&telegram_payment_charge_id=<charge_id>`.

## Что важно знать

- Функции без «Verify JWT» открыты для всех, поэтому каждая проверяет `initData`
  (или секретный заголовок у `remind`). Без этого чужой запрос включит себе PRO.
- Бесплатный проект Supabase засыпает без активности; ежедневный `remind` её создаёт.
  Если проект всё же заснул, разбудите его в дашборде: пока он спит, оплата не подтверждается.
- Синк — «последняя запись важнее», привычки объединяются по id. Если два устройства
  правят одновременно, пара отметок может потеряться.
- У `streak_users` нет политик доступа: читать и писать может только сервисный ключ,
  то есть функции. Ключ `anon` таблицу не видит.
- Возврат: в `streak_users` лежит `charge_id` — по нему `refundStarPayment` возвращает Stars.
  Покупка записывается только после `successful_payment`, поэтому «оплатил и ничего» видно в таблице.
