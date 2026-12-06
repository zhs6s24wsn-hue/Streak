# Как подключить бота по шагам

Всё делается с телефона в браузере, терминал не нужен. Идти по порядку: каждый шаг
заканчивается проверкой, без неё дальше смысла нет.

Что понадобится: Telegram, аккаунт на [supabase.com](https://supabase.com) (бесплатный) и
доступ к этому проекту в приложении.

## Что делает workflow, а что вы

Кнопка **Run workflow** в [.github/workflows/supabase.yml](../.github/workflows/supabase.yml) делает
шаги 3–8 сама: выполняет SQL (таблица и `charge_id`), ставит секреты функций, выкладывает функции,
ставит вебхук, включает расписание и вписывает `apiUrl` и `botUsername` в `config.js` (юзернейм
берёт у Telegram через `getMe`). От вас нужны только аккаунты и четыре секрета GitHub:

| Секрет GitHub | Где взять |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens) → Generate new token |
| `SUPABASE_PROJECT_REF` | Supabase → Settings → General → Reference ID |
| `BOT_TOKEN` | [@BotFather](https://t.me/BotFather) → `/newbot` (или токен уже созданного) |
| `WEBHOOK_SECRET` | придумайте сами, 30 символов, например `streakHook7f3k9x2m8q4t6w1z5` |
| `OWNER_ID` | ваш номер в Telegram (узнать можно у @userinfobot): только вам `/stars` покажет баланс |

Порядок: Settings → Secrets and variables → Actions → New repository secret (четыре штуки) →
Actions → **Supabase** → Run workflow. Шаги ниже можно читать как справку: вручную их делать не нужно.

## Шаг 1. Бот у @BotFather

1. Откройте [@BotFather](https://t.me/BotFather) → `/newbot`.
2. Имя для людей: `Track`.
3. Юзернейм: например `track_habits_bot` (должен заканчиваться на `bot` и быть свободным).
4. BotFather пришлёт токен вида `1234567890:AAH...`. **Сохраните его**: он нужен в шаге 4
   и его нельзя никому показывать, в том числе мне и в GitHub.

Оформление (по желанию, но лучше сделать сразу):

- `/setdescription` → выберите бота → «Трекер привычек на 30 секунд в день: серии, заморозки, статистика.»
- `/setabouttext` → то же самое, короче.
- `/setuserpic` → выберите бота → квадратная картинка 512×512.

## Шаг 2. Мини-приложение в BotFather

1. `/newapp` → выберите бота → название `Track`.
2. Описание: «Трекер привычек: серии, заморозки, статистика».
3. Фото 640×360: откройте `/photo.html` в превью, нажмите «Скачать PNG 640×360» и
   загрузите этот файл. (Файл [photo.html](../photo.html) лежит в проекте, картинка
   рисуется на месте — можно поменять текст прямо там.)
4. Web App URL: `https://zhs6s24wsn-hue.github.io/Streak/`
5. Short name: `track` — от него будет ссылка `t.me/streak_habits_bot/track`.
6. BotFather спросит про кнопку меню — согласитесь, чтобы приложение открывалось из чата.

Проверка: откройте бота в Telegram и нажмите кнопку меню — приложение должно открыться
и занять весь экран.

## Шаг 3. Проект Supabase и таблица

1. [supabase.com](https://supabase.com) → Sign in → New project.
2. Имя `streak`, пароль базы сохраните, регион — ближе к вашим пользователям.
3. Дождитесь статуса Active (около двух минут).
4. SQL Editor → New query → скопируйте целиком [schema.sql](../supabase/schema.sql) → Run.
   Должно быть `Success. No rows returned`.

Проверка: Table Editor → таблица `streak_users` существует и пустая.

## Шаг 4. Секреты

Edge Functions → Secrets (или Project Settings → Edge Functions → Secrets). Добавьте по одному:

| Имя | Значение |
| --- | --- |
| `BOT_TOKEN` | токен из шага 1 |
| `WEBAPP_URL` | `https://zhs6s24wsn-hue.github.io/Streak/` |
| `PRICE_LIFETIME` | `1490` |
| `PRICE_MONTH` | `149` |
| `WEBHOOK_SECRET` | 30 случайных символов, придумайте сами |
| `CRON_SECRET` | другие 30 случайных символов |
| `TZ` | `Europe/Moscow` |

`WEBHOOK_SECRET` и `CRON_SECRET` — просто длинные пароли, которые вы придумываете;
их нужно потом повторить в шагах 6 и 7.

## Шаг 5. Три функции

Код уже лежит в репозитории, поэтому руками его вставлять не нужно: его выкладывает
GitHub Actions из [.github/workflows/supabase.yml](../.github/workflows/supabase.yml).

1. [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens) → Generate new token
   → скопируйте (это `sbp_…`).
2. GitHub → репозиторий → Settings → Secrets and variables → Actions → New repository secret, две штуки:
   `SUPABASE_ACCESS_TOKEN` — токен из пункта 1;
   `SUPABASE_PROJECT_REF` — Reference ID проекта Supabase (Settings → General).
3. GitHub → Actions → **Supabase** → **Run workflow** (ветка `main`). Через минуту запуск зелёный.
4. Проверка: Supabase → Edge Functions — три функции `pay`, `telegram`, `remind` со статусом Active,
   и у каждой выключена проверка JWT (workflow делает это сам).

| Имя функции | Код | Что делает |
| --- | --- | --- |
| `pay` | [pay/index.ts](../supabase/functions/pay/index.ts) | синк прогресса, статус PRO, счёт в Stars |
| `telegram` | [telegram/index.ts](../supabase/functions/telegram/index.ts) | вебхук: оплата и `/start` |
| `remind` | [remind/index.ts](../supabase/functions/remind/index.ts) | ежедневное напоминание |

Дальше функции обновляются сами: любой пуш, который меняет `supabase/functions/`, их перевыкладывает.
Если запуск красный — откройте его, в логах будет причина: чаще всего это неверный
`SUPABASE_PROJECT_REF` или токен без прав на проект.

## Шаг 6. Вебхук

Откройте в браузере одну ссылку, подставив токен, адрес проекта и `WEBHOOK_SECRET`
(без пробелов и переносов):

```
https://api.telegram.org/bot<ТОКЕН>/setWebhook?url=https://<проект>.supabase.co/functions/v1/telegram&secret_token=<WEBHOOK_SECRET>&allowed_updates=["message","pre_checkout_query"]
```

Должно ответить `{"ok":true,"result":true,"description":"Webhook was set"}`.

Проверка: откройте `https://api.telegram.org/bot<ТОКЕН>/getWebhookInfo` — в `url` тот же адрес,
`pending_update_count` без роста, `last_error_message` пусто.

Если вы раньше запускали `bot/bot.mjs`, остановите его: Telegram не отдаёт обновления
одновременно и по вебхуку, и по поллингу.

## Шаг 7. Напоминание по расписанию

1. Database → Extensions → включите `pg_cron` и `pg_net`.
2. SQL Editor → New query:

```sql
select cron.schedule('streak-remind', '0 6 * * *', $job$
  select net.http_post(
    url := 'https://<проект>.supabase.co/functions/v1/remind',
    headers := '{"content-type":"application/json","x-cron-secret":"<CRON_SECRET>"}'::jsonb,
    body := '{}'::jsonb
  );
$job$);
```

`0 6 * * *` — это 6:00 UTC, то есть 9:00 по Москве.

Проверка: `select * from cron.job;` — задача `streak-remind` есть. На следующий день
в 9:00 бот пришлёт напоминание.

## Шаг 8. Подключить приложение

Шаг 8 делать вручную не нужно: после **Supabase → Run workflow** (шаг 5) в `config.js` уже стоят
и адрес сервера, и логин бота — их вписал и закоммитил сам workflow.

1. Проверка: откройте `config.js` в GitHub — `apiUrl` ведёт на ваш проект, в `botUsername`
   стоит юзернейм бота (без `@`).
2. Откройте приложение из бота (или по ссылке `https://zhs6s24wsn-hue.github.io/Streak/`) — в
   «Настройках» и в PRO кнопка должна показывать «Купить навсегда · 1490 Stars»
   (или 1 Star, если вы временно поставили `1`).

## Шаг 9. Проверка по шагам

1. Откройте приложение из бота, добавьте привычку, отметьте её.
2. Закройте приложение полностью, откройте снова — отметка на месте.
3. Откройте PRO, нажмите «Купить навсегда», оплатите. Telegram покажет «Оплачено»,
   бот пришлёт сообщение, в «Настройках» появится «Активна навсегда».
4. Проверьте синк: отметьте привычку, закройте приложение, откройте снова — отметка на месте.
   На другом устройстве с тем же аккаунтом история и PRO тоже должны появиться.
5. Если PRO не появился после оплаты, верните Stars: в таблице `streak_users` возьмите `charge_id`
   и откройте `https://api.telegram.org/bot<ТОКЕН>/refundStarPayment?user_id=<id>&telegram_payment_charge_id=<charge_id>`.

## Если не работает

| Что видно | Причина | Что делать |
| --- | --- | --- |
| Кнопка пишет «Включить PRO (демо)» | `apiUrl` пустой или приложение открыто не из Telegram | вписать адрес в `config.js` и открыть бота в Telegram |
| «Не удалось создать счёт», в логах `pay` ошибка 401 | неверный `BOT_TOKEN` или выключена «Verify JWT» у функции | проверить токен, включить выключение JWT и задеплоить заново |
| Счёт создаётся, но PRO не появляется | вебхук не установлен или не тот `secret_token` | шаг 6 и `getWebhookInfo` |
| В `getWebhookInfo` есть `last_error_message` | адрес функции неверный или функция не задеплоена | проверить URL, задеплоить `telegram` |
| Оплата прошла, PRO не появился сразу | сервер узнаёт о платеже с задержкой в пару секунд | приложение само перепроверяет; откройте заново |
| Прогресс на другом устройстве не появился | проект Supabase заснул или пустой `state` в таблице | разбудить проект в дашборде, проверить строку в Table Editor |
| Напоминания нет | не включены `pg_cron`/`pg_net` или неверный `CRON_SECRET` | шаг 7 и логи функции `remind` |
| Бот молчит, сверху «Удалённый аккаунт» | бота удалили, вернуть нельзя | раздел «Если бота удалили или ограничили» ниже |
| Бот молчит, в `getWebhookInfo` ошибка `401`/`403`/`429` | токен отозван или бота ограничил Telegram | то же раздел |

## Если бота удалили или ограничили

Ссылка на приложение и её домен тут ни при чём: для Mini App годится любой публичный HTTPS
(`core.telegram.org/bots/webapps`), а в BotFather адрес приложения можно менять сколько угодно.
Удаляют за другое — обычно за сам аккаунт, с которого создают ботов, или за жалобу на имя.
Поэтому менять адрес смысла нет, а видимую ссылку без «streak» сделать можно и без кода:
короткое имя Mini App в BotFather, например `app`, — тогда ссылка `t.me/<бот>/app`.

Сначала посмотрите на чат с ботом:

1. **Сверху «Удалённый аккаунт» и призрак вместо аватарки** — бота удалили. Вернуть нельзя:
   ни BotFather, ни @BotSupport удалённого бота не восстанавливают, токен мёртв, старые сообщения
   в чате остаются от прошлой жизни. Остаётся новый бот — пять шагов ниже; привычки, PRO и сервер
   при этом никуда не деваются.
2. **Имя бота на месте, но напоминания не приходят** — бота ограничили за рассылки. Снимает только
   Telegram: [@BotSupport](https://t.me/BotSupport), текст — в разделе «Что написать в @BotSupport».
3. **Токен отозван вручную** (в BotFather нажимали `Revoke current token`) — бот тот же, нужен
   новый токен: `/mybots` → бот → **API Token** → новый, дальше шаги 2–4 ниже.

## Новый бот за пять минут

Имя и юзернейм берите без слова «Streak» — так на бота не пожалуются за бренд, и его не удалят
второй раз. Для людей годится «Привычки» или «Серия», юзернейм — например `privychki_dney_bot`.

1. [@BotFather](https://t.me/BotFather) → `/newbot` → имя для людей (например `Привычки`) → юзернейм
   (например `privychki_dney_bot`, должен заканчиваться на `bot`) → сохраните токен.
   Если бота удаляют повторно, второго заведите с другого аккаунта Telegram: удаляют обычно аккаунт,
   а не имя.
2. GitHub → Settings → Secrets and variables → Actions → `BOT_TOKEN` → Update (или New secret) → новый токен.
3. Supabase → Edge Functions → Secrets → `BOT_TOKEN` → новый токен. (Workflow поставит его и сам,
   если он есть в GitHub: шаг 4 это делает.)
4. Actions → **Supabase** → **Run workflow**: он поставит секреты, выложит функции, поставит вебхук
   на новый токен и впишет `apiUrl` и `botUsername` (его workflow узнаёт сам через `getMe`).
5. В BotFather ещё раз `/newapp` → новый бот → название `Привычки` → та же ссылка на приложение
   `https://zhs6s24wsn-hue.github.io/Streak/` и то же фото ([photo.html](../photo.html)); тексты для `/setdescription`, `/setabouttext` и `/setcommands` — готовые в [BOT-TEXTS.md](../BOT-TEXTS.md), `/setuserpic` — файл [icon-512.png](../icon-512.png).

Что при этом не потеряется:

- **Привычки и отметки** — в `localStorage` и на Supabase, бот в них не участвует.
- **PRO** — в таблице `streak_users` по вашему `user_id`, от бота не зависит.
- **Напоминание без бота** — в шторке привычки кнопка «Напоминание в Календарь»: событие в
  Календаре телефона повторяется каждый день в выбранное время, бот и сервер для этого не нужны.
  В JSON привычки для этого `remindAt`.
- **Напоминание через бота** — расписание `streak-remind` зовёт функцию `remind`, бот в ней только отправляет.
- **Приложение** — открывается по прямой ссылке `https://zhs6s24wsn-hue.github.io/Streak/`, ссылка
  от бота не зависит. В Safari его можно добавить на экран «Домой».

Старый чат с удалённым ботом останется «Удалённым аккаунтом» — новый бот заведёт новый чат,
старый можно удалить: долгое нажатие → Delete chat.

## Что написать в @BotSupport

## Что написать в @BotSupport

Откройте [@BotSupport](https://t.me/BotSupport) → **Start** и отправьте это, подставив своё
(юзернейм бота, дату первых ошибок и `last_error_message` из `getWebhookInfo`):

```
Здравствуйте! Мой бот @имя_бота ограничен с 6 декабря: он не может писать
пользователям, напоминание в 9:00 не доходит, а в getWebhookInfo приходит
last_error_message «403 Forbidden» / «429 Too Many Requests». Сам бот ничего не
рассылает: он пишет только тем, кто нажал /start — одно напоминание в день и
ответы на команды (/start, /terms, /paysupport). Токен я не менял и рассылок не
делал. Пожалуйста, проверьте ограничение и снимите его.
```

Если поддержка просит коротко, одной строкой:

```
Бот @имя_бота ограничен (в getWebhookInfo 403). Он пишет только тем, кто нажал
/start — одно напоминание в день. Прошу проверить и снять ограничение.
```

Что приложить к письму: юзернейм бота, свой аккаунт (с которого он создан), дату первых
ошибок и точный `last_error_message`. Токен не присылать никому, в том числе в поддержку.
Пока ответа нет, бот может остаться ограниченным; приложение это не затрагивает.

## Чего нельзя делать

- Не публиковать `BOT_TOKEN` и не вставлять его в код, в GitHub, в чат и в скриншоты.
- Не включать «Verify JWT» у функций: приложение не сможет к ним обратиться.
- Не запускать `bot/bot.mjs` и вебхук одновременно.
