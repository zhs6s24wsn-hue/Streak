/* Track — трекер привычек для Telegram. Без сборки и без зависимостей. */
(() => {
  'use strict';

  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  const cfg = Object.assign({ botUsername: '', apiUrl: '', priceStars: 149, priceLifetimeStars: 1490, freeLimit: 3, freezeFree: 1, freezePro: 3 }, window.APP_CONFIG || {});
  const STORE = 'streak.v1';
  // Иконки привычек — настоящие эмодзи: их видно на любом экране и в любой теме.
  const EMOJI = {
    book: '📖',
    drop: '💧',
    run: '🏃',
    meditate: '🧘',
    moon: '🌙',
    leaf: '🌿',
    dumbbell: '🏋️',
    target: '🎯',
    cigarette: '🚬',
    snus: '🥫',
    wine: '🍷'
  };
  // Иконки, нарисованные вручную: там, где эмодзи не хватает, показываем картинку.
  const PICTURES = { snus: 'snus.svg' };
  const ICON_KEYS = Object.keys(EMOJI);
  // В отказе только то, что бросают: сигареты, снюс и алкоголь.
  const QUIT_ICONS = ['cigarette', 'snus', 'wine'];
  const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#14b8a6'];
  const GOALS = [
    { value: 0, label: 'Каждый день' },
    { value: 2, label: '2 раза в неделю' },
    { value: 3, label: '3 раза в неделю' },
    { value: 4, label: '4 раза в неделю' },
    { value: 5, label: '5 раз в неделю' }
  ];
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const WEEK_LETTERS = ['В', 'П', 'В', 'С', 'Ч', 'П', 'С'];
  const WDAY_LABELS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const WDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const SHEETS = ['sheet-add', 'sheet-quit', 'sheet-habit', 'paywall'];
  const TABS = ['today', 'quit', 'stats', 'settings'];
  const THEMES = ['auto', 'light', 'dark'];
  const PLANS = ['lifetime', 'monthly'];
  // Факты для отказа: что уже восстановилось к этому сроку.
  const QUIT_FACTS = {
    cigarette: [
      { d: 0, t: 'Через 20 минут пульс и давление приходят в норму' },
      { d: 1, t: 'Через 12 часов угарный газ в крови падает до нормы' },
      { d: 2, t: 'Через сутки сердце и сосуды получают меньше нагрузки' },
      { d: 3, t: 'Никотин вышел, вкус и запах возвращаются' },
      { d: 7, t: 'Неделя: дышать легче, бронхи расслабились' },
      { d: 14, t: 'Две недели: кровообращение и лёгкие работают лучше' },
      { d: 30, t: 'Месяц: кашель и одышка уходят, лёгкие чище' },
      { d: 90, t: 'Три месяца: функция лёгких прибавила до 10%' },
      { d: 365, t: 'Год: риск болезней сердца вдвое ниже' },
      { d: 1825, t: 'Пять лет: риск инсульта как у некурящих' },
      { d: 3650, t: 'Десять лет: риск рака лёгких вдвое ниже' }
    ],
    snus: [
      { d: 0, t: 'Через час никотин в крови начинает падать' },
      { d: 1, t: 'Сутки: никотина нет, пульс и давление ровнее' },
      { d: 3, t: 'Три дня: дёсны и слизистая перестают неметь' },
      { d: 7, t: 'Неделя: вкус и запах острее, тяга слабее' },
      { d: 14, t: 'Две недели: дёсны заживают, слюна в норме' },
      { d: 30, t: 'Месяц: пульс и давление спокойнее, сон глубже' },
      { d: 90, t: 'Три месяца: дёсны восстановились, налёт уходит' },
      { d: 365, t: 'Год: риск болезней дёсен и сердца ниже' }
    ],
    wine: [
      { d: 0, t: 'Через 24 часа организм вывел продукты распада' },
      { d: 2, t: 'Два дня: сон глубже, тревога ниже' },
      { d: 7, t: 'Неделя: печень начинает восстанавливаться' },
      { d: 30, t: 'Месяц: давление и вес стабильнее' },
      { d: 90, t: 'Три месяца: сон и настроение ровнее' },
      { d: 365, t: 'Год: печень и сердце заметно здоровее' }
    ]
  };
  const CHEERS = ['Ты молодец.', 'Так держать.', 'Это не случайность — это ты.', 'Серия растёт, и ты вместе с ней.'];
  // Версия приветствия: если она выросла, приветствие покажется снова, даже тем, кто его видел.
  const WELCOME = 2;
  const WEEK = 7;
  const MONTH = 30;
  const NOTE_MAX = 140;

  const el = (id) => document.getElementById(id);

  let state = loadState();
  const form = { icon: 'book', color: COLORS[0], weekly: 0, wdays: [] };
  // Форма отказа живёт отдельно: в общей форме больше нет двусмысленного тумблера.
  const qform = { icon: 'cigarette', color: COLORS[0] };
  let undone = null;
  let toastTimer = 0;
  let tab = 'today';
  let editingId = null;
  let plan = 'lifetime';
  let listStagger = true;
  let milestoneTimer = 0;
  const MILESTONES = [3, 7, 14, 30, 50, 100, 365];
  let quitTimer = 0;
  let quitImageUrl = '';
  let quitHeroId = '';
  let burstId = '';
  let recapUrl = '';

  /* ---------- состояние ---------- */
  function loadState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (err) { saved = null; }
    if (!saved || typeof saved !== 'object' || !Array.isArray(saved.habits)) {
      saved = { habits: [], pro: false, proPlan: '', proUntil: 0, syncedAt: 0, ref: null, theme: 'auto', freezes: { m: '', n: 0 }, createdAt: Date.now() };
    }
    if (THEMES.indexOf(saved.theme) < 0) saved.theme = 'auto';
    if (!saved.freezes || typeof saved.freezes !== 'object') saved.freezes = { m: '', n: 0 };
    saved.habits = saved.habits
      .filter((h) => h && typeof h.id === 'string' && typeof h.name === 'string' && h.days && typeof h.days === 'object')
      .map((h) => Object.assign({ weekly: 0, monthGoal: 0, wdays: [], frozen: {}, notes: {}, remindAt: '', quitAt: 0 }, h));
    // Приветствие не показываем тем, у кого уже есть привычки.
    if (saved.onboarded === undefined) saved.onboarded = saved.habits.length > 0;
    // Но после обновления приветствия показываем его всем ещё раз.
    if (Number(saved.welcomeVersion || 0) < WELCOME) saved.onboarded = false;
    return saved;
  }

  function save() {
    saveQuiet();
    scheduleSync();
  }

  // Без отправки в облако: для служебных полей, например времени синка.
  function saveQuiet() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (err) { /* приватный режим */ }
  }

  function findHabit(id) {
    return state.habits.find((h) => h.id === id) || null;
  }

  /* ---------- заморозки ---------- */
  function monthKey(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function freezesLeft() {
    const used = state.freezes.m === monthKey(new Date()) ? state.freezes.n : 0;
    return Math.max(0, (state.pro ? cfg.freezePro : cfg.freezeFree) - used);
  }

  // Заморозить можно только вчера: пропуск, который обрывает серию, но за которым она была.
  function canFreeze(habit) {
    if (habit.weekly) return false;
    const yesterday = shift(new Date(), -1);
    return dueOn(habit, yesterday) && !credited(habit, yesterday) && credited(habit, prevDue(habit, yesterday));
  }

  /* ---------- даты и серии ---------- */
  function keyOf(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function parseKey(key) {
    const parts = key.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function shift(d, days) {
    const copy = new Date(d.getTime());
    copy.setDate(copy.getDate() + days);
    return copy;
  }

  // Отметка в этот день (без заморозки).
  function isDone(habit, d) {
    return !!habit.days[keyOf(d)];
  }

  // Отметка или заморозка: то, что не даёт серии прерваться.
  function credited(habit, d) {
    const key = keyOf(d);
    return !!(habit.days[key] || habit.frozen[key]);
  }

  function weekCount(habit, d) {
    const start = shift(d, -((d.getDay() + 6) % 7));
    let n = 0;
    for (let i = 0; i < 7; i += 1) {
      if (isDone(habit, shift(start, i))) n += 1;
    }
    return n;
  }

  // Сколько раз выполнено в этом месяце — для цели в месяц.
  function monthCount(habit) {
    const now = new Date();
    const prefix = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-';
    return Object.keys(habit.days).filter((key) => key.indexOf(prefix) === 0).length;
  }

  // Выполнена ли цель: в день для ежедневной привычки, в неделю для недельной.
  function goalMet(habit, d) {
    return habit.weekly ? weekCount(habit, d) >= habit.weekly : credited(habit, d);
  }

  function createdKey(habit) {
    return keyOf(new Date(habit.createdAt));
  }

  // Ближайший предыдущий день по плану (для недельных привычек — неделя назад).
  function prevDue(habit, d) {
    let cur = shift(d, habit.weekly ? -7 : -1);
    for (let i = 0; i < 7 && !dueOn(habit, cur); i += 1) cur = shift(cur, -1);
    return cur;
  }

  // Выполняется ли привычка в этот день (пустой список дней — каждый день).
  function dueOn(habit, d) {
    return !habit.wdays.length || habit.wdays.indexOf(d.getDay()) >= 0;
  }

  function scheduleLabel(habit) {
    return WDAY_ORDER.filter((i) => habit.wdays.indexOf(i) >= 0).map((i) => WDAY_LABELS[i]).join(', ');
  }

  function streakOf(habit) {
    let cur = new Date();
    let n = 0;
    if (!goalMet(habit, cur)) cur = prevDue(habit, cur);
    if (!goalMet(habit, cur)) return 0;
    while (goalMet(habit, cur)) {
      n += 1;
      cur = prevDue(habit, cur);
    }
    return n;
  }

  function longestStreak(habit) {
    const keys = Object.keys(habit.days).concat(Object.keys(habit.frozen)).sort();
    if (!keys.length) return 0;
    const step = habit.weekly ? 7 : 1;
    const today = keyOf(new Date());
    let cur = parseKey(keys[0]);
    let run = 0;
    let best = 0;
    while (keyOf(cur) <= today) {
      if (dueOn(habit, cur)) {
        if (goalMet(habit, cur)) {
          run += 1;
          if (run > best) best = run;
        } else {
          run = 0;
        }
      }
      cur = shift(cur, step);
    }
    return best;
  }

  // Сколько привычек существовало в этот день и сколько из них отмечено.
  function dayStats(d) {
    const key = keyOf(d);
    const active = state.habits.filter((h) => !h.quitAt && createdKey(h) <= key && dueOn(h, d));
    return { total: active.length, done: active.filter((h) => isDone(h, d)).length };
  }

  function percentOver(days) {
    const now = new Date();
    let total = 0;
    let done = 0;
    for (let i = 0; i < days; i += 1) {
      const s = dayStats(shift(now, -i));
      total += s.total;
      done += s.done;
    }
    return total ? Math.round((done / total) * 100) : 0;
  }

  function habitPercent(habit, days) {
    const now = new Date();
    const step = habit.weekly ? 7 : 1;
    let active = 0;
    let done = 0;
    for (let i = 0; i < days; i += step) {
      const d = shift(now, -i);
      if (keyOf(d) < createdKey(habit)) break;
      if (!dueOn(habit, d)) continue;
      active += 1;
      if (goalMet(habit, d)) done += 1;
    }
    return active ? Math.round((done / active) * 100) : 0;
  }

  function topStreak() {
    let top = { n: 0, habit: null };
    state.habits.filter((habit) => !habit.quitAt).forEach((h) => {
      const n = longestStreak(h);
      if (n > top.n) top = { n: n, habit: h };
    });
    return top;
  }

  function goalLabel(value) {
    const goal = GOALS.find((g) => g.value === value);
    return goal ? goal.label : '';
  }

  function plural(n, one, few, many) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
    return many;
  }

  function unitOf(habit, n) {
    return habit.weekly ? plural(n, 'неделя', 'недели', 'недель') : plural(n, 'день', 'дня', 'дней');
  }

  function esc(text) {
    return String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function cap(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  // Значок по ключу: картинка для нарисованных иконок, иначе эмодзи.
  function glyph(key) {
    if (Object.prototype.hasOwnProperty.call(PICTURES, key)) {
      return '<img class="glyph" src="' + PICTURES[key] + '" alt="">';
    }
    return EMOJI[key] || '';
  }

  function hasGlyph(key) {
    return Object.prototype.hasOwnProperty.call(EMOJI, key) || Object.prototype.hasOwnProperty.call(PICTURES, key);
  }

  // Иконка привычки: значок по ключу набора; у старых привычек — своё эмодзи.
  function iconMarkup(habit) {
    const style = ' style="--c:' + habit.color + '"';
    if (hasGlyph(habit.icon)) {
      return '<span class="ico ico-emoji"' + style + '>' + glyph(habit.icon) + '</span>';
    }
    return '<span class="ico ico-emoji"' + style + '>' + esc(habit.emoji || '•') + '</span>';
  }

  /* ---------- отрисовка ---------- */
  function canAdd() {
    return state.pro || state.habits.length < cfg.freeLimit;
  }

  function bestLine() {
    if (!state.habits.length) return 'Начните с одной привычки';
    let best = null;
    let bestN = 0;
    state.habits.forEach((h) => {
      const n = streakOf(h);
      if (n > bestN) { bestN = n; best = h; }
    });
    return best ? 'Лучшая серия: ' + bestN + ' ' + unitOf(best, bestN) : 'Серия начнётся сегодня';
  }

  function habitHtml(habit, index) {
    const now = new Date();
    const due = dueOn(habit, now);
    const done = isDone(habit, now);
    const streak = streakOf(habit);
    let dots = '';
    for (let i = 6; i >= 0; i -= 1) {
      const d = shift(now, -i);
      dots += '<i class="wd' + (isDone(habit, d) ? ' on' : '') + (i === 0 ? ' now' : '') + '">' + WEEK_LETTERS[d.getDay()] + '</i>';
    }
    let streakText = 'серии нет';
    if (!due) streakText = 'по плану: ' + scheduleLabel(habit);
    else if (streak) streakText = '🔥 ' + streak + ' ' + unitOf(habit, streak);
    const weekText = habit.weekly ? '<span class="streak">неделя ' + weekCount(habit, now) + '/' + habit.weekly + '</span>' : '';
    const monthText = habit.monthGoal ? '<span class="streak">месяц ' + monthCount(habit) + '/' + habit.monthGoal + '</span>' : '';
    const timeText = habit.remindAt ? '<span class="streak">⏰ ' + habit.remindAt + '</span>' : '';
    const note = habit.notes[keyOf(now)];
    return '<li class="habit' + (done ? ' is-done' : '') + (due ? '' : ' is-rest') + '" style="--c:' + habit.color + ';--i:' + (index || 0) + '">' +
      '<div class="body" data-open="' + habit.id + '">' +
        iconMarkup(habit) +
        '<div class="info">' +
        '<p class="name">' + esc(habit.name) + '</p>' +
        '<div class="meta">' +
          '<span class="streak">' + streakText + '</span>' +
          weekText + monthText + timeText +
          '<span class="dots">' + dots + '</span>' +
        '</div>' +
        (note ? '<p class="note">' + esc(note) + '</p>' : '') +
        '</div>' +
      '</div>' +
      '<button class="check' + (done && habit.id === burstId ? ' burst' : '') + '" type="button" data-toggle="' + habit.id + '"' + (due ? '' : ' disabled') + ' aria-label="Отметить привычку">' + (done ? '✓' : '') + '</button>' +
      '<button class="del" type="button" data-del="' + habit.id + '" aria-label="Удалить привычку">×</button>' +
      '</li>';
  }

  /* ---------- отказ: дни без, рекорд, экономия ---------- */
  function quitDays(habit) {
    return Math.max(0, Math.floor((Date.now() - Number(habit.quitAt || 0)) / 86400000));
  }

  function quitHours(habit) {
    return Math.max(0, Math.floor((Date.now() - Number(habit.quitAt || 0)) / 3600000));
  }

  function money(value) {
    return Number(value || 0).toLocaleString('ru-RU') + ' ₽';
  }

  function quitSaved(habit) {
    return (Number(habit.quitPrice) || 0) * quitDays(habit);
  }

  // Дата, когда пройдена отметка: от даты отказа плюс её дни.
  function markDate(habit, mark) {
    const d = new Date(Number(habit.quitAt) + Number(mark.d) * 86400000);
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(d);
  }

  // Берём последний факт, до которого уже дошёл отказ.
  function quitFact(habit) {
    const list = QUIT_FACTS[habit.icon] || QUIT_FACTS.cigarette;
    const days = quitDays(habit);
    let fact = list[0].t;
    list.forEach((item) => { if (days >= item.d) fact = item.t; });
    return fact + '.';
  }

  function quitCard(habit, index) {
    const days = quitDays(habit);
    const best = Math.max(Number(habit.quitBest) || 0, days);
    const tips = Object.keys(habit.notes || {}).sort();
    const last = tips.length ? habit.notes[tips[tips.length - 1]] : '';
    const cheer = days >= 1 ? ' ' + CHEERS[days % CHEERS.length] : '';
    const unit = days > 0 ? plural(days, 'день', 'дня', 'дней') : plural(quitHours(habit), 'час', 'часа', 'часов');
    return '<li class="quit" style="--c:' + habit.color + ';--i:' + (index || 0) + '">' +
      '<div class="quit-top">' +
        '<span class="quit-ico">' + (glyph(habit.icon) || '🚭') + '</span>' +
        '<div class="quit-head">' +
          '<p class="quit-name">' + esc(habit.name) + '</p>' +
          '<p class="quit-since" data-quit="' + habit.id + '">' +
            '<em>' + (days > 0 ? days : quitHours(habit)) + '</em> ' + unit + ' без' +
          '</p>' +
          (best > days ? '<p class="quit-record">Рекорд: ' + best + '</p>' : '') +
        '</div>' +
        '<div class="quit-actions">' +
          '<button class="icon-btn ghost" type="button" data-open="' + habit.id + '" aria-label="Заметка">✎</button>' +
          '<button class="del" type="button" data-qdel="' + habit.id + '" aria-label="Удалить отказ">×</button>' +
        '</div>' +
      '</div>' +
      '<p class="quit-fact">' + esc(quitFact(habit) + cheer) + '</p>' +
      (last ? '<p class="quit-note">' + esc(last) + '</p>' : '') +
      '</li>';
  }

  function renderToday() {
    const now = new Date();
    el('date').textContent = cap(WEEKDAYS[now.getDay()]) + ', ' + now.getDate() + ' ' + MONTHS[now.getMonth()];

    const habits = state.habits.filter((habit) => !habit.quitAt);
    const total = habits.length;
    const planned = habits.filter((h) => dueOn(h, now));
    const done = planned.filter((h) => isDone(h, now)).length;
    const percent = planned.length ? Math.round((done / planned.length) * 100) : 0;

    el('ring').style.setProperty('--p', String(percent));
    el('ring').classList.toggle('is-full', planned.length > 0 && percent === 100);
    el('ring-num').textContent = done + '/' + planned.length;
    el('best').textContent = bestLine();
    el('pro-line').textContent = state.pro
      ? 'PRO активен · привычек: ' + total
      : 'Бесплатно: ' + Math.min(total, cfg.freeLimit) + ' из ' + cfg.freeLimit;
    el('status-pill').classList.toggle('is-on', !!state.pro);
    el('status-pill').setAttribute('aria-pressed', String(!!state.pro));
    el('status-text').textContent = state.pro
      ? 'PRO активен'
      : 'Бесплатно: ' + Math.min(total, cfg.freeLimit) + ' из ' + cfg.freeLimit;

    el('list').innerHTML = habits.map((habit, index) => habitHtml(habit, index)).join('');
    // Карточки всплывают по очереди только когда список появился заново.
    el('list').classList.toggle('is-fresh', listStagger);
    el('list').hidden = total === 0;
    listStagger = false;
    el('empty').hidden = total > 0;
    el('add').textContent = canAdd() ? 'Добавить привычку' : 'Добавить ещё — PRO';
  }

  function renderStats() {
    const now = new Date();
    el('stats-empty').hidden = state.habits.length > 0;
    el('st-today').textContent = percentOver(1) + '%';
    el('st-week').textContent = percentOver(WEEK) + '%';

    // Полоска недели: столбики по дням и средний процент.
    let bars = '';
    let sum = 0;
    for (let i = 0; i < WEEK; i += 1) {
      const d = shift(now, -(WEEK - 1 - i));
      const s = dayStats(d);
      const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
      sum += pct;
      bars += '<i class="wb' + (i === WEEK - 1 ? ' now' : '') + (s.total ? '' : ' is-empty') +
        '" style="--h:' + Math.max(pct ? 8 : 4, pct) + '%"><em></em><b>' + WEEK_LETTERS[d.getDay()] + '</b></i>';
    }
    el('week-bars').innerHTML = bars;
    el('week-total').textContent = Math.round(sum / WEEK) + '%';
    el('st-total').textContent = String(state.habits.reduce((n, h) => n + Object.keys(h.days).length, 0));
    const top = topStreak();
    el('st-best').textContent = top.n + ' ' + (top.habit ? unitOf(top.habit, top.n) : 'дней');

    let cells = '';
    for (let i = MONTH - 1; i >= 0; i -= 1) {
      const d = shift(now, -i);
      const s = dayStats(d);
      let level = 'na';
      if (s.total) {
        const r = s.done / s.total;
        if (r === 0) level = 'l0';
        else if (r >= 1) level = 'l4';
        else if (r > 0.66) level = 'l3';
        else if (r > 0.33) level = 'l2';
        else level = 'l1';
      }
      cells += '<i class="' + level + (i === 0 ? ' now' : '') + '" title="' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ': ' + s.done + ' из ' + s.total + '"></i>';
    }
    el('heat').innerHTML = cells;

    el('rows').innerHTML = state.habits.filter((h) => !h.quitAt).map((h) => {
      const pct = habitPercent(h, MONTH);
      const cur = streakOf(h);
      const rec = longestStreak(h);
      return '<li class="row" style="--c:' + h.color + '">' +
        '<div class="row-head"><span class="row-title">' + iconMarkup(h) + esc(h.name) + '</span><span>' + pct + '%</span></div>' +
        '<div class="bar"><i style="--w:' + pct + '%"></i></div>' +
        '<p class="row-foot">Сейчас: ' + cur + ' · рекорд: ' + rec + ' ' + unitOf(h, rec) + '</p>' +
        '</li>';
    }).join('');
  }

  function renderSettings() {
    const current = state.theme || 'auto';
    document.querySelectorAll('[data-theme]').forEach((b) => {
      const on = b.getAttribute('data-theme') === current;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    el('menu-pro-val').textContent = state.pro
      ? 'Активна ' + (state.proUntil ? 'до ' + dayLabel(Number(state.proUntil)) : 'навсегда')
      : 'Не подключена';
    renderPlans();
  }

  // Дата покупки на месяц: 12 марта.
  function dayLabel(ms) {
    const d = new Date(ms);
    return d.getDate() + ' ' + MONTHS[d.getMonth()];
  }

  function renderPlans() {
    document.querySelectorAll('#plan-seg [data-plan]').forEach((button) => {
      const on = button.getAttribute('data-plan') === plan;
      button.classList.toggle('on', on);
      button.setAttribute('aria-checked', String(on));
    });

    el('plan-extra').textContent = plan === 'lifetime'
      ? 'Один платёж — PRO остаётся навсегда, без продлений'
      : 'Продлевается каждый месяц, отменить можно в любой момент';

    const button = el('pro-buy');
    button.disabled = !!state.pro;
    if (state.pro) button.textContent = 'PRO активен';
    else if (!cfg.apiUrl) button.textContent = 'Включить PRO (демо)';
    else if (plan === 'lifetime') button.textContent = 'Купить навсегда · ' + cfg.priceLifetimeStars + ' ⭐';
    else button.textContent = 'Подписка · ' + cfg.priceStars + ' ⭐ в месяц';

    el('pro-restore').hidden = !cfg.apiUrl || !!state.pro;
    el('price-note').textContent = cfg.apiUrl
      ? 'Оплата через Telegram Stars. Правила возврата — по правилам Telegram.'
      : 'Демо: ничего не списывается. Настоящую оплату включает бот — впишите его адрес в config.js → apiUrl (см. README).';
    syncFullscreen();
  }

  function render() {
    // Перерисовываем только открытую вкладку: отметка не перебирает статистику с сеткой и отказы,
    // и экран не дёргается. Остальные вкладки рисуются при переключении на них.
    if (tab === 'today') renderToday();
    else if (tab === 'quit') renderQuit();
    else if (tab === 'stats') renderStats();
    else renderSettings();
  }

  function renderQuit() {
    const habits = state.habits.filter((habit) => habit.quitAt)
      .sort((a, b) => Number(b.quitAt) - Number(a.quitAt));

    let bestChanged = false;
    habits.forEach((habit) => {
      const days = quitDays(habit);
      if (days > (Number(habit.quitBest) || 0)) { habit.quitBest = days; bestChanged = true; }
    });
    if (bestChanged) saveQuiet();

    el('quit-empty').hidden = habits.length > 0;
    el('quit-list').innerHTML = habits.map((habit, index) => quitCard(habit, index)).join('');
    el('quit-list').classList.toggle('is-fresh', listStagger);
    listStagger = false;

    // Если отказов несколько, сверху переключатель — кольцо показывает выбранный.
    if (!habits.some((habit) => habit.id === quitHeroId)) quitHeroId = habits[0] ? habits[0].id : '';
    const hero = habits.find((habit) => habit.id === quitHeroId) || null;

    el('quit-picker').hidden = habits.length < 2;
    el('quit-picker').innerHTML = habits.map((habit) => {
      const on = Boolean(hero && habit.id === hero.id);
      return '<button type="button" class="pick' + (on ? ' on' : '') + '" data-quit-pick="' + habit.id + '" style="--c:' + habit.color + '" role="tab" aria-selected="' + on + '">' +
        '<span>' + esc(habit.name) + '</span><b>' + quitDays(habit) + '</b></button>';
    }).join('');

    el('quit-hero').hidden = !hero;
    if (!hero) return;

    const days = quitDays(hero);
    const facts = QUIT_FACTS[hero.icon] || QUIT_FACTS.cigarette;
    const next = facts.find((item) => item.d > days) || null;
    const prev = facts.filter((item) => item.d <= days).pop();
    const from = prev ? prev.d : 0;
    const to = next ? next.d : Math.max(days, 1);
    const percent = next ? Math.round(((days - from) / (to - from)) * 100) : 100;

    el('quit-ring').style.setProperty('--p', String(percent));
    el('quit-ring').style.setProperty('--c', hero.color);
    el('quit-days').textContent = days > 0 ? String(days) : String(quitHours(hero));
    el('quit-unit').textContent = (days > 0
      ? plural(days, 'день', 'дня', 'дней')
      : plural(quitHours(hero), 'час', 'часа', 'часов')) + ' без';

    const best = Math.max(Number(hero.quitBest) || 0, days);
    el('quit-best').textContent = 'Рекорд: ' + best + ' ' + plural(best, 'день', 'дня', 'дней');
    el('quit-next').textContent = next
      ? 'До отметки: ' + next.d + ' ' + plural(next.d, 'день', 'дня', 'дней') + ' · осталось ' + Math.max(0, next.d - days)
      : 'Все отметки уже позади';

    const saved = quitSaved(hero);
    el('quit-saved').hidden = saved <= 0;
    el('quit-saved').textContent = 'Сэкономлено: ' + money(saved);

    // Пройденные отметки: что и когда.
    const passed = facts.filter((item) => item.d <= days).slice(-4).reverse();
    el('quit-log').innerHTML = passed.length
      ? passed.map((item) => '<li><span>' + esc(item.t) + '</span><b>' + markDate(hero, item) + '</b></li>').join('')
      : '<li class="hint">Отметок немного — первая будет меньше чем через час</li>';

    // Картинка для шеринга собирается заново, только когда открыт «Отказ».
    if (tab !== 'quit') return;
    drawQuitImage(hero).then((blob) => {
      if (!blob) return;
      if (quitImageUrl) URL.revokeObjectURL(quitImageUrl);
      quitImageUrl = URL.createObjectURL(blob);
      const img = el('quit-img');
      img.src = quitImageUrl;
      img.hidden = false;
    });
  }

  async function shareQuit() {
    const hero = state.habits.filter((habit) => habit.quitAt)
      .sort((a, b) => Number(b.quitAt) - Number(a.quitAt))[0];
    if (!hero) { toast('Сначала добавьте отказ'); return; }

    const blob = await drawQuitImage(hero);
    if (!blob) { toast('Не удалось собрать картинку'); return; }

    const file = new File([blob], 'track-quit.png', { type: 'image/png' });
    const days = quitDays(hero);
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Дни без', text: 'Я без «' + hero.name + '» уже ' + (days > 0 ? days + ' дн.' : quitHours(hero) + ' ч.') });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    toast('Зажмите картинку и сохраните или отправьте её');
  }

  // Картинка для шеринга: дни без, название и факт.
  function drawQuitImage(habit) {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    const dark = document.documentElement.getAttribute('data-scheme') === 'dark';
    const ink = dark ? '#ffffff' : '#0f1419';
    const hint = dark ? '#8e8e93' : '#6b7785';
    const font = (weight, size) => weight + ' ' + size + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const days = quitDays(habit);

    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, dark ? '#0c1e3d' : '#dbe7ff');
    bg.addColorStop(0.55, dark ? '#120a26' : '#efe6ff');
    bg.addColorStop(1, dark ? '#000000' : '#ffe6f0');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    g.fillStyle = hint;
    g.font = font(600, 46);
    g.fillText('TRACK · ДНИ БЕЗ', 80, 130);

    g.fillStyle = ink;
    g.font = font(800, 300);
    g.fillText(days > 0 ? String(days) : String(quitHours(habit)), 80, 470);

    g.font = font(600, 64);
    g.fillText(days > 0
      ? plural(days, 'день', 'дня', 'дней') + ' без'
      : plural(quitHours(habit), 'час', 'часа', 'часов') + ' без', 80, 570);

    g.fillStyle = ink;
    g.font = font(700, 54);
    g.fillText(habit.name, 80, 700);

    g.fillStyle = hint;
    g.font = font(400, 42);
    wrapText(g, quitFact(habit).replace(/\.$/, ''), 80, 800, W - 160, 60);

    const saved = quitSaved(habit);
    if (saved > 0) {
      g.fillStyle = ink;
      g.font = font(700, 48);
      g.fillText('Сэкономлено: ' + money(saved), 80, 1070);
    }

    g.fillStyle = hint;
    g.font = font(400, 34);
    g.fillText('Track · трекер привычек в Telegram', 80, H - 90);

    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  // Разбиваем длинную строку на строки по ширине полотна.
  function wrapText(g, text, x, y, width, lineHeight) {
    const words = String(text).split(' ');
    let line = '';
    words.forEach((word) => {
      const next = line ? line + ' ' + word : word;
      if (g.measureText(next).width > width && line) {
        g.fillText(line, x, y);
        y += lineHeight;
        line = word;
      } else {
        line = next;
      }
    });
    if (line) g.fillText(line, x, y);
  }

  function renderChips() {
    el('emoji-chips').innerHTML = ICON_KEYS.map((key) =>
      '<button type="button" class="chip chip-icon' + (key === form.icon ? ' on' : '') + '" data-icon="' + key + '" aria-label="Иконка"><span class="chip-emoji">' + glyph(key) + '</span></button>'
    ).join('');
    el('goal-chips').innerHTML = GOALS.map((g) =>
      '<button type="button" class="chip chip-text' + (!form.wdays.length && g.value === form.weekly ? ' on' : '') + '" data-goal="' + g.value + '">' + g.label + '</button>'
    ).join('');
    if (!GOALS.some((g) => g.value && g.value === form.weekly)) {
      el('goal-custom').value = form.weekly > 0 ? String(form.weekly) : '';
    }
    el('day-chips').innerHTML = WDAY_ORDER.map((i) =>
      '<button type="button" class="chip chip-text' + (form.wdays.indexOf(i) >= 0 ? ' on' : '') + '" data-wday="' + i + '">' + WDAY_LABELS[i] + '</button>'
    ).join('');
    el('color-chips').innerHTML = COLORS.map((color) =>
      '<button type="button" class="chip chip-color' + (color === form.color ? ' on' : '') + '" data-color="' + color + '" style="--c:' + color + '" aria-label="Цвет"></button>'
    ).join('');
  }

  /* ---------- действия ---------- */
  function toggle(id) {
    const habit = findHabit(id);
    if (!habit || !dueOn(habit, new Date())) return;
    const key = keyOf(new Date());
    const wasDone = !!habit.days[key];
    if (wasDone) delete habit.days[key]; else habit.days[key] = 1;
    save();
    burstId = wasDone ? '' : id;
    render();
    burstId = '';
    haptic(wasDone ? 'undo' : 'done');
    if (!wasDone) {
      const streak = streakOf(habit);
      // На вехах вместо тоста — большой экран с конфетти.
      if (MILESTONES.indexOf(streak) >= 0) showMilestone(streak);
      else toast(streak > 1 ? 'Серия: ' + streak + ' ' + unitOf(habit, streak) + ' подряд' : 'Отлично, первый шаг!');
    }
  }

  /* ---------- вехи: экран с конфетти ---------- */
  function showMilestone(n) {
    el('milestone-kicker').textContent = 'Серия';
    el('milestone-num').textContent = String(n);
    el('milestone-text').textContent = plural(n, 'день подряд', 'дня подряд', 'дней подряд');

    const box = el('confetti');
    box.innerHTML = '';
    for (let i = 0; i < 28; i += 1) {
      const piece = document.createElement('i');
      piece.style.setProperty('--x', (4 + Math.random() * 92).toFixed(1) + '%');
      piece.style.setProperty('--d', (0.7 + Math.random() * 0.8).toFixed(2) + 's');
      piece.style.setProperty('--delay', (Math.random() * 0.25).toFixed(2) + 's');
      piece.style.setProperty('--r', (Math.random() * 720 - 360).toFixed(0) + 'deg');
      piece.style.setProperty('--s', (5 + Math.round(Math.random() * 6)) + 'px');
      piece.style.setProperty('--c', COLORS[i % COLORS.length]);
      box.appendChild(piece);
    }

    el('milestone').hidden = false;
    haptic('done');
    clearTimeout(milestoneTimer);
    milestoneTimer = setTimeout(() => { el('milestone').hidden = true; }, 2600);
  }

  function removeHabit(id) {
    const index = state.habits.findIndex((h) => h.id === id);
    if (index < 0) return;
    undone = { habit: state.habits[index], index: index };
    state.habits.splice(index, 1);
    save();
    render();
    haptic('warn');
    toast('Привычка удалена', 'Отменить', () => {
      if (!undone) return;
      state.habits.splice(Math.min(undone.index, state.habits.length), 0, undone.habit);
      undone = null;
      save();
      render();
    });
  }

  function resetData() {
    const go = () => {
      state.habits = [];
      undone = null;
      save();
      render();
      haptic('bad');
      toast('Данные удалены');
    };
    const message = 'Удалить все привычки и историю отметок? Это нельзя отменить.';
    // В браузере объект Telegram есть, но showConfirm не работает — тогда спрашиваем браузером.
    if (tg && typeof tg.showConfirm === 'function') {
      try {
        tg.showConfirm(message, (ok) => { if (ok) go(); });
        return;
      } catch (err) { /* диалог недоступен — спросим браузером */ }
    }
    if (window.confirm(message)) go();
  }

  function setTheme(name) {
    if (THEMES.indexOf(name) < 0 || state.theme === name) return;
    state.theme = name;
    save();
    applyScheme();
    renderSettings();
    haptic('pick');
  }

  /* ---------- полный экран ---------- */
  function isFull() {
    return Boolean(tg && tg.isFullscreen);
  }

  let fullAsked = false;

  // Полный экран просим один раз и только после касания — иначе Telegram откажет.
  function askFullscreen() {
    if (fullAsked || !tg || !tg.requestFullscreen || tg.isFullscreen) return;
    fullAsked = true;
    try { tg.requestFullscreen(); } catch (err) { /* старые клиенты */ }
    setTimeout(syncFullscreen, 500);
  }

  // В полном экране шапки Telegram нет: сверху «язычок», потяните вниз — выход.
  function bindGrip() {
    const grip = el('full-grip');
    let startY = 0;
    let moved = 0;

    grip.addEventListener('touchstart', (event) => {
      startY = event.touches[0].clientY;
      moved = 0;
      grip.classList.add('is-drag');
    }, { passive: true });

    grip.addEventListener('touchmove', (event) => {
      moved = Math.max(0, event.touches[0].clientY - startY);
      grip.style.transform = 'translateX(-50%) translateY(' + Math.min(moved, 40) + 'px)';
    }, { passive: true });

    grip.addEventListener('touchend', () => {
      grip.classList.remove('is-drag');
      grip.style.transform = '';
      if (moved > 26) {
        if (tg && tg.exitFullscreen) tg.exitFullscreen();
        haptic('pick');
      } else if (moved < 6 && tg && tg.exitFullscreen) {
        tg.exitFullscreen();
        haptic('pick');
      }
    });
  }

  function syncFullscreen() {
    const full = isFull();
    const toggle = el('full-switch');
    toggle.classList.toggle('on', full);
    toggle.setAttribute('aria-checked', String(full));
    document.documentElement.classList.toggle('is-full', full);
  }

  function toggleFullscreen() {
    if (!tg) { toast('На весь экран — только в Telegram'); return; }
    // В браузере (без initData) нет хоста Telegram: тумблер честно говорит об этом.
    if (!tg.initData) { toast('На весь экран работает только в Telegram'); syncFullscreen(); return; }

    const before = Boolean(tg.isFullscreen);
    if (before) {
      if (tg.exitFullscreen) tg.exitFullscreen();
    } else if (tg.requestFullscreen) {
      try { tg.requestFullscreen(); } catch (err) { /* старые клиенты */ }
    } else if (tg.expand) {
      tg.expand();
      toast('Версия Telegram не умеет полный экран — развернули окно');
    }

    haptic('pick');
    setTimeout(() => {
      syncFullscreen();
      // Клиент не дал полный экран — хотя бы разворачиваем окно, как умеет.
      if (!before && !isFull() && tg.expand) {
        tg.expand();
        toast('Полный экран недоступен в этой версии Telegram — развернули окно');
        setTimeout(syncFullscreen, 300);
      }
    }, 500);
  }

  function addHabit() {
    const input = el('habit-name');
    const name = input.value.trim();
    if (!name) { input.focus(); toast('Введите название'); return; }
    state.habits.push({
      id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name.slice(0, 40),
      icon: form.icon,
      color: form.color,
      weekly: form.wdays.length ? 0 : form.weekly,
      monthGoal: Math.max(0, Number(el('goal-month').value) || 0),
      wdays: form.wdays.slice().sort(),
      days: {},
      frozen: {},
      notes: {},
      remindAt: '',
      quitAt: 0,
      createdAt: Date.now()
    });
    input.value = '';
    save();
    render();
    closeSheets();
    haptic('done');
    toast('Привычка добавлена');
  }

  /* ---------- начало отказа ---------- */
  function addQuit() {
    const input = el('q-name');
    const name = input.value.trim();
    if (!name) { input.focus(); toast('Введите название'); return; }
    const id = 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    state.habits.push({
      id: id,
      name: name.slice(0, 40),
      icon: qform.icon,
      color: qform.color,
      weekly: 0,
      wdays: [],
      days: {},
      frozen: {},
      notes: {},
      remindAt: '',
      quitAt: Math.min(parseDay(el('q-date').value), Date.now()),
      quitPrice: Math.max(0, Number(el('q-price').value) || 0),
      quitBest: 0,
      createdAt: Date.now()
    });
    quitHeroId = id;
    input.value = '';
    save();
    render();
    closeSheets();
    haptic('done');
    toast('Пошёл счёт дней без');
  }

  /* ---------- шторка привычки ---------- */
  function openHabit(id) {
    const habit = findHabit(id);
    if (!habit) return;
    editingId = id;
    el('hb-quit-field').hidden = !habit.quitAt;
    el('hb-quit-date').value = habit.quitAt ? dayValue(habit.quitAt) : '';
    el('hb-note').value = habit.notes[keyOf(new Date())] || '';
    el('hb-time').value = habit.remindAt || '';
    // Время доступно всем: напоминание шлёт сервер, а без него — Календарь телефона.
    el('hb-remind-hint').textContent = habit.remindAt
      ? 'Календарь телефона напомнит каждый день в это время, сервер — при подключении.'
      : 'Выберите время: напоминание можно добавить в Календарь телефона — без бота и сервера.';
    renderHabitSheet();
    openSheet('sheet-habit');
  }

  function renderHabitSheet() {
    const habit = findHabit(editingId);
    if (!habit) return;
    const now = new Date();
    const streak = streakOf(habit);
    el('hb-title').innerHTML = iconMarkup(habit) + '<span>' + esc(habit.name) + '</span>';
    el('hb-goal').textContent = habit.quitAt
      ? quitCounter(habit) + ' без · ' + quitFact(habit)
      : (habit.weekly
        ? goalLabel(habit.weekly) + ' · на этой неделе ' + weekCount(habit, now) + ' из ' + habit.weekly
        : (habit.wdays.length ? 'По плану: ' + scheduleLabel(habit) : 'Каждый день')) + ' · серия ' + streak + ' ' + unitOf(habit, streak) +
        (habit.monthGoal ? ' · месяц ' + monthCount(habit) + ' из ' + habit.monthGoal : '');

    // Последние 30 дней полоской: видно, где проседает.
    let bars = '';
    for (let i = 29; i >= 0; i -= 1) {
      const d = shift(now, -i);
      const created = createdKey(habit) <= keyOf(d);
      const done = isDone(habit, d);
      const level = !created ? 'na' : done ? 'on' : dueOn(habit, d) ? 'skip' : 'off';
      bars += '<i class="' + level + (i === 0 ? ' now' : '') + '"></i>';
    }
    el('hb-bars').innerHTML = bars;

    // Последние заметки — видно, как шли дни, а не только сегодняшний.
    const keys = Object.keys(habit.notes || {}).sort().reverse().slice(0, 3);
    el('hb-notes').innerHTML = keys.length
      ? keys.map((key) => {
        const d = parseKey(key);
        return '<li><b>' + d.getDate() + ' ' + MONTHS[d.getMonth()] + '</b><span>' + esc(habit.notes[key]) + '</span></li>';
      }).join('')
      : '<li class="hint">Заметок пока нет — запишите, как прошёл день</li>';

    const yesterday = shift(now, -1);
    const atRisk = !habit.quitAt && canFreeze(habit) && !credited(habit, yesterday);
    const btn = el('hb-freeze');
    btn.hidden = !atRisk;
    btn.textContent = freezesLeft() > 0
      ? 'Заморозить вчера · осталось ' + freezesLeft()
      : 'Заморозки на этот месяц закончились';
  }

  function onFreeze() {
    const habit = findHabit(editingId);
    if (!habit) return;
    if (freezesLeft() === 0) { toast('Заморозки на этот месяц закончились. Больше — в PRO'); return; }
    if (!canFreeze(habit)) return;
    const now = new Date();
    habit.frozen[keyOf(shift(now, -1))] = 1;
    const m = monthKey(now);
    if (state.freezes.m !== m) state.freezes = { m: m, n: 0 };
    state.freezes.n += 1;
    save();
    render();
    renderHabitSheet();
    haptic('done');
    toast('Вчера заморожено, серия цела');
  }

  function saveHabit() {
    const habit = findHabit(editingId);
    if (!habit) return;
    const note = el('hb-note').value.trim().slice(0, NOTE_MAX);
    const key = keyOf(new Date());
    if (note) habit.notes[key] = note; else delete habit.notes[key];
    if (habit.quitAt) habit.quitAt = Math.min(parseDay(el('hb-quit-date').value), Date.now());
    habit.remindAt = el('hb-time').value || '';
    save();
    render();
    closeSheets();
    haptic('done');
    toast('Сохранено');
  }

  /* ---------- напоминание без бота: Календарь телефона ---------- */
  // Событие на каждый день в выбранное время: Календарь напомнит сам, бот не нужен.
  function calendarFile(habit) {
    const at = /^(\d{2}):(\d{2})$/.exec(habit.remindAt || '');
    if (!at) return '';
    const now = new Date();
    const pad = (n) => (n < 10 ? '0' : '') + n;
    const stamp = now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + 'T' +
      pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + pad(now.getUTCSeconds()) + 'Z';
    // Время без часового пояса: Календарь поймёт его как местное, а не чужое.
    // Если это время сегодня уже прошло, начинаем с завтрашнего дня.
    const late = Number(at[1]) * 60 + Number(at[2]) <= now.getHours() * 60 + now.getMinutes();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (late ? 1 : 0));
    const start = day.getFullYear() + pad(day.getMonth() + 1) + pad(day.getDate()) + 'T' + at[1] + at[2] + '00';
    const clean = (text) => String(text).replace(/[\\;,]/g, ' ');
    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Track//Habit//RU',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:' + habit.id + '@track',
      'DTSTAMP:' + stamp,
      'DTSTART:' + start,
      'DURATION:PT5M',
      'RRULE:FREQ=DAILY',
      'SUMMARY:' + clean(habit.name),
      'DESCRIPTION:Привычка из «Track»: отметьте её, и серия растёт.',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:' + clean(habit.name),
      'TRIGGER:-PT0M',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
      ''
    ].join('\r\n');
  }

  async function addToCalendar() {
    const habit = findHabit(editingId);
    if (!habit) return;
    const text = calendarFile({ id: habit.id, name: habit.name, remindAt: el('hb-time').value || habit.remindAt });
    if (!text) { toast('Сначала выберите время'); return; }

    const file = new File([text], 'track-' + habit.id + '.ics', { type: 'text/calendar' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Напоминание' });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    toast('Файл .ics: откройте его и добавьте событие в Календарь');
  }

  /* ---------- итоги недели ---------- */
  function weekRecap() {
    const now = new Date();
    let total = 0;
    let done = 0;
    for (let i = 0; i < WEEK; i += 1) {
      const s = dayStats(shift(now, -i));
      total += s.total;
      done += s.done;
    }
    const rows = state.habits.filter((h) => !h.quitAt).map((h) => {
      let count = 0;
      let target = h.weekly;
      if (h.weekly) {
        count = weekCount(h, now);
      } else {
        target = 0;
        for (let i = 0; i < WEEK; i += 1) {
          const d = shift(now, -i);
          if (!dueOn(h, d)) continue;
          target += 1;
          if (isDone(h, d)) count += 1;
        }
      }
      return { habit: h, done: count, target: target };
    });
    return { rows: rows, total: total, done: done, percent: total ? Math.round((done / total) * 100) : 0, top: topStreak() };
  }

  function drawRecap(r) {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    const dark = document.documentElement.getAttribute('data-scheme') === 'dark';
    const ink = dark ? '#ffffff' : '#0f1419';
    const hint = dark ? '#8e8e93' : '#6b7785';
    const track = dark ? 'rgba(255, 255, 255, .16)' : 'rgba(15, 20, 25, .10)';
    const font = (weight, size) => weight + ' ' + size + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    g.fillStyle = dark ? '#000000' : '#f2f2f7';
    g.fillRect(0, 0, W, H);

    g.fillStyle = hint;
    g.font = font(500, 40);
    g.fillText('TRACK · ИТОГИ НЕДЕЛИ', 80, 120);

    g.fillStyle = ink;
    g.font = font(700, 120);
    g.fillText(r.percent + '%', 80, 270);

    g.fillStyle = hint;
    g.font = font(400, 36);
    g.fillText('выполнено за 7 дней: ' + r.done + ' из ' + r.total, 80, 330);

    let y = 430;
    r.rows.slice(0, 6).forEach((row) => {
      const ratio = row.target ? Math.min(1, row.done / row.target) : 0;
      g.fillStyle = ink;
      g.font = font(600, 42);
      g.fillStyle = row.habit.color;
      g.beginPath();
      g.arc(96, y - 14, 14, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = ink;
      g.fillText(row.habit.name, 130, y);
      g.fillStyle = hint;
      g.font = font(500, 36);
      g.textAlign = 'right';
      g.fillText(row.done + ' / ' + row.target, 1000, y);
      g.textAlign = 'left';
      g.fillStyle = track;
      g.fillRect(80, y + 30, 920, 28);
      g.fillStyle = row.habit.color;
      g.fillRect(80, y + 30, Math.round(920 * ratio), 28);
      y += 140;
    });

    g.fillStyle = ink;
    g.font = font(600, 40);
    g.fillText('Лучшая серия: ' + r.top.n + ' ' + (r.top.habit ? unitOf(r.top.habit, r.top.n) : ''), 80, H - 140);
    g.fillStyle = hint;
    g.font = font(400, 34);
    g.fillText('Track · трекер привычек в Telegram', 80, H - 80);

    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  async function refreshRecap() {
    const blob = await drawRecap(weekRecap());
    if (!blob) return;
    if (recapUrl) URL.revokeObjectURL(recapUrl);
    recapUrl = URL.createObjectURL(blob);
    const img = el('recap-img');
    img.src = recapUrl;
    img.hidden = false;
  }

  async function shareRecap() {
    const blob = await drawRecap(weekRecap());
    if (!blob) { toast('Не удалось собрать картинку'); return; }
    const file = new File([blob], 'track-week.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Итоги недели', text: 'Мои привычки за неделю' });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    toast('Зажмите картинку выше и сохраните или отправьте её');
  }

  /* ---------- приглашение ---------- */
  function share() {
    const user = tg && tg.initDataUnsafe ? tg.initDataUnsafe.user : null;
    const ref = user && user.id ? 'ref_' + user.id : '';
    const link = cfg.botUsername
      ? 'https://t.me/' + cfg.botUsername + (ref ? '?startapp=' + ref : '')
      : location.origin + location.pathname;
    const text = 'Отмечаю привычки в «Track» — 30 секунд в день. Присоединяйся:';

    if (tg && tg.openTelegramLink) {
      tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(text));
    } else if (navigator.share) {
      navigator.share({ text: text, url: link }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(link).then(() => toast('Ссылка скопирована'), () => {});
    }
  }

  /* ---------- вкладки ---------- */
  function showTab(name) {
    if (TABS.indexOf(name) < 0) return;
    const dir = TABS.indexOf(name) >= TABS.indexOf(tab) ? 1 : -1;
    haptic('pick');
    tab = name;
    if (name === 'today' || name === 'quit') listStagger = true;
    if (name === 'today') renderToday();
    else if (name === 'quit') renderQuit();
    else if (name === 'stats') renderStats();
    else renderSettings();
    TABS.forEach((t) => { el('tab-' + t).hidden = t !== name; });
    const panel = el('tab-' + name);
    panel.style.setProperty('--dir', String(dir));
    panel.classList.remove('enter');
    void panel.offsetWidth;
    panel.classList.add('enter');
    document.querySelectorAll('.tab').forEach((b) => {
      const on = b.getAttribute('data-tab') === name;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (name === 'stats') refreshRecap();
    syncBackButton();
    window.scrollTo(0, 0);
  }

  function anySheetOpen() {
    return SHEETS.some((id) => !el(id).hidden);
  }

  function syncBackButton() {
    if (!tg || !tg.BackButton) return;
    if (anySheetOpen() || tab !== 'today') tg.BackButton.show(); else tg.BackButton.hide();
  }

  function onBack() {
    if (anySheetOpen()) closeSheets(); else showTab('today');
  }

  /* ---------- приветствие ---------- */
  const SLIDES = 3;
  let slide = 0;
  let touchStartX = 0;

  function renderSlide() {
    el('welcome-track').style.transform = 'translateX(' + (-slide * 100) + '%)';
    document.querySelectorAll('.welcome-dots i').forEach((dot, i) => dot.classList.toggle('on', i === slide));
    el('welcome-next').textContent = slide === SLIDES - 1 ? 'Начать' : 'Далее';
  }

  function showWelcome() {
    slide = 0;
    renderSlide();
    el('welcome').hidden = false;
  }

  function closeWelcome() {
    state.onboarded = true;
    state.welcomeVersion = WELCOME;
    save();
    el('welcome').hidden = true;
    haptic('pick');
  }

  function nextSlide() {
    if (slide < SLIDES - 1) {
      slide += 1;
      renderSlide();
      haptic('pick');
    } else {
      closeWelcome();
    }
  }

  function onSwipe(endX) {
    const dx = endX - touchStartX;
    if (dx < -40 && slide < SLIDES - 1) { slide += 1; renderSlide(); }
    else if (dx > 40 && slide > 0) { slide -= 1; renderSlide(); }
  }

  /* ---------- шторки и уведомления ---------- */
  function openSheet(id) {
    SHEETS.forEach((sheet) => { el(sheet).hidden = sheet !== id; });
    document.body.classList.add('locked');
    syncBackButton();
    if (id === 'paywall') renderPlans();
    if (id === 'sheet-add') {
      el('goal-custom').value = '';
      el('goal-month').value = '';
      setTimeout(() => el('habit-name').focus(), 220);
    }
    if (id === 'sheet-quit') {
      el('q-date').value = dayValue(Date.now());
      el('q-price').value = '';
      renderQuitForm();
      setTimeout(() => el('q-name').focus(), 220);
    }
  }

  function renderQuitForm() {
    el('q-icons').innerHTML = QUIT_ICONS.map((key) =>
      '<button type="button" class="chip chip-icon' + (key === qform.icon ? ' on' : '') + '" data-qicon="' + key + '" aria-label="Иконка"><span class="chip-emoji">' + glyph(key) + '</span></button>'
    ).join('');
    el('q-colors').innerHTML = COLORS.map((color) =>
      '<button type="button" class="chip chip-color' + (color === qform.color ? ' on' : '') + '" data-qcolor="' + color + '" style="--c:' + color + '" aria-label="Цвет"></button>'
    ).join('');
  }

  // Дата из поля в миллисекунды; пусто — сегодня.
  function parseDay(value) {
    const parts = String(value || '').split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return Date.now();
    return new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  }

  function dayValue(ms) {
    const d = new Date(Number(ms) || Date.now());
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function closeSheets() {
    SHEETS.forEach((sheet) => { el(sheet).hidden = true; });
    document.body.classList.remove('locked');
    editingId = null;
    syncBackButton();
  }

  /* ---------- шторка: смахнуть вниз ---------- */
  let dragCard = null;
  let dragStartY = 0;
  let dragLastY = 0;
  let dragRaf = 0;

  function bindSheetDrag() {
    document.querySelectorAll('.sheet-card').forEach((card) => {
      card.addEventListener('touchstart', (event) => {
        // Тянем только за «язычок» и заголовок, чтобы не мешать полям и кнопкам.
        if (event.target.closest('input, textarea, button')) return;
        dragCard = card;
        dragStartY = event.touches[0].clientY;
        dragLastY = dragStartY;
        card.style.transition = 'none';
      }, { passive: true });

      card.addEventListener('touchmove', (event) => {
        if (dragCard !== card) return;
        dragLastY = event.touches[0].clientY;
        // Пишем в кадр, а не на каждое движение пальца: так шторка не дёргается.
        if (dragRaf) return;
        dragRaf = requestAnimationFrame(() => {
          dragRaf = 0;
          if (dragCard !== card) return;
          const dy = Math.max(0, dragLastY - dragStartY);
          card.style.transform = dy ? 'translateY(' + dy + 'px)' : '';
        });
      }, { passive: true });

      card.addEventListener('touchend', () => {
        if (dragCard !== card) return;
        const moved = dragLastY - dragStartY;
        dragCard = null;
        if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
        card.style.transition = '';
        card.style.transform = '';
        if (moved > 90) closeSheets();
        if (moved > 4) haptic('pick');
      });
    });
  }

  function toast(text, actionLabel, onAction) {
    const previous = document.querySelector('.toast');
    if (previous) previous.remove();

    const node = document.createElement('div');
    node.className = 'toast';
    const label = document.createElement('span');
    label.textContent = text;
    node.appendChild(label);

    if (actionLabel && onAction) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = actionLabel;
      button.addEventListener('click', () => { onAction(); node.remove(); });
      node.appendChild(button);
    }

    document.body.appendChild(node);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.remove(), actionLabel ? 4500 : 2200);
  }

  // Виды отдачи: успех и предупреждение — уведомление, отмена — мягкий удар, выбор — щелчок.
  function haptic(kind) {
    try {
      const hf = tg && tg.HapticFeedback;
      if (!hf) return;
      if (kind === 'done') hf.notificationOccurred('success');
      else if (kind === 'warn') hf.notificationOccurred('warning');
      else if (kind === 'bad') hf.notificationOccurred('error');
      else if (kind === 'undo') hf.impactOccurred('soft');
      else if (kind === 'pick') hf.selectionChanged();
    } catch (err) { /* не критично */ }
  }

  /* ---------- окружение ---------- */
  function applyScheme() {
    const pref = state.theme || 'auto';
    let dark;
    if (pref === 'auto') {
      dark = tg && tg.colorScheme
        ? tg.colorScheme === 'dark'
        : !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } else {
      dark = pref === 'dark';
    }
    const bg = dark ? '#000000' : '#f2f2f7';
    document.documentElement.setAttribute('data-scheme', dark ? 'dark' : 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
    if (tg) {
      try {
        if (tg.setHeaderColor) tg.setHeaderColor(bg);
        if (tg.setBackgroundColor) tg.setBackgroundColor(bg);
      } catch (err) { /* старые клиенты Telegram */ }
    }
  }

  function readEntryParams() {
    const fromTg = tg && tg.initDataUnsafe ? tg.initDataUnsafe.start_param : '';
    const fromUrl = new URLSearchParams(location.search).get('startapp');
    const match = /^ref_(\d+)$/.exec(fromTg || fromUrl || '');
    if (match && !state.ref) {
      state.ref = { id: match[1], at: Date.now() };
      save();
    }
    // Демо-PRO по ссылке работает только без сервера: с сервером статус берём у него.
    if (!cfg.apiUrl && new URLSearchParams(location.search).get('pro') === '1') state.pro = true;
  }

  function bind() {
    el('add').addEventListener('click', () => {
      if (canAdd()) openSheet('sheet-add'); else openSheet('paywall');
    });
    el('share').addEventListener('click', share);
    el('save').addEventListener('click', addHabit);
    el('pro-buy').addEventListener('click', buyPro);
    el('status-pill').addEventListener('click', () => {
      if (state.pro) toast('PRO активен');
      else openSheet('paywall');
      haptic('pick');
    });
    el('full-switch').addEventListener('click', toggleFullscreen);
    el('quit-add').addEventListener('click', () => {
      if (canAdd()) openSheet('sheet-quit'); else openSheet('paywall');
    });
    el('q-save').addEventListener('click', addQuit);
    el('quit-share').addEventListener('click', shareQuit);
    el('quit-picker').addEventListener('click', (event) => {
      const pick = event.target.closest('[data-quit-pick]');
      if (!pick) return;
      const id = pick.getAttribute('data-quit-pick');
      if (id === quitHeroId) return;
      quitHeroId = id;
      renderQuit();
      haptic('pick');
    });
    el('q-name').addEventListener('keydown', (event) => { if (event.key === 'Enter') addQuit(); });
    el('q-icons').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-qicon]');
      if (!chip) return;
      qform.icon = chip.getAttribute('data-qicon');
      renderQuitForm();
      haptic('pick');
    });
    el('q-colors').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-qcolor]');
      if (!chip) return;
      qform.color = chip.getAttribute('data-qcolor');
      renderQuitForm();
      haptic('pick');
    });
    el('pro-restore').addEventListener('click', restorePro);
    el('pro-line').addEventListener('click', () => { if (!state.pro) openSheet('paywall'); });
    el('plan-seg').addEventListener('click', (event) => {
      const button = event.target.closest('[data-plan]');
      if (!button) return;
      const next = button.getAttribute('data-plan');
      if (PLANS.indexOf(next) < 0 || next === plan) return;
      plan = next;
      renderPlans();
      haptic('pick');
    });
    el('hb-save').addEventListener('click', saveHabit);
    el('hb-cal').addEventListener('click', addToCalendar);
    el('hb-freeze').addEventListener('click', onFreeze);
    el('recap-share').addEventListener('click', shareRecap);

    document.querySelectorAll('.tab').forEach((b) => {
      b.addEventListener('click', () => showTab(b.getAttribute('data-tab')));
    });

    el('theme-seg').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-theme]');
      if (btn) setTheme(btn.getAttribute('data-theme'));
    });
    el('menu-pro').addEventListener('click', () => {
      if (state.pro) toast('PRO уже активен'); else openSheet('paywall');
    });
    el('welcome-next').addEventListener('click', nextSlide);
    el('welcome-skip').addEventListener('click', closeWelcome);
    el('welcome').addEventListener('touchstart', (event) => { touchStartX = event.changedTouches[0].clientX; }, { passive: true });
    el('welcome').addEventListener('touchend', (event) => onSwipe(event.changedTouches[0].clientX), { passive: true });
    el('menu-help').addEventListener('click', showWelcome);
    el('menu-invite').addEventListener('click', share);
    el('menu-reset').addEventListener('click', resetData);

    el('list').addEventListener('click', (event) => {
      const toggleBtn = event.target.closest('[data-toggle]');
      if (toggleBtn) { toggle(toggleBtn.getAttribute('data-toggle')); return; }
      const delBtn = event.target.closest('[data-del]');
      if (delBtn) { removeHabit(delBtn.getAttribute('data-del')); return; }
      const openBtn = event.target.closest('[data-open]');
      if (openBtn) openHabit(openBtn.getAttribute('data-open'));
    });

    el('quit-list').addEventListener('click', (event) => {
      const openBtn = event.target.closest('[data-open]');
      if (openBtn) { openHabit(openBtn.getAttribute('data-open')); return; }
      const delBtn = event.target.closest('[data-qdel]');
      if (delBtn) removeHabit(delBtn.getAttribute('data-qdel'));
    });

    el('emoji-chips').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-icon]');
      if (!chip) return;
      form.icon = chip.getAttribute('data-icon');
      renderChips();
      haptic('pick');
    });

    el('goal-chips').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-goal]');
      if (!chip) return;
      form.weekly = Number(chip.getAttribute('data-goal'));
      form.wdays = [];
      el('goal-custom').value = '';
      renderChips();
      haptic('pick');
    });

    // Своя цель: любое число от 1 до 7 без отдельных чипов.
    el('goal-custom').addEventListener('input', (event) => {
      const value = Math.min(7, Math.max(0, Number(event.target.value) || 0));
      form.weekly = value;
      form.wdays = [];
      document.querySelectorAll('#goal-chips [data-goal]').forEach((chip) => {
        chip.classList.toggle('on', Number(chip.getAttribute('data-goal')) === value); 
      });
    });

    el('day-chips').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-wday]');
      if (!chip) return;
      const day = Number(chip.getAttribute('data-wday'));
      const at = form.wdays.indexOf(day);
      if (at >= 0) form.wdays.splice(at, 1); else form.wdays.push(day);
      if (form.wdays.length) form.weekly = 0;
      renderChips();
      haptic('pick');
    });

    el('color-chips').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-color]');
      if (!chip) return;
      form.color = chip.getAttribute('data-color');
      renderChips();
      haptic('pick');
    });

    document.querySelectorAll('[data-close]').forEach((button) => {
      button.addEventListener('click', closeSheets);
    });

    SHEETS.forEach((id) => {
      el(id).addEventListener('click', (event) => { if (event.target === el(id)) closeSheets(); });
    });

    el('habit-name').addEventListener('keydown', (event) => { if (event.key === 'Enter') addHabit(); });
    bindSheetDrag();
  }

  function unlockProDemo() {
    state.pro = true;
    state.proPlan = 'lifetime';
    state.proUntil = 0;
    save();
    render();
    closeSheets();
    haptic('done');
    toast('PRO включён (демо)');
  }

  /* ---------- облако: прогресс и оплата ---------- */
  // Одна ручка на всё — адрес в cfg.apiUrl: Supabase → …/functions/v1/pay,
  // свой сервер → …/api/pay. initData уходит в заголовке, а не в адресе.
  function cloudReady() {
    return Boolean(cfg.apiUrl && tg && tg.initData);
  }

  function api(action, body) {
    const payload = Object.assign({ action: action }, body || {});
    return fetch(cfg.apiUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-init-data': tg && tg.initData ? tg.initData : ''
      },
      body: JSON.stringify(payload)
    }).then((res) => res.json()).catch(() => null);
  }

  function snapshot() {
    return { habits: state.habits, freezes: state.freezes };
  }

  // Привычки объединяем по id: чужие отметки не теряем, свои при совпадении важнее.
  function mergeHabits(local, remote) {
    const byId = new Map();
    remote.forEach((habit) => {
      if (habit && typeof habit.id === 'string') byId.set(habit.id, habit);
    });
    local.forEach((habit) => {
      if (!habit || typeof habit.id !== 'string') return;
      const other = byId.get(habit.id);
      if (!other) { byId.set(habit.id, habit); return; }
      byId.set(habit.id, Object.assign({}, other, habit, {
        days: Object.assign({}, other.days || {}, habit.days || {}),
        frozen: Object.assign({}, other.frozen || {}, habit.frozen || {}),
        notes: Object.assign({}, other.notes || {}, habit.notes || {})
      }));
    });
    return Array.from(byId.values()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  function applyPro(data) {
    if (typeof data.pro !== 'boolean') return;
    state.pro = data.pro;
    state.proPlan = data.plan || '';
    state.proUntil = Number(data.until) || 0;
  }

  let syncTimer = 0;

  // После каждой отметки не дёргаем сервер сразу: ждём 1.5 с паузы.
  function scheduleSync() {
    if (!cloudReady()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => { cloudSync(); }, 1500);
  }

  // Сначала забираем серверное, объединяем по id, потом отдаём своё.
  function cloudSync() {
    if (!cloudReady()) return Promise.resolve(null);
    return api('sync', {}).then((data) => {
      if (!data) return null;
      applyPro(data);

      let merged = false;
      if (data.state && Array.isArray(data.state.habits)) {
        const before = JSON.stringify(state.habits);
        state.habits = mergeHabits(state.habits, data.state.habits);
        merged = JSON.stringify(state.habits) !== before;
        if (merged) render();
      }

      const sentAt = Date.now();
      return api('sync', { savedAt: sentAt, state: snapshot() }).then((saved) => {
        if (!saved) return data;
        applyPro(saved);
        if (saved.over) toast(saved.error || 'Лимит бесплатной версии');
        state.syncedAt = Number(saved.savedAt) || sentAt;
        saveQuiet();
        return saved;
      });
    });
  }

  function buyPro() {
    if (state.pro) { toast('PRO уже активен'); return; }
    if (!cloudReady()) { unlockProDemo(); return; }

    const button = el('pro-buy');
    button.disabled = true;
    toast('Готовим счёт…');
    api('invoice', { plan: plan }).then((data) => {
      button.disabled = false;
      if (!data || !data.url) {
        toast(data && data.error ? 'Ошибка: ' + data.error : 'Не удалось создать счёт');
        return;
      }
      tg.openInvoice(data.url, (status) => {
        if (status === 'paid') refreshPro(true);
        else if (status === 'cancelled') toast('Оплата отменена');
        else if (status === 'failed') toast('Плата не прошла');
        else if (status === 'pending') toast('Ожидаем оплату');
      });
    });
  }

  // Сверяем покупку с сервером: так PRO возвращается на новом устройстве.
  // После оплаты сервер может узнать о платеже на пару секунд позже — поэтому повторы.
  function refreshPro(loud, attempt) {
    if (!cloudReady()) {
      if (loud) unlockProDemo();
      return;
    }
    const tryNo = attempt || 0;
    cloudSync().then((data) => {
      if (!data) {
        if (loud && tryNo < 3) { setTimeout(() => refreshPro(true, tryNo + 1), 1500); return; }
        if (loud) { toast('Не удалось проверить покупку'); renderPlans(); }
        return;
      }
      if (data.pro) {
        if (!loud) return;
        closeSheets();
        haptic('done');
        toast(data.plan === 'monthly' ? 'PRO на месяц активен' : 'PRO навсегда активен');
        return;
      }
      if (loud && tryNo < 3) { setTimeout(() => refreshPro(true, tryNo + 1), 1500); return; }
      if (loud) toast('Покупка не найдена');
    });
  }

  function restorePro() {
    if (!cloudReady()) { toast('Восстановление включится вместе с сервером'); return; }
    toast('Проверяем покупку…');
    refreshPro(true);
  }

  function init() {
    applyScheme();
    readEntryParams();

    if (tg) {
      tg.ready();
      if (tg.expand) tg.expand();
      if (tg.onEvent) tg.onEvent('themeChanged', applyScheme);
      if (tg.BackButton) tg.BackButton.onClick(onBack);
      if (tg.onEvent) tg.onEvent('fullscreenChanged', syncFullscreen);
      if (tg.onEvent) tg.onEvent('viewportChanged', syncFullscreen);
      // Telegram принимает запрос полного экрана только после касания — просим и так, и по первому тапу.
      document.addEventListener('pointerdown', askFullscreen, { once: true, passive: true });
    }
    bindGrip();
    askFullscreen();
    syncFullscreen();
    // Счётчики «без» тикают сами: раз в полминуты перерисовываем «Сегодня».
    clearInterval(quitTimer);
    quitTimer = setInterval(() => {
      if ((tab === 'today' || tab === 'quit') && state.habits.some((habit) => habit.quitAt)) render();
    }, 30000);

    el('paywall-lead').textContent = 'В бесплатной версии — ' + cfg.freeLimit + ' привычки. PRO снимает лимит.';
    el('wl-freeze').textContent = cfg.freezeFree;
    el('wl-limit').textContent = cfg.freeLimit;

    renderChips();
    render();
    bind();
    lockZoom();
    syncBackButton();
    if (cloudReady()) cloudSync();
    // Заставка держится ~2.9 с; приветствие показываем сразу после неё.
    if (!state.onboarded) setTimeout(showWelcome, 2900);
  }

  // Приближать и отдалять двумя пальцами нельзя: жест ломал раскладку экрана.
  function lockZoom() {
    ['gesturestart', 'gesturechange'].forEach((type) => {
      document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
    });
    document.addEventListener('touchmove', (event) => {
      if (event.touches.length > 1) event.preventDefault();
    }, { passive: false });
  }

  init();
})();
