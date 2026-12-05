-- Сколько продано PRO: Supabase → SQL Editor → New query → вставить → Run.
-- Это наши продажи (до комиссии Telegram), а не баланс бота.

-- 1. Итог по тарифам: сколько покупок и сколько Stars.
select
  coalesce(plan, 'не записан') as тариф,
  count(*) as покупок,
  sum(case when plan = 'lifetime' then 1490 when plan = 'monthly' then 149 else 0 end) as stars
from public.streak_users
where paid_at is not null
group by plan
order by stars desc;

-- 2. По дням: сколько покупок в день и на какую сумму.
select
  date_trunc('day', paid_at)::date as день,
  count(*) as покупок,
  sum(case when plan = 'lifetime' then 1490 when plan = 'monthly' then 149 else 0 end) as stars
from public.streak_users
where paid_at is not null
group by 1
order by 1 desc;

-- 3. Кто платил: номер аккаунта, тариф, дата, номер платежа для возврата.
select user_id, plan, paid_at, charge_id, until
from public.streak_users
where paid_at is not null
order by paid_at desc;
