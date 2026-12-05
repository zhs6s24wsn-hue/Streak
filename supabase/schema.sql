-- Стрик: таблица пользователей, PRO и прогресса привычек.
-- Выполните целиком в Supabase → SQL Editor → New query → Run.

create table if not exists public.streak_users (
  user_id bigint primary key,
  plan text,                -- 'lifetime' | 'monthly'
  until timestamptz,        -- конец подписки; у «навсегда» пусто
  paid_at timestamptz,
  charge_id text,           -- номер платежа в Stars: по нему делается возврат
  state jsonb,              -- привычки и заморозки (то, что лежит в приложении)
  state_at timestamptz,     -- когда прогресс менялся в последний раз
  last_ping date,           -- день, за который уже отправлено напоминание
  created_at timestamptz not null default now()
);

-- Доступ только у функций: у таблицы нет политик, ключ anon её не видит.
alter table public.streak_users enable row level security;

-- Для таблицы, созданной раньше без номера платежа: добавить столбец.
alter table public.streak_users add column if not exists charge_id text;

-- Обработанные обновления бота: Telegram иногда присылает один апдейт дважды,
-- и без этой таблицы бот отвечает по кругу.
create table if not exists public.streak_updates (
  update_id bigint primary key,
  at timestamptz not null default now()
);

alter table public.streak_updates enable row level security;

-- Напоминание по расписанию: включите расширения pg_cron и pg_net
-- (Database → Extensions), затем выполните блок ниже, подставив свой адрес.
--
-- select cron.schedule('streak-remind', '0 6 * * *', $job$
--   select net.http_post(
--     url := 'https://<проект>.supabase.co/functions/v1/remind',
--     headers := '{"content-type":"application/json","x-cron-secret":"<секрет>"}'::jsonb,
--     body := '{}'::jsonb
--   );
-- $job$);
