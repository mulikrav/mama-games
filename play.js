'use strict';

const $ = s => document.querySelector(s);

const recipes = {
  color: [
    '«Я вижу что-то красное. Угадаешь, что это?»',
    'Загадайте красную вещь. Подскажите, какой она формы.',
    'Теперь ребёнок загадывает, а вы угадываете.',
  ],
  picnic: [
    '«Я беру на пикник яблоко. А ты что возьмёшь?»',
    'Повторите оба слова и добавьте третье.',
    'Пропустите одно слово. Пусть ребёнок угадает, что исчезло.',
  ],
  path: [
    '«Моя ладонь — домик. Покажешь мышонку дорогу?»',
    'Положите ладонь на стол. Пусть ребёнок «шагает» к ней пальчиками.',
    'Скажите «Лужа!». Придумайте, как её обойти.',
  ],
  music: [
    '«Хлоп, хлоп, руки на колени! А теперь ты!»',
    'Повторите ритм вместе. В следующий раз замрите после хлопков.',
    'Пусть ребёнок закончит движение и придумает свой ритм.',
  ],
  tracks: [
    '«Кто это тихонько идёт к мышонку в гости?»',
    'Пройдитесь двумя пальцами по одеялу. Пусть ребёнок назовёт гостя.',
    'Шёпотом пожелайте мышонку доброй ночи от имени гостя.',
  ],
  nika: [
    '«Мышонок потерял красный носок! Видишь что-нибудь красное?»',
    'Найдите глазами три красные вещи.',
    'Загадайте одну из них. Пусть ребёнок угадает её по форме.',
    '',
  ],
  marina: [
    '«Смотри, у зайца три уха! Разве так бывает?»',
    'У освещённой стены покажите тень двух пальцев. Поднимите третий.',
    'Спросите, что торчит между ушами. Может, это пропавший носок?',
    'Нужна светлая стена.',
  ],
  yulia: [
    '«Отправим зайцу письмо на самолёте?»',
    'Сложите лист вдоль и раскройте. Загните верхние углы к сгибу. Сложите лист пополам и отогните крылья.',
    'Запустите самолётик в корзину. Можно просто смять письмо в мячик.',
    'Возьмите лист бумаги и пустую корзину.',
  ],
};

