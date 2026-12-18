'use strict';

const $ = s => document.querySelector(s);
const dialog = $('#game'), grid = $('#list'), filt = $('#filters'), params = new URLSearchParams(location.search);
const names = { all: 'Все', home: 'Дома', road: 'В дороге', quiet: 'Тихие игры', sleep: 'Перед сном' };
const channels = { vk: 'ВКонтакте', max: 'MAX', tiktok: 'TikTok', rutube: 'RUTUBE' };
const reasons = [
  ['no_mood', 'Нет настроения'],
  ['too_simple', 'Слишком просто'],
  ['too_hard', 'Слишком сложно'],
  ['wrong_place', 'Не та обстановка'],
  ['no_time', 'Мало времени'],
];

const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let filter = 'all', current = null, stars = new Set(), last = null;
try {
  stars = new Set(JSON.parse(localStorage.getItem('mouse.v1') || '[]').filter(id => GAMES.some(g => g.id === id)));
} catch {}

// Remember UTM attribution in current tab only (no PII)
const rawSource = params.get('utm_source');
if (Object.hasOwn(channels, rawSource)) {
  try {
    sessionStorage.setItem('mouse.source', rawSource);
    sessionStorage.setItem('mouse.medium', params.get('utm_medium') || '');
    sessionStorage.setItem('mouse.campaign', params.get('utm_campaign') || '');
    sessionStorage.setItem('mouse.content', params.get('utm_content') || '');
  } catch {}
}

function getAttribution() {
  let src = Object.hasOwn(channels, rawSource) ? rawSource : '';
  let med = params.get('utm_medium') || '';
  let cmp = params.get('utm_campaign') || '';
  let cnt = params.get('utm_content') || '';
  try {
    if (!src) src = sessionStorage.getItem('mouse.source') || '';
    if (!med) med = sessionStorage.getItem('mouse.medium') || '';
    if (!cmp) cmp = sessionStorage.getItem('mouse.campaign') || '';
    if (!cnt) cnt = sessionStorage.getItem('mouse.content') || '';
  } catch {}
  return { utm_source: src || 'direct', utm_medium: med, utm_campaign: cmp, utm_content: cnt };
}

const isLocalTestCollector =
  (location.hostname === '127.0.0.1' || location.hostname === 'localhost') &&
  location.pathname.startsWith('/site');

