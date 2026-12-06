// Настройки приложения. Единственный файл, который нужно править при подключении бота.
window.APP_CONFIG = {
  // Логин бота без @, например 'privychki_dney_bot'. Нужен для ссылки-приглашения.
  // Пока пусто — кнопка приглашения делится прямой ссылкой на приложение, она всегда живая.
  botUsername: 'streack1tracker_bot',
  // Полный адрес ручки (без него — демо и без синка).
  // Supabase: https://<проект>.supabase.co/functions/v1/pay
  // Свой сервер: https://ваш-бот/api/pay
  apiUrl: 'https://qihsphrudfcnkaaerrjj.supabase.co/functions/v1/pay',
  // Цена подписки PRO в Telegram Stars (в месяц).
  priceStars: 149,
  // Цена PRO навсегда: одна оплата, без продлений.
  priceLifetimeStars: 1490,
  // Как называется валюта на кнопке: 'Stars' или '₽' (если разовый платёж в рублях).
  currencyName: 'Stars',
  // Сколько привычек доступно бесплатно.
  freeLimit: 3,
  // Заморозки серии в месяц: бесплатно и в PRO.
  freezeFree: 1,
  freezePro: 3
};