function safeImg(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function buildItems() {
  const baseGames = Array.isArray(window.GAMES) ? window.GAMES : [];
  const moms = Array.isArray(window.FAMILY) ? window.FAMILY : [];
  return [...baseGames, ...moms].map(x => {
    const rec = recipes[x.id] || [x.first || '', x.body || '', x.more || ''];
    const src =
      x.id === 'color'
        ? 'img/kitchen.webp'
        : x.img
        ? 'img/' + safeImg(x.img) + '.webp'
        : 'family/' + safeImg(x.id) + '.webp';
    return { ...x, recipe: rec, src };
  });
}

const items = buildItems();
const find = id => items.find(g => g.id === id);
const sequence = ['color', 'picnic', 'path', 'music', 'tracks'];
const channel = { vk: 'ВКонтакте', max: 'MAX', rutube: 'RUTUBE', tiktok: 'TikTok' };

// Remember UTM attribution in current tab only (no PII)
const initialUrl = new URL(location.href);
const rawSrc = initialUrl.searchParams.get('utm_source');
if (Object.hasOwn(channel, rawSrc)) {
  try {
    sessionStorage.setItem('mouse.source', rawSrc);
    sessionStorage.setItem('mouse.medium', initialUrl.searchParams.get('utm_medium') || '');
    sessionStorage.setItem('mouse.campaign', initialUrl.searchParams.get('utm_campaign') || '');
    sessionStorage.setItem('mouse.content', initialUrl.searchParams.get('utm_content') || '');
  } catch {}
}

function getAttribution() {
  const cur = new URL(location.href);
  let src = cur.searchParams.get('utm_source') || '';
  let med = cur.searchParams.get('utm_medium') || '';
  let cmp = cur.searchParams.get('utm_campaign') || '';
  let cnt = cur.searchParams.get('utm_content') || '';
  try {
    if (!src) src = sessionStorage.getItem('mouse.source') || '';
    if (!med) med = sessionStorage.getItem('mouse.medium') || '';
    if (!cmp) cmp = sessionStorage.getItem('mouse.campaign') || '';
    if (!cnt) cnt = sessionStorage.getItem('mouse.content') || '';
  } catch {}
  return { utm_source: src || 'direct', utm_medium: med, utm_campaign: cmp, utm_content: cnt };
}

// Local test event receiver ONLY when opened on local Studio preview (127.0.0.1/localhost /site/)
const isLocalTestCollector =
  (location.hostname === '127.0.0.1' || location.hostname === 'localhost') &&
  location.pathname.startsWith('/site');

function trackTestEvent(eventType, extra = {}) {
  if (!isLocalTestCollector) return;
  const attr = getAttribution();
  const payload = {
    event_type: eventType,
    game_id: extra.game_id || '',
    utm_source: attr.utm_source,
    utm_medium: attr.utm_medium,
    utm_campaign: attr.utm_campaign,
    utm_content: attr.utm_content,
    reason_code: extra.reason_code || '',
    asset: extra.asset || '',
    is_test: true,
  };
  try {
    fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

// Social links in drawer (strictly HTTPS only, empty hidden)
for (const [key, name] of Object.entries(channel)) {
  if (!window.CHANNELS || !window.CHANNELS[key]) continue;
  try {
    const url = new URL(window.CHANNELS[key]);
    if (url.protocol !== 'https:') continue;
    const a = document.createElement('a');
    a.href = url.href;
    a.rel = 'noopener noreferrer';
    a.target = '_blank';
    a.textContent = name;
    $('#social').append(a);
  } catch {}
}

let saved = new Set();
let current = null;
let filter = 'all';
let switchTimer = null;

try {
  saved = new Set(JSON.parse(localStorage.getItem('mouse.v1') || '[]').filter(find));
} catch {}

// Initialize 3D Hero Scene controller (loads GLB strictly AFTER first paint!)
const scene3d =
  window.HeroSceneController && $('#heroCanvas')
    ? new window.HeroSceneController($('#picture'), $('#heroCanvas'))
    : null;

function updateHeart() {
  if (!current) return;
  const active = saved.has(current.id);
  $('#save').setAttribute('aria-pressed', String(active));
  $('#save').setAttribute('aria-label', active ? 'Убрать из избранного' : 'В избранное');
}

function resetFeedbackUI() {
  document.querySelectorAll('.fb-btn').forEach(b => b.setAttribute('aria-pressed', 'false'));
  document.querySelectorAll('.reason-pill').forEach(b => b.setAttribute('aria-pressed', 'false'));
  const reasons = $('#notfitReasons');
  if (reasons) reasons.hidden = true;
}

function step(g, nav = true) {
  if (!g) return;
  const isSwitch = current !== null && current.id !== g.id;
  current = g;

  if (isSwitch) {
    // Smooth 180-220ms non-blocking transition, instructions immediately updated
    clearTimeout(switchTimer);
    $('#picture').classList.add('switching');
    $('.content').classList.add('switching');
    switchTimer = setTimeout(() => {
      $('#picture').classList.remove('switching');
      $('.content').classList.remove('switching');
    }, 200);
  }

  $('#picture').classList.toggle('portrait', Boolean(g.name));
  $('#picture').classList.toggle('kitchen', g.id === 'color');
  $('#art').src = g.src;
  $('#art').alt = g.name || (g.id === 'color' ? 'Мышонок с самолётиком на кухне' : g.title || '');

  const ageLabel = g.age || '4–5 лет';
  $('#time').textContent =
    (g.name ? g.name + ' · ' : '') + ageLabel + ' · ' + g.mins + (g.recipe[3] ? '' : ' · Без подготовки');
  $('#title').textContent = g.title || '';
  document.title = (g.title || 'Игры') + ' · Мама, чем занять?';

  $('#needs').hidden = !g.recipe[3];
  $('#needs').textContent = g.recipe[3] || '';
  $('#line').textContent = g.recipe[0] || '';
  $('#steps').replaceChildren(
    ...g.recipe
      .slice(1, 3)
      .filter(Boolean)
      .map(v => {
        const li = document.createElement('li');
        li.textContent = v;
        return li;
      })
  );

  $('#next').firstChild.textContent = ({ nika: 'Дальше с Мариной', marina: 'Дальше с Юлей' }[g.id] || 'Другая игра') + ' ';
  $('#extra').hidden = !g.name;
  $('#coloring').hidden = g.id !== 'yulia';
  if (g.name) {
    const label = { nika: '1. Ника и красный носок', marina: '2. Марина и три уха', yulia: '3. Юля и самолётик' }[g.id];
    $('#movie').hidden = false;
    $('#movie').textContent =
      '▷ Мультик ' +
      (g.id === 'nika' ? 'с Никой' : g.id === 'marina' ? 'с Мариной' : 'с Юлей') +
      ' · ' +
      (g.id === 'yulia' ? '21' : '22') +
      ' сек';
    $('#film').setAttribute('aria-label', label || g.title);
    $('#time').textContent = 'Серия ' + ({ nika: 1, marina: 2, yulia: 3 }[g.id] || 1) + ' из 3 · ' + g.name + ' · ' + g.mins;
  }

  $('#status').textContent = '';
  resetFeedbackUI();
  updateHeart();

  if (nav) {
    const a = new URL(location.href);
    a.searchParams.delete('game');
    a.searchParams.delete('mom');
    a.hash = g.name ? '#moms' : '';
    a.searchParams.set(g.name ? 'mom' : 'game', g.id);
    // All utm_* params stay preserved automatically in a.searchParams!
    try {
      history.pushState({}, '', a);
    } catch {}
    window.scrollTo(0, 0);
  }

  trackTestEvent('game_open', { game_id: g.id });

  // Load 3D scene asynchronously AFTER text and poster paint (non-blocking)
  if (scene3d) {
    requestAnimationFrame(() => {
      setTimeout(() => scene3d.loadForGame(g.id), 30);
    });
  }
}

$('#next').onclick = () => {
  const nextId =
    { nika: 'marina', marina: 'yulia' }[current.id] ||
    sequence[(sequence.indexOf(current.id) + 1) % sequence.length];
  step(find(nextId) || find('color'));
};

$('#save').onclick = () => {
  if (!current) return;
  if (saved.has(current.id)) saved.delete(current.id);
  else saved.add(current.id);
  updateHeart();
  try {
    localStorage.setItem('mouse.v1', JSON.stringify([...saved]));
  } catch {
    $('#status').textContent = 'Избранное сохранится до закрытия страницы.';
  }
};

// Feedback buttons ("Сыграли" / "Не подошло")
document.addEventListener('click', e => {
  const dl = e.target.closest('a[download], details#paper a');
  if (dl) {
    trackTestEvent('download', { asset: dl.getAttribute('href') || '' });
  }
  const fbBtn = e.target.closest('[data-feedback]');
  if (fbBtn && current) {
    const kind = fbBtn.dataset.feedback;
    document.querySelectorAll('.fb-btn').forEach(x => x.setAttribute('aria-pressed', String(x === fbBtn)));
    if (kind === 'played') {
      $('#notfitReasons').hidden = true;
      $('#status').textContent = 'Здорово! Отметили, что сыграли.';
      trackTestEvent('game_played', { game_id: current.id });
    } else {
      $('#notfitReasons').hidden = false;
      $('#status').textContent = 'Отметили «Не подошло». Можно выбрать причину или нажать «Другая игра».';
      trackTestEvent('game_not_fit', { game_id: current.id });
    }
  }
  const rBtn = e.target.closest('[data-reason]');
  if (rBtn && current) {
    document.querySelectorAll('.reason-pill').forEach(x => x.setAttribute('aria-pressed', String(x === rBtn)));
    $('#status').textContent = 'Спасибо! Причина «' + rBtn.textContent + '» учтена.';
    trackTestEvent('game_not_fit', { game_id: current.id, reason_code: rBtn.dataset.reason });
  }
});

function draw() {
  const tags = [
    ['all', 'Все'],
    ['road', 'В дороге'],
    ['quiet', 'Тихие'],
    ['family', 'С мамами'],
    ['stars', 'Избранное'],
  ];
  $('#filters').replaceChildren(
    ...tags.map(([k, v]) => {
      const b = document.createElement('button');
      b.textContent = v;
      b.setAttribute('aria-pressed', String(k === filter));
      b.onclick = () => {
        filter = k;
        draw();
        $('#filters [aria-pressed=true]')?.focus({ preventScroll: true });
      };
      return b;
    })
  );

  const choices = $('#choices');
  choices.replaceChildren();
  for (const g of items) {
    if (
      !(
        filter === 'all' ||
        (g.tags && g.tags.includes(filter)) ||
        (filter === 'stars' && saved.has(g.id)) ||
        (filter === 'family' && g.name)
      )
    )
      continue;
    const b = document.createElement('button');
    const i = new Image();
    const s = document.createElement('span');
    const small = document.createElement('small');
    i.alt = '';
    i.src = g.src;
    i.loading = 'lazy';
    s.textContent = g.title || '';
    small.textContent = g.when || g.name + ' · ' + g.mins;
    s.append(small);
    b.append(i, s);
    b.dataset.id = g.id;
    b.onclick = () => {
      $('#list').close();
      step(g);
    };
    choices.append(b);
  }
  if (!choices.childElementCount) {
    const p = document.createElement('p');
    p.textContent = 'Нажмите сердечко на картинке игры, чтобы сохранить её здесь.';
    choices.append(p);
  }
}

function list(tag = 'all', paper = false) {
  filter = tag;
  draw();
  $('#paper').open = paper;
  $('#list').showModal();
  $('#list').scrollTop = 0;
  if (paper) $('#paper').scrollIntoView({ block: 'end' });
}

$('#openList').onclick = () => list();
for (const d of document.querySelectorAll('dialog')) {
  d.querySelector('.close').onclick = () => d.close();
  d.onclick = e => {
    if (e.target === d) {
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    }
  };
}

const filmVideo = $('#film video');
filmVideo.onerror = () => {
  $('#film').close();
  $('#movie').hidden = true;
};
$('#movie').onclick = () => {
  if (!current || !current.name) return;
  const url = 'family/' + safeImg(current.id) + '.mp4';
  if (filmVideo.getAttribute('src') !== url) filmVideo.src = url;
  $('#film').showModal();
  filmVideo.play().catch(() => {});
};
$('#film').onclose = () => {
  filmVideo.pause();
  try {
    filmVideo.currentTime = 0;
  } catch {}
};

function route() {
  const a = new URL(location.href);
  if (a.hash === '#stand' && !a.searchParams.has('game') && !a.searchParams.has('mom')) {
    location.replace('stand/index.html' + a.search);
    return;
  }
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  const g = find(a.searchParams.get('game')) || find(a.searchParams.get('mom'));
  const target = g || find(a.hash === '#moms' ? 'nika' : 'color') || items[0];
  step(target, false);
  if (!g && ['#games', '#paper'].includes(a.hash)) list('all', a.hash === '#paper');
}

window.onpopstate = route;
trackTestEvent('landing_visit', {
  game_id: initialUrl.searchParams.get('game') || initialUrl.searchParams.get('mom') || 'color',
});
route();

// Expose clean hook for automated testing (does not affect UX)
window.__mamaApp = { step, find, items, scene3d, getCurrent: () => current };