function trackTestEvent(eventType, extra = {}) {
  if (!isLocalTestCollector) return;
  const attr = getAttribution();
  try {
    fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: eventType,
        game_id: extra.game_id || '',
        utm_source: attr.utm_source,
        utm_medium: attr.utm_medium,
        utm_campaign: attr.utm_campaign,
        utm_content: attr.utm_content,
        reason_code: extra.reason_code || '',
        asset: extra.asset || '',
        is_test: true,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

function makeIcon(k) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#' + k);
  svg.append(use);
  return svg;
}

function safeImgName(img) {
  return String(img || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

// Social links in footer (strictly HTTPS only, empty links stay hidden)
for (const [id, title] of Object.entries(channels)) {
  if (!window.CHANNELS || !window.CHANNELS[id]) continue;
  try {
    const u = new URL(window.CHANNELS[id]);
    if (u.protocol !== 'https:') continue;
    const a = document.createElement('a');
    a.textContent = title;
    a.href = u.href;
    a.rel = 'noopener noreferrer';
    a.target = '_blank';
    $('#social').append(a);
  } catch {}
}

function makeHeartBtn(id, type) {
  const yes = stars.has(id);
  const btn = document.createElement('button');
  btn.className = type + (yes ? ' active' : '');
  btn.dataset.star = id;
  btn.setAttribute('aria-label', yes ? 'Убрать из избранного' : 'В избранное');
  btn.setAttribute('aria-pressed', String(yes));
  btn.append(makeIcon('heart'));
  return btn;
}

function attachCard3DTilt(card) {
  if (reducedMotion) return;
  card.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    if (card.querySelector('.mom-media.playing')) {
      card.classList.remove('tilting');
      card.style.transform = '';
      return;
    }
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    const rx = (0.5 - y) * 10;
    const ry = (x - 0.5) * 11;
    card.classList.add('tilting');
    card.style.setProperty('--mx', Math.round(x * 100) + '%');
    card.style.setProperty('--my', Math.round(y * 100) + '%');
    card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-4px)`;
  });
  card.addEventListener('pointerleave', () => {
    card.classList.remove('tilting');
    card.style.transform = '';
  });
}

function render() {
  const saved = filter === 'saved';
  $('#heading').textContent = saved ? 'Избранное' : 'Игры с мышонком';
  $('#saved').classList.toggle('active', saved);
  $('#count').hidden = stars.size === 0;
  $('#count').textContent = String(stars.size);

  filt.replaceChildren();
  for (const [k, v] of Object.entries(names)) {
    const b = document.createElement('button');
    b.dataset.tag = k;
    b.setAttribute('aria-pressed', String(k === filter));
    b.textContent = v;
    filt.append(b);
  }

  grid.replaceChildren();
  const visible = GAMES.filter(g => (saved ? stars.has(g.id) : filter === 'all' || (g.tags || []).includes(filter)));
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    const p = document.createElement('p');
    p.textContent = 'Здесь появятся игры, которые вы отметите сердечком.';
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.dataset.tag = 'all';
    btn.textContent = 'Посмотреть все игры';
    empty.append(p, btn);
    grid.append(empty);
    return;
  }

  visible.forEach((g, idx) => {
    const article = document.createElement('article');
    if (!reducedMotion) {
      article.className = 'reveal-init';
      setTimeout(() => {
        article.classList.remove('reveal-init');
        article.classList.add('reveal-in');
      }, 45 * idx);
    }

    const glare = document.createElement('div');
    glare.className = 'card-glare';
    glare.setAttribute('aria-hidden', 'true');

    const openBtn = document.createElement('button');
    openBtn.className = 'open';
    openBtn.dataset.game = g.id;

    const img = document.createElement('img');
    img.alt = '';
    img.src = 'img/' + safeImgName(g.img) + '.webp';

    const info = document.createElement('span');
    info.className = 'info';

    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.append(makeIcon('clock'), document.createTextNode(g.mins || ''));

    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = g.title || '';

    const desc = document.createElement('span');
    desc.className = 'desc';
    desc.textContent = g.when || '';

    info.append(meta, title, desc);
    openBtn.append(img, info);
    article.append(glare, openBtn, makeHeartBtn(g.id, 'fav'));
    attachCard3DTilt(article);
    grid.append(article);
  });
}

// Render 3 Mom Chapters (Nika, Marina, Yulia) with inline video swap in place of mom photo (no resize/jump!)
function stopAllMomVideos(exceptCard = null) {
  document.querySelectorAll('.mom-card').forEach(card => {
    if (card === exceptCard) return;
    const media = card.querySelector('.mom-media');
    const vid = card.querySelector('.mom-video');
    const img = card.querySelector('.mom-photo');
    const closeBtn = card.querySelector('.mom-close-vid');
    const btn = card.querySelector('.mom-video-btn');
    if (vid) {
      vid.onended = null;
      vid.ontimeupdate = null;
      vid.pause();
      vid.removeAttribute('src');
      try { vid.load(); } catch {}
      vid.remove();
    }
    if (img) img.hidden = false;
    if (closeBtn) closeBtn.hidden = true;
    if (media) media.classList.remove('playing');
    if (btn) {
      btn.setAttribute('aria-pressed', 'false');
      btn.replaceChildren(makeIcon('play'), document.createTextNode('Мультик'));
    }
  });
}

function applyVideoProtection(vid) {
  vid.playsInline = true;
  vid.controls = true;
  vid.setAttribute('controlsList', 'nodownload noplaybackrate');
  vid.setAttribute('disablePictureInPicture', '');
  vid.setAttribute('disableRemotePlayback', '');
  vid.disablePictureInPicture = true;
  vid.disableRemotePlayback = true;
  vid.addEventListener('contextmenu', e => e.preventDefault());
}

// Prevent right-click "Save video as..." on any video element
document.addEventListener('contextmenu', e => {
  if (e.target.closest('video')) e.preventDefault();
});

function toggleInlineMomVideo(card, momId) {
  const media = card.querySelector('.mom-media');
  const img = card.querySelector('.mom-photo');
  const closeBtn = card.querySelector('.mom-close-vid');
  const btn = card.querySelector('.mom-video-btn');

  if (media.classList.contains('playing')) {
    stopAllMomVideos(null);
    return;
  }

  stopAllMomVideos(null);
  card.classList.remove('tilting');
  card.style.transform = '';

  const vid = document.createElement('video');
  vid.className = 'mom-video';
  vid.poster = 'family/' + safeImgName(momId) + '.webp';
  vid.src = 'family/' + safeImgName(momId) + '.mp4?v=4';
  applyVideoProtection(vid);
  vid.preload = 'auto';

  let finished = false;
  const finishVideo = () => {
    if (finished) return;
    finished = true;
    stopAllMomVideos(null);
  };
  vid.addEventListener('ended', finishVideo);
  vid.addEventListener('timeupdate', () => {
    if (vid.duration && !vid.seeking && vid.currentTime >= vid.duration - 0.15) {
      finishVideo();
    }
  });
  vid.addEventListener('error', () => {
    stopAllMomVideos(null);
    notify('Не удалось загрузить ролик.');
  });

  media.append(vid);
  img.hidden = true;
  if (closeBtn) closeBtn.hidden = false;
  media.classList.add('playing');
  if (btn) {
    btn.setAttribute('aria-pressed', 'true');
    btn.textContent = 'Показать фото';
  }
  const playPromise = vid.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      vid.muted = true;
      vid.play().catch(() => {});
    });
  }
}

function renderMoms() {
  const host = $('#moms-list');
  if (!host || !Array.isArray(window.FAMILY)) return;
  host.replaceChildren();
  window.FAMILY.forEach((m, idx) => {
    const card = document.createElement('div');
    card.className = 'mom-card';
    card.dataset.momCard = m.id;

    const glare = document.createElement('div');
    glare.className = 'card-glare';
    glare.setAttribute('aria-hidden', 'true');

    const media = document.createElement('div');
    media.className = 'mom-media';

    const img = document.createElement('img');
    img.className = 'mom-photo';
    img.src = 'family/' + safeImgName(m.id) + '.webp';
    img.alt = m.name + ' — ' + m.title;
    img.loading = 'lazy';

    const playOverlay = document.createElement('button');
    playOverlay.type = 'button';
    playOverlay.className = 'mom-play-overlay';
    playOverlay.dataset.video = m.id;
    playOverlay.setAttribute('aria-label', 'Включить мультик: ' + m.title);
    const circle = document.createElement('span');
    circle.className = 'mom-play-circle';
    circle.append(makeIcon('play'));
    playOverlay.append(circle);

    const closeVid = document.createElement('button');
    closeVid.type = 'button';
    closeVid.className = 'mom-close-vid';
    closeVid.hidden = true;
    closeVid.setAttribute('aria-label', 'Вернуть фото');
    closeVid.textContent = '×';
    closeVid.onclick = () => stopAllMomVideos(null);

    media.append(img, playOverlay, closeVid);

    const body = document.createElement('div');
    body.className = 'mom-body';

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `Серия ${idx + 1} из 3 · ${m.name} · ${m.mins}`;

    const h3 = document.createElement('h3');
    h3.className = 'title';
    h3.textContent = m.title;

    const desc = document.createElement('div');
    desc.className = 'desc';
    desc.textContent = m.theme;

    const actions = document.createElement('div');
    actions.className = 'mom-actions';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'mom-btn';
    openBtn.dataset.mom = m.id;
    openBtn.textContent = 'Открыть игру';

    const vidBtn = document.createElement('button');
    vidBtn.type = 'button';
    vidBtn.className = 'mom-video-btn';
    vidBtn.dataset.video = m.id;
    vidBtn.setAttribute('aria-pressed', 'false');
    vidBtn.append(makeIcon('play'), document.createTextNode('Мультик'));

    actions.append(openBtn, vidBtn);
    body.append(meta, h3, desc, actions);
    card.append(glare, media, body);
    attachCard3DTilt(card);
    host.append(card);
  });
}

function updateURL(id, isMom = false) {
  const u = new URL(location.href);
  u.searchParams.delete('game');
  u.searchParams.delete('mom');
  if (id) {
    u.hash = isMom ? '#moms' : '';
    u.searchParams.set(isMom ? 'mom' : 'game', id);
  }
  history.replaceState(null, '', u);
}

function burstConfetti(anchorEl) {
  if (reducedMotion || !anchorEl) return;
  const host = anchorEl.closest('.detail');
  if (!host) return;
  const hr = host.getBoundingClientRect();
  const ar = anchorEl.getBoundingClientRect();
  const ox = ar.left - hr.left + ar.width / 2;
  const oy = ar.top - hr.top + ar.height / 2;
  const palette = ['#14674f', '#c44c27', '#f2b84b', '#56a682', '#e07a5f'];
  for (let i = 0; i < 18; i++) {
    const dot = document.createElement('span');
    dot.className = 'confetti-dot';
    const angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.4;
    const dist = 48 + Math.random() * 68;
    dot.style.left = ox + 'px';
    dot.style.top = oy + 'px';
    dot.style.background = palette[i % palette.length];
    dot.style.setProperty('--tx', Math.round(Math.cos(angle) * dist) + 'px');
    dot.style.setProperty('--ty', Math.round(Math.sin(angle) * dist - 22) + 'px');
    dot.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 520) + 'deg');
    host.append(dot);
    setTimeout(() => dot.remove(), 900);
  }
}

function toggleModalMomVideo(momId, btn) {
  const inside = $('#inside');
  if (!inside) return;
  const img = inside.querySelector('img');
  const existingVid = inside.querySelector('.modal-video');
  const stopModalVid = () => {
    const v = inside.querySelector('.modal-video');
    if (v) {
      v.pause();
      v.removeAttribute('src');
      try { v.load(); } catch {}
      v.remove();
    }
    if (img) img.hidden = false;
    if (btn) btn.replaceChildren(makeIcon('play'), document.createTextNode('Смотреть мультик'));
  };
  if (existingVid) {
    stopModalVid();
    return;
  }
  stopAllMomVideos(null);
  const vid = document.createElement('video');
  vid.className = 'modal-video';
  vid.poster = 'family/' + safeImgName(momId) + '.webp';
  vid.src = 'family/' + safeImgName(momId) + '.mp4?v=4';
  applyVideoProtection(vid);
  vid.preload = 'auto';
  vid.addEventListener('ended', stopModalVid);
  vid.addEventListener('timeupdate', () => {
    if (vid.duration && !vid.seeking && vid.currentTime >= vid.duration - 0.15) stopModalVid();
  });
  inside.prepend(vid);
  if (img) img.hidden = true;
  if (btn) btn.textContent = 'Показать фото';
  const p = vid.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      vid.muted = true;
      vid.play().catch(() => {});
    });
  }
}

function showMom(m, record = true) {
  if (!m) return;
  current = m;
  last = m.id;
  if (record) updateURL(m.id, true);

  const inside = $('#inside');
  inside.replaceChildren();

  const img = document.createElement('img');
  img.alt = m.name;
  img.src = 'family/' + safeImgName(m.id) + '.webp';

  const detail = document.createElement('div');
  detail.className = 'detail';

  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.append(makeIcon('clock'), document.createTextNode(`${m.name}   ·   ${m.mins}   ·   4–5 лет`));

  const h2 = document.createElement('h2');
  h2.id = 'name';
  h2.textContent = m.title || '';

  const pNeed = document.createElement('p');
  pNeed.textContent = 'Понадобится: ' + (m.need || 'ничего лишнего');

  const hFirst = document.createElement('h3');
  hFirst.textContent = 'Скажите ребёнку';
  const bq = document.createElement('blockquote');
  bq.textContent = m.line || '';

  const hBody = document.createElement('h3');
  hBody.textContent = 'Как играть';
  const pBody = document.createElement('p');
  pBody.textContent = m.how || '';

  const hBridge = document.createElement('h3');
  hBridge.textContent = 'Что дальше';
  const pBridge = document.createElement('p');
  pBridge.textContent = m.bridge || '';

  const row = document.createElement('div');
  row.className = 'row';

  const vidBtn = document.createElement('button');
  vidBtn.type = 'button';
  vidBtn.className = 'btn';
  vidBtn.dataset.video = m.id;
  vidBtn.append(makeIcon('play'), document.createTextNode('Смотреть мультик'));
  row.append(vidBtn);

  const nextMomId = { nika: 'marina', marina: 'yulia' }[m.id];
  if (nextMomId) {
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'outline';
    nextBtn.dataset.mom = nextMomId;
    nextBtn.textContent = m.next || 'Следующая серия';
    row.append(nextBtn);
  } else {
    const colorLink = document.createElement('a');
    colorLink.className = 'outline';
    colorLink.href = 'family/socks.pdf';
    colorLink.setAttribute('download', '');
    colorLink.textContent = 'Скачать раскраску · PDF';
    row.append(colorLink);
  }

  detail.append(meta, h2, pNeed, hFirst, bq, hBody, pBody, hBridge, pBridge, row);
  inside.append(img, detail);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  trackTestEvent('game_open', { game_id: m.id });
}

function show(g, record = true) {
  if (!g) return;
  current = g;
  last = g.id;
  if (record) updateURL(g.id, false);

  const inside = $('#inside');
  inside.replaceChildren();

  const img = document.createElement('img');
  img.alt = '';
  img.src = 'img/' + safeImgName(g.img) + '.webp';

  const detail = document.createElement('div');
  detail.className = 'detail';

  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.append(makeIcon('clock'), document.createTextNode(`${g.mins || ''}   ·   ${g.age || '4–5 лет'}`));

  const h2 = document.createElement('h2');
  h2.id = 'name';
  h2.textContent = g.title || '';

  const hFirst = document.createElement('h3');
  hFirst.textContent = 'Скажите ребёнку';
  const bq = document.createElement('blockquote');
  bq.textContent = g.first || '';

  const hBody = document.createElement('h3');
  hBody.textContent = 'Как играть';
  const pBody = document.createElement('p');
  pBody.textContent = g.body || '';

  const hMore = document.createElement('h3');
  hMore.textContent = 'Ещё один ход';
  const pMore = document.createElement('p');
  pMore.textContent = g.more || '';

  const row = document.createElement('div');
  row.className = 'row';

  const nextBtn = document.createElement('button');
  nextBtn.id = 'next';
  nextBtn.className = 'btn';
  nextBtn.append(makeIcon('dice'), document.createTextNode('Другая игра'));

  const shareBtn = document.createElement('button');
  shareBtn.id = 'shareBtn';
  shareBtn.className = 'round';
  shareBtn.setAttribute('aria-label', 'Поделиться');
  shareBtn.append(makeIcon('share'));

  row.append(nextBtn, makeHeartBtn(g.id, 'round'), shareBtn);

  const fbBox = document.createElement('div');
  fbBox.className = 'feedback';

  const fbActions = document.createElement('div');
  fbActions.className = 'feedback-row';

  const playedBtn = document.createElement('button');
  playedBtn.type = 'button';
  playedBtn.className = 'fb-btn fb-played';
  playedBtn.dataset.feedback = 'played';
  playedBtn.textContent = 'Сыграли';

  const notFitBtn = document.createElement('button');
  notFitBtn.type = 'button';
  notFitBtn.className = 'fb-btn fb-notfit';
  notFitBtn.dataset.feedback = 'not_fit';
  notFitBtn.textContent = 'Не подошло';

  fbActions.append(playedBtn, notFitBtn);

  const reasonsWrap = document.createElement('div');
  reasonsWrap.id = 'notfit-reasons';
  reasonsWrap.className = 'reasons';
  reasonsWrap.hidden = true;
  const rLabel = document.createElement('span');
  rLabel.className = 'reasons-label';
  rLabel.textContent = 'Причина (необязательно):';
  reasonsWrap.append(rLabel);
  for (const [code, label] of reasons) {
    const rb = document.createElement('button');
    rb.type = 'button';
    rb.className = 'reason-pill';
    rb.dataset.reason = code;
    rb.textContent = label;
    reasonsWrap.append(rb);
  }

  const fbStatus = document.createElement('div');
  fbStatus.id = 'feedbackText';
  fbStatus.className = 'feedback-status';
  fbStatus.setAttribute('role', 'status');

  fbBox.append(fbActions, reasonsWrap, fbStatus);

  const shareStatus = document.createElement('div');
  shareStatus.setAttribute('role', 'status');
  shareStatus.id = 'shareText';

  detail.append(meta, h2, hFirst, bq, hBody, pBody, hMore, pMore, row, fbBox, shareStatus);
  inside.append(img, detail);

  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;

  trackTestEvent('game_open', { game_id: g.id });
}

function choose() {
  const pool = GAMES.filter(x => x.id !== last);
  if (pool.length) show(pool[Math.floor(Math.random() * pool.length)]);
}

function notify(text) {
  const n = $('#notice');
  n.textContent = text;
  n.hidden = false;
  clearTimeout(notify.timeout);
  notify.timeout = setTimeout(() => { n.hidden = true; }, 2400);
}

document.addEventListener('click', async e => {
  const dlLink = e.target.closest('a[download]');
  if (dlLink) trackTestEvent('download', { asset: dlLink.getAttribute('href') || '' });

  const b = e.target.closest('button');
  if (!b) return;
  const { tag, star, game, mom, video, feedback, reason } = b.dataset;

  if (tag) {
    filter = tag;
    render();
    filt.querySelector('[data-tag="' + tag + '"]')?.focus({ preventScroll: true });
  }
  if (game) show(GAMES.find(g => g.id === game));
  if (mom && Array.isArray(window.FAMILY)) showMom(window.FAMILY.find(m => m.id === mom));
  if (video) {
    const momCard = b.closest('.mom-card');
    if (momCard) toggleInlineMomVideo(momCard, video);
    else toggleModalMomVideo(video, b);
  }

  if (star) {
    stars.has(star) ? stars.delete(star) : stars.add(star);
    let ok = true;
    try { localStorage.setItem('mouse.v1', JSON.stringify([...stars])); } catch { ok = false; }
    render();
    const msg = ok
      ? (stars.has(star) ? 'Добавлено в избранное' : 'Удалено из избранного')
      : 'Избранное сохранится до закрытия страницы';
    if (dialog.open) {
      b.replaceWith(makeHeartBtn(star, 'round'));
      const st = $('#shareText');
      if (st) st.textContent = msg;
      dialog.querySelector('[data-star]')?.focus({ preventScroll: true });
    } else {
      notify(msg);
      const heart = grid.querySelector('[data-star="' + star + '"]');
      if (heart) {
        heart.classList.add('pop');
        heart.focus({ preventScroll: true });
      }
    }
  }

  if (feedback && current) {
    const fbStatus = $('#feedbackText');
    const reasonsWrap = $('#notfit-reasons');
    dialog.querySelectorAll('.fb-btn').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (feedback === 'played') {
      if (reasonsWrap) reasonsWrap.hidden = true;
      if (fbStatus) fbStatus.textContent = 'Здорово! Отметили, что сыграли в эту игру.';
      burstConfetti(b);
      trackTestEvent('game_played', { game_id: current.id });
    } else if (feedback === 'not_fit') {
      if (reasonsWrap) reasonsWrap.hidden = false;
      if (fbStatus) fbStatus.textContent = 'Отметили «Не подошло». При желании выберите причину ниже или нажмите «Другая игра».';
      trackTestEvent('game_not_fit', { game_id: current.id });
    }
  }

  if (reason && current) {
    const fbStatus = $('#feedbackText');
    dialog.querySelectorAll('.reason-pill').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (fbStatus) fbStatus.textContent = 'Спасибо! Причина «' + b.textContent + '» учтена.';
    trackTestEvent('game_not_fit', { game_id: current.id, reason_code: reason });
  }

  if (b.id === 'saved') {
    filter = 'saved';
    render();
    $('#games').scrollIntoView();
  }
  if (b.id === 'random' || b.id === 'next') choose();
  if (b.id === 'heroCube') {
    b.classList.remove('rolling');
    void b.offsetWidth;
    b.classList.add('rolling');
    setTimeout(() => choose(), 380);
  }
  if (b.classList.contains('close')) {
    const dlg = b.closest('dialog');
    if (dlg) dlg.close();
  }

  if (b.id === 'shareBtn' && current) {
    const u = new URL(location.href);
    u.search = '';
    u.searchParams.set('game', current.id);
    const el = $('#shareText');
    try {
      if (navigator.share) {
        await navigator.share({ title: current.title, url: u.href });
      } else {
        await navigator.clipboard.writeText(u.href);
        el.textContent = 'Ссылка скопирована';
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        const input = document.createElement('input');
        input.value = u.href;
        input.readOnly = true;
        input.setAttribute('aria-label', 'Ссылка на игру');
        el.replaceChildren(input);
        input.select();
      }
    }
  }
});

dialog.addEventListener('click', e => {
  if (e.target === dialog && e.clientX !== 0) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  }
});
dialog.onclose = () => {
  const mv = dialog.querySelector('.modal-video');
  if (mv) {
    mv.pause();
    try { mv.currentTime = 0; } catch {}
  }
  current = null;
  updateURL(null);
};

// Hero 3D diorama mouse parallax (uses real illustrated mouse.webp)
const heroStage = $('#heroStage'), hero3d = $('#hero3d');
if (heroStage && hero3d && !reducedMotion) {
  heroStage.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = heroStage.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    hero3d.classList.add('interacting');
    hero3d.style.transform = `rotateY(${(nx * 16).toFixed(2)}deg) rotateX(${(-ny * 12).toFixed(2)}deg)`;
  });
  heroStage.addEventListener('pointerleave', () => {
    hero3d.classList.remove('interacting');
    hero3d.style.transform = '';
  });
}

// Scroll progress bar
const progressBar = $('#scrollProgress');
if (progressBar) {
  window.addEventListener('scroll', () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
    progressBar.style.width = pct.toFixed(1) + '%';
  }, { passive: true });
}

render();
renderMoms();

const initialGame = GAMES.find(g => g.id === params.get('game'));
const initialMom = Array.isArray(window.FAMILY) ? window.FAMILY.find(m => m.id === params.get('mom')) : null;
trackTestEvent('landing_visit', { game_id: initialGame ? initialGame.id : (initialMom ? initialMom.id : '') });
if (initialGame) show(initialGame, false);
else if (initialMom) showMom(initialMom, false);

/* ==================== INTERACTIVE #STAND (WebGL 3D + Classic Views) ==================== */
const orbit = $('#orbit'), still = $('#stand-img'), canvas3d = $('#stand-3d');
const hud3d = $('#hud3d'), controls3d = $('#standControls'), cardPills = $('#standCardPills');

let viewer3d = null;
if (canvas3d && window.Stand3DViewer) {
  viewer3d = new window.Stand3DViewer(canvas3d);
}

if (cardPills && Array.isArray(GAMES)) {
  GAMES.forEach((g, idx) => {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'card-pill';
    pill.dataset.standGame = g.id;
    pill.setAttribute('aria-pressed', String(idx === 0));
    pill.textContent = g.title;
    pill.addEventListener('click', () => {
      cardPills.querySelectorAll('.card-pill').forEach(p => p.setAttribute('aria-pressed', String(p === pill)));
      if (viewer3d && !viewer3d.failed) {
        setStandView('live3d');
        viewer3d.setShowCard(true);
        viewer3d.setGame(g.id, true);
      }
    });
    cardPills.append(pill);
  });
}

document.querySelectorAll('#standSwatches .swatch').forEach(sw => {
  sw.addEventListener('click', () => {
    document.querySelectorAll('#standSwatches .swatch').forEach(s => s.setAttribute('aria-pressed', String(s === sw)));
    if (viewer3d && !viewer3d.failed) {
      setStandView('live3d');
      viewer3d.setColor(sw.dataset.color);
    }
  });
});

const spinBtn = $('#btn3dSpin');
if (spinBtn) {
  spinBtn.addEventListener('click', () => {
    if (!viewer3d) return;
    const active = viewer3d.toggleAutoRotate();
    spinBtn.setAttribute('aria-pressed', String(active));
  });
}
$('#btn3dZoomIn')?.addEventListener('click', () => viewer3d && viewer3d.zoom(-35));
$('#btn3dZoomOut')?.addEventListener('click', () => viewer3d && viewer3d.zoom(35));

function setStandView(view) {
  const buttons = document.querySelectorAll('[data-view]');
  buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));

  const is3d = view === 'live3d' && viewer3d && !viewer3d.failed;
  if (view === 'live3d' && (!viewer3d || viewer3d.failed)) {
    view = 'set';
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === 'set')));
  }

  if (canvas3d) canvas3d.hidden = !is3d;
  if (hud3d) hud3d.hidden = !is3d;
  if (controls3d) controls3d.hidden = !is3d;
  if (viewer3d) viewer3d.visible = is3d;

  orbit.hidden = view !== 'turn';
  still.hidden = is3d || view === 'turn';

  if (view === 'turn') {
    orbit.play().catch(() => {});
    return;
  }
  orbit.pause();
  if (view === 'set' || view === 'plain') {
    still.src = 'stand/' + view + '.webp';
    still.alt =
      view === 'plain'
        ? 'Модель подставки без карточки, вид сверху'
        : 'Модель подставки с мышонком и карточкой игры';
  }
}

document.querySelectorAll('[data-view]').forEach(button => {
  button.addEventListener('click', () => setStandView(button.dataset.view));
});

document.addEventListener('stand3d:fallback', () => setStandView('set'));
if (!viewer3d || viewer3d.failed) {
  setStandView('set');
} else {
  setStandView('live3d');
}
