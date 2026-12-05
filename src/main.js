import 'video.js/dist/video-js.css';
import '@srgssr/pillarbox-web/dist/pillarbox.min.css';
import './style.css';
import pillarbox from '@srgssr/pillarbox-web';
import * as api from './api.js';
import * as progress from './progress.js';

// ---------- remote keys ----------
const KEY = {
  LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27, BACKSPACE: 8,
  PLAYPAUSE: 10252, PLAY: 415, PAUSE: 19, STOP: 413, FF: 417, RW: 412,
  IME_DONE: 65376, IME_CANCEL: 65385
};
try {
  ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind']
    .forEach(k => tizen.tvinputdevice.registerKey(k));
} catch (_) { /* not on a TV */ }

const $ = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

function fmtDuration(ms) {
  if (!ms) return '';
  const m = Math.round(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}
function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('it-CH', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtClock(s) {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

// ---------- screens and focus ----------
// A screen is a vertical list of rows; each row is a horizontal list of focusable elements.
const appEl = document.getElementById('app');
const stack = [];

class Screen {
  constructor({ grid = false } = {}) {
    this.el = $('div', 'screen');
    this.content = $('div', 'screen-content');
    this.el.appendChild(this.content);
    this.rows = [];
    this.r = 0;
    this.grid = grid;
  }
  addRow(title, { kind = 'tiles' } = {}) {
    const row = { el: $('section', `row row-${kind}`), items: [], c: 0 };
    if (title) row.el.appendChild($('h2', 'row-title', title));
    row.track = $('div', 'row-track');
    row.el.appendChild(row.track);
    this.content.appendChild(row.el);
    this.rows.push(row);
    return row;
  }
  addItem(row, el, onSelect) {
    el.classList.add('focusable');
    el._onSelect = onSelect;
    row.items.push(el);
    row.track.appendChild(el);
  }
  removeRow(row) {
    const i = this.rows.indexOf(row);
    if (i < 0) return;
    const focused = this.current();
    this.rows.splice(i, 1);
    row.el.remove();
    if (i < this.r || this.r >= this.rows.length) this.r = Math.max(0, Math.min(this.r - (i < this.r ? 1 : 0), this.rows.length - 1));
    if (focused && focused.isConnected) this.focus(this.r, this.rows[this.r].c);
    else this.focus(this.r, 0);
  }
  current() {
    const row = this.rows[this.r];
    return row && row.items[row.c];
  }
  focus(r, c) {
    const prev = this.current();
    if (prev) prev.classList.remove('focused');
    if (!this.rows.length) return;
    this.r = Math.max(0, Math.min(r, this.rows.length - 1));
    const row = this.rows[this.r];
    if (!row.items.length) return;
    row.c = Math.max(0, Math.min(c, row.items.length - 1));
    const el = row.items[row.c];
    el.classList.add('focused');
    this.scrollTo(row, el);
  }
  scrollTo(row, el) {
    // horizontal: keep the focused tile visible, with a little lead-in
    if (!this.grid) {
      const viewW = row.el.clientWidth;
      const left = el.offsetLeft, right = left + el.offsetWidth;
      let x = row.x || 0;
      if (right + x > viewW - 80) x = viewW - 80 - right;
      if (left + x < 0) x = -left;
      row.x = Math.min(0, x);
      row.track.style.transform = `translateX(${row.x}px)`;
    }
    // vertical: put the focused row near the top third
    const top = row.el.offsetTop;
    const y = Math.max(0, top - 120);
    this.content.style.transform = `translateY(${-y}px)`;
  }
  move(dr, dc) {
    if (dr) {
      const target = this.r + dr;
      if (target < 0 || target >= this.rows.length) return;
      let c = this.rows[target].c;
      if (this.grid) c = Math.min(this.rows[this.r].c, this.rows[target].items.length - 1);
      this.focus(target, c);
    } else {
      this.focus(this.r, this.rows[this.r].c + dc);
    }
  }
  select() {
    const el = this.current();
    if (el && el._onSelect) el._onSelect(el);
  }
  onShow() {}
}

function push(screen) {
  if (stack.length) stack[stack.length - 1].el.classList.add('hidden');
  stack.push(screen);
  appEl.appendChild(screen.el);
  screen.focus(screen.r, 0);
  screen.onShow();
}
function pop() {
  if (stack.length <= 1) return exitApp();
  const s = stack.pop();
  s.el.remove();
  const top = stack[stack.length - 1];
  top.el.classList.remove('hidden');
  top.onShow();
  top.focus(top.r, top.rows[top.r] ? top.rows[top.r].c : 0);
}
function exitApp() {
  try { tizen.application.getCurrentApplication().exit(); } catch (_) { /* browser */ }
}

// ---------- tiles ----------
function mediaTile(m, { live = false } = {}) {
  const el = $('div', 'tile');
  const pic = $('div', 'tile-image');
  const img = new Image();
  img.loading = 'lazy';
  img.src = api.image(m.imageUrl);
  pic.appendChild(img);
  if (live) pic.appendChild($('span', 'badge-live', 'IN DIRETTA'));
  else if (m.duration) pic.appendChild($('span', 'badge-duration', fmtDuration(m.duration)));
  const p = progress.get(m.urn);
  if (p && !live) {
    const bar = $('div', 'tile-progress');
    const fill = $('div', 'tile-progress-fill');
    fill.style.width = `${100 * progress.fraction(p)}%`;
    bar.appendChild(fill);
    pic.appendChild(bar);
  }
  el.appendChild(pic);
  const show = m.show && m.show.title;
  el.appendChild($('div', 'tile-title', live ? m.title : (show && show !== m.title ? show : m.title)));
  el.appendChild($('div', 'tile-sub', live ? 'Canale TV' : (show && show !== m.title ? m.title : fmtDate(m.date))));
  return el;
}

function showTile(s) {
  const el = $('div', 'tile tile-show');
  const pic = $('div', 'tile-image');
  const img = new Image();
  img.loading = 'lazy';
  img.src = api.image(s.imageUrl);
  pic.appendChild(img);
  el.appendChild(pic);
  el.appendChild($('div', 'tile-title', s.title));
  return el;
}

function fillMediaRow(screen, row, list, opts = {}) {
  list.forEach(m => screen.addItem(row, mediaTile(m, opts), () => openPlayer(m, opts)));
}

// rows that load asynchronously; empty or failed rows are removed
function asyncRow(screen, title, loader, fill) {
  const row = screen.addRow(title);
  row.el.classList.add('loading');
  loader().then(list => {
    row.el.classList.remove('loading');
    if (!list || !list.length) return screen.removeRow(row);
    fill(row, list);
    if (screen.rows[screen.r] === row) screen.focus(screen.r, row.c);
  }).catch(err => {
    console.warn(title, err);
    screen.removeRow(row);
  });
  return row;
}

// ---------- home ----------
function homeScreen() {
  const s = new Screen();
  const header = $('header', 'brand');
  header.appendChild($('span', 'brand-logo', 'RSI'));
  header.appendChild($('span', 'brand-name', 'Play'));
  s.content.appendChild(header);

  const actions = s.addRow(null, { kind: 'actions' });
  s.addItem(actions, $('div', 'pill', '🔍  Cerca'), () => push(searchScreen()));
  s.addItem(actions, $('div', 'pill', 'Programmi A–Z'), () => push(showsScreen()));

  let continueRow = null;
  const renderContinue = () => {
    const list = progress.list();
    if (continueRow) { s.removeRow(continueRow); continueRow = null; }
    if (!list.length) return;
    continueRow = s.addRow('Continua a guardare');
    // keep it right under the action buttons
    s.content.insertBefore(continueRow.el, actions.el.nextSibling);
    s.rows.splice(s.rows.indexOf(continueRow), 1);
    s.rows.splice(s.rows.indexOf(actions) + 1, 0, continueRow);
    fillMediaRow(s, continueRow, list);
  };
  renderContinue();
  s.onShow = () => {
    const keepR = s.r;
    renderContinue();
    s.focus(Math.min(keepR, s.rows.length - 1), s.rows[Math.min(keepR, s.rows.length - 1)].c);
  };

  asyncRow(s, 'In diretta', api.livestreams, (row, list) => fillMediaRow(s, row, list, { live: true }));
  asyncRow(s, 'Più visti', () => api.trending(), (row, list) => fillMediaRow(s, row, list));
  asyncRow(s, 'Ultimi episodi', () => api.latestEpisodes(), (row, list) => fillMediaRow(s, row, list));
  api.TOPICS.forEach(t => asyncRow(s, t.title, () => api.latestByTopic(t.urn), (row, list) => fillMediaRow(s, row, list)));
  asyncRow(s, 'Programmi più seguiti', () => api.popularShows(), (row, list) =>
    list.forEach(sh => s.addItem(row, showTile(sh), () => push(showScreen(sh)))));
  return s;
}

// ---------- grids ----------
const COLS = 5;
function gridRows(screen, list, makeTile, onSelect, firstTitle) {
  for (let i = 0; i < list.length; i += COLS) {
    const row = screen.addRow(i === 0 ? firstTitle : null, { kind: 'grid' });
    list.slice(i, i + COLS).forEach(x => screen.addItem(row, makeTile(x), () => onSelect(x)));
  }
}

function showScreen(show) {
  const s = new Screen({ grid: true });
  const head = $('header', 'page-head');
  head.appendChild($('h1', 'page-title', show.title));
  if (show.lead || show.description) head.appendChild($('p', 'page-lead', show.lead || show.description));
  s.content.appendChild(head);
  const status = $('p', 'status', 'Caricamento…');
  s.content.appendChild(status);
  api.showEpisodes(show.urn).then(({ media }) => {
    status.remove();
    if (!media.length) { s.content.appendChild($('p', 'status', 'Nessun episodio disponibile.')); return; }
    gridRows(s, media, m => mediaTile(m), m => openPlayer(m), 'Episodi');
    s.focus(0, 0);
  }).catch(() => { status.textContent = 'Impossibile caricare gli episodi.'; });
  return s;
}

function showsScreen() {
  const s = new Screen({ grid: true });
  s.content.appendChild($('h1', 'page-title', 'Programmi A–Z'));
  const status = $('p', 'status', 'Caricamento…');
  s.content.appendChild(status);
  api.allShows().then(list => {
    status.remove();
    gridRows(s, list, showTile, sh => push(showScreen(sh)));
    s.focus(0, 0);
  }).catch(() => { status.textContent = 'Impossibile caricare i programmi.'; });
  return s;
}

// ---------- search ----------
// A real <input>, so Samsung's on-screen keyboard (with its voice typing) opens on OK.
function searchScreen() {
  const s = new Screen({ grid: true });
  s.content.appendChild($('h1', 'page-title', 'Cerca'));
  const row = s.addRow(null, { kind: 'actions' });
  const box = $('input', 'search-input');
  box.type = 'search';
  box.placeholder = 'Titolo, programma, argomento…';
  const wrap = $('div', 'search-wrap');
  wrap.appendChild(box);
  s.addItem(row, wrap, () => box.focus());
  const results = $('div', 'search-results');
  s.content.appendChild(results);

  let lastQ = '';
  const run = async () => {
    const q = box.value.trim();
    box.blur();
    if (!q || q === lastQ) return;
    lastQ = q;
    s.rows.slice(1).forEach(r => r.el.remove());
    s.rows.length = 1;
    const status = $('p', 'status', 'Ricerca…');
    s.content.appendChild(status);
    try {
      const { media, shows } = await api.search(q);
      status.remove();
      if (!media.length && !shows.length) { s.content.appendChild($('p', 'status', `Nessun risultato per “${q}”.`)); return; }
      if (shows.length) {
        const sr = s.addRow('Programmi');
        shows.forEach(sh => s.addItem(sr, showTile(sh), () => push(showScreen(sh))));
      }
      gridRows(s, media, m => mediaTile(m), m => openPlayer(m), 'Video');
      s.focus(1, 0);
    } catch (e) {
      status.textContent = 'Ricerca non riuscita.';
    }
  };
  box.addEventListener('keydown', e => {
    if (e.keyCode === KEY.ENTER || e.keyCode === KEY.IME_DONE) { e.preventDefault(); e.stopPropagation(); run(); }
    else if (e.keyCode === KEY.IME_CANCEL || e.keyCode === KEY.BACK || e.keyCode === KEY.ESC) { e.preventDefault(); e.stopPropagation(); box.blur(); }
  });
  box.addEventListener('change', run);
  s.onShow = () => setTimeout(() => { if (!lastQ) box.focus(); }, 300);
  return s;
}

// ---------- player ----------
const playerWrap = document.getElementById('player-wrap');
const overlay = document.getElementById('player-overlay');
const ovTitle = document.getElementById('ov-title');
const ovSub = document.getElementById('ov-sub');
const ovFill = document.getElementById('ov-fill');
const ovTime = document.getElementById('ov-time');
const ovDur = document.getElementById('ov-dur');
const ovState = document.getElementById('ov-state');
const ovError = document.getElementById('ov-error');

// The API picks the stream from the DRM the device reports. On Samsung TVs PlayReady is the
// native DRM and gets the HD stream, so report only PlayReady when the TV has it.
function mediaCompositionUrl(urn, query = {}) {
  const url = new URL(`https://il.srgssr.ch/integrationlayer/2.0/mediaComposition/byUrn/${urn}`);
  const caps = (query.drmPlayerCapabilities || '').split(',').filter(Boolean);
  const playready = caps.filter(c => c.startsWith('com.microsoft.playready'));
  const chosen = playready.length ? playready : caps;
  if (chosen.length) url.searchParams.set('drmPlayerCapabilities', chosen.join(','));
  url.searchParams.set('onlyChapters', 'true');
  url.searchParams.set('vector', 'portalplay');
  return url;
}

const player = pillarbox('rsi-player', {
  controls: false, autoplay: true, preload: 'auto',
  srgOptions: { dataProviderUrlHandler: mediaCompositionUrl },
  // Start from a high bandwidth guess and don't cap quality by the player's size.
  html5: { vhs: { bandwidth: 25e6, limitRenditionByPlayerDimensions: false, useDevicePixelRatio: true } }
});
let playing = null;      // the media item being played
let resumeAt = 0;
let hideTimer = 0;
let lastSave = 0;

function showOverlay(ms = 4000) {
  overlay.classList.add('visible');
  playerWrap.classList.add('overlay-on');
  clearTimeout(hideTimer);
  if (!player.paused()) hideTimer = setTimeout(hideOverlay, ms);
}
function hideOverlay() {
  overlay.classList.remove('visible');
  playerWrap.classList.remove('overlay-on');
}

function updateOverlay() {
  const live = playing && playing.live;
  const t = player.currentTime() || 0, d = player.duration() || 0;
  ovState.textContent = player.paused() ? '❚❚  In pausa' : (live ? '● IN DIRETTA' : '');
  ovState.classList.toggle('live', !!live && !player.paused());
  ovTime.textContent = live ? '' : fmtClock(t);
  ovDur.textContent = live || !isFinite(d) ? '' : fmtClock(d);
  ovFill.style.width = live || !d || !isFinite(d) ? (live ? '100%' : '0') : `${100 * t / d}%`;
}

function saveProgress(force) {
  if (!playing || playing.live) return;
  const now = Date.now();
  if (!force && now - lastSave < 5000) return;
  lastSave = now;
  progress.save(playing, player.currentTime(), player.duration());
}

player.on('timeupdate', () => { updateOverlay(); saveProgress(false); });

// Quality: play only the highest resolution the stream offers. If playback keeps stalling
// (slow network), hand the choice back to automatic quality.
const levels = player.qualityLevels();
let autoQuality = false;
let stalls = [];
function pinTopQuality() {
  if (autoQuality || !levels.length) return;
  const top = Math.max(...Array.from(levels).map(l => l.height || 0));
  Array.from(levels).forEach(l => { l.enabled = (l.height || 0) === top; });
}
levels.on('addlevel', () => setTimeout(pinTopQuality, 0));
player.on(['loadedmetadata', 'playing'], pinTopQuality);
player.on('loadstart', () => { autoQuality = false; stalls = []; });
player.on('waiting', () => {
  if (autoQuality || player.seeking() || player.currentTime() < 3) return;
  const now = Date.now();
  stalls = stalls.filter(t => now - t < 60000).concat(now);
  if (stalls.length >= 3) {
    autoQuality = true;
    Array.from(levels).forEach(l => { l.enabled = true; });
    flash('Qualità automatica (rete lenta)');
  }
});
const ovQuality = document.getElementById('ov-quality');
function updateQualityLabel() {
  const h = player.videoHeight();
  ovQuality.textContent = h ? `${h}p` : '';
}
player.on(['resize', 'loadedmetadata', 'playing'], updateQualityLabel);
player.on(['play', 'pause'], () => { updateOverlay(); showOverlay(); });
player.on('loadedmetadata', () => {
  if (resumeAt > 0) { player.currentTime(resumeAt); resumeAt = 0; }
  applySubtitles();
  updateOverlay();
});

// Subtitles: off unless the user turned them on with Up (remembered).
let subsOn = localStorage.getItem('rsi-tv:subs') === '1';
const subtitleTracks = () => Array.from(player.textTracks()).filter(t => t.kind === 'subtitles' || t.kind === 'captions');
function applySubtitles() {
  const tracks = subtitleTracks();
  const pick = subsOn && (tracks.find(t => t.language === 'it') || tracks[0]);
  tracks.forEach(t => { t.mode = t === pick ? 'showing' : 'disabled'; });
}
player.textTracks().addEventListener('addtrack', () => setTimeout(applySubtitles, 0));
function toggleSubtitles() {
  if (!subtitleTracks().length) { flash('Sottotitoli non disponibili'); return; }
  subsOn = !subsOn;
  localStorage.setItem('rsi-tv:subs', subsOn ? '1' : '0');
  applySubtitles();
  flash(subsOn ? 'Sottotitoli: attivi' : 'Sottotitoli: disattivati');
}
const ovFlash = document.getElementById('ov-flash');
let flashTimer = 0;
function flash(text) {
  ovFlash.textContent = text;
  ovFlash.classList.add('visible');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => ovFlash.classList.remove('visible'), 2000);
}
player.on('ended', () => { saveProgress(true); closePlayer(); });
player.on('error', () => {
  const e = player.error();
  ovError.textContent = (e && e.message) || 'Impossibile riprodurre questo video.';
  ovError.classList.add('visible');
  overlay.classList.add('visible');
});

function openPlayer(m, { live = false } = {}) {
  playing = { urn: m.urn, title: m.title, show: m.show && m.show.title, imageUrl: m.imageUrl, duration: m.duration, date: m.date, live: live || m.type === 'LIVESTREAM' };
  const saved = progress.get(m.urn);
  resumeAt = !playing.live && saved ? saved.pos : 0;
  ovTitle.textContent = playing.show && playing.show !== playing.title ? playing.show : playing.title;
  ovSub.textContent = playing.show && playing.show !== playing.title ? playing.title : (playing.live ? 'Canale TV' : fmtDate(playing.date));
  ovError.classList.remove('visible');
  playerWrap.classList.add('open');
  player.src({ src: m.urn, type: 'srgssr/urn' });
  player.play();
  showOverlay();
}

function closePlayer() {
  saveProgress(true);
  player.pause();
  player.reset();
  playing = null;
  playerWrap.classList.remove('open');
  hideOverlay();
  const top = stack[stack.length - 1];
  if (top) top.onShow();
}

function seek(by) {
  if (!playing || playing.live) return;
  const d = player.duration() || 0;
  player.currentTime(Math.max(0, Math.min(d - 1, (player.currentTime() || 0) + by)));
  updateOverlay();
  showOverlay();
}

function playerKey(code) {
  switch (code) {
    case KEY.ENTER: case KEY.PLAYPAUSE:
      player.paused() ? player.play() : player.pause(); break;
    case KEY.PLAY: player.play(); break;
    case KEY.PAUSE: player.pause(); break;
    case KEY.LEFT: case KEY.RW: seek(-10); break;
    case KEY.RIGHT: case KEY.FF: seek(30); break;
    case KEY.UP: toggleSubtitles(); break;
    case KEY.DOWN: showOverlay(); break;
    case KEY.BACK: case KEY.ESC: case KEY.STOP: case KEY.BACKSPACE: closePlayer(); break;
    default: return false;
  }
  return true;
}

// ---------- key dispatch ----------
document.addEventListener('keydown', e => {
  if (playerWrap.classList.contains('open')) {
    if (playerKey(e.keyCode)) e.preventDefault();
    return;
  }
  // typing in the search field: leave keys to the field
  if (document.activeElement && document.activeElement.tagName === 'INPUT') {
    if (e.keyCode === KEY.DOWN) { document.activeElement.blur(); }
    else return;
  }
  const s = stack[stack.length - 1];
  if (!s) return;
  switch (e.keyCode) {
    case KEY.LEFT: s.move(0, -1); break;
    case KEY.RIGHT: s.move(0, 1); break;
    case KEY.UP: s.move(-1, 0); break;
    case KEY.DOWN: s.move(1, 0); break;
    case KEY.ENTER: s.select(); break;
    case KEY.BACK: case KEY.ESC: case KEY.BACKSPACE: pop(); break;
    default: return;
  }
  e.preventDefault();
});

// save the position if the TV closes the app or sends it to the background
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) { saveProgress(true); player.pause(); }
});

push(homeScreen());
