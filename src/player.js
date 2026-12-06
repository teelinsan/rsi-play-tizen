// Full-screen player. A new Pillarbox player (and <video> element) is made for every video and
// destroyed on close: reusing one left the previous channel's DRM session attached on Tizen,
// so the next live channel failed to start.
import pillarbox from '@srgssr/pillarbox-web';
import * as api from './api.js';
import * as progress from './progress.js';
import { $, fmtClock, fmtTime, fmtDate, topScreen } from './ui.js';

export const KEY = {
  LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27, BACKSPACE: 8,
  PLAYPAUSE: 10252, PLAY: 415, PAUSE: 19, STOP: 413, FF: 417, RW: 412,
  CH_UP: 427, CH_DOWN: 428, INFO: 457, IME_DONE: 65376, IME_CANCEL: 65385
};

const wrap = document.getElementById('player-wrap');
const slot = document.getElementById('video-slot');
const overlay = document.getElementById('player-overlay');
const el = id => document.getElementById(id);
const ov = {
  state: el('ov-state'), error: el('ov-error'), channel: el('ov-channel'), title: el('ov-title'),
  sub: el('ov-sub'), desc: el('ov-desc'), fill: el('ov-fill'), time: el('ov-time'), dur: el('ov-dur'),
  quality: el('ov-quality'), next: el('ov-next'), hints: el('ov-hints'), flash: el('ov-flash'),
  guide: el('ov-guide'), guideTrack: el('ov-guide-track')
};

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

const PLAYER_OPTIONS = {
  controls: false, autoplay: true, preload: 'auto',
  srgOptions: { dataProviderUrlHandler: mediaCompositionUrl },
  // Start from a high bandwidth guess and don't cap quality by the player's size.
  html5: { vhs: { bandwidth: 25e6, limitRenditionByPlayerDimensions: false, useDevicePixelRatio: true } }
};

let player = null;
let playing = null;       // { urn, title, show, imageUrl, duration, date, lead, live, channelId }
let resumeAt = 0;
let lastSave = 0;
let hideTimer = 0;
let liveTimer = 0;
let liveNow = null;       // programme on air
let guide = null;         // { list, i } while the programme strip is open
let subsOn = localStorage.getItem('rsi-tv:subs') === '1';

export const isOpen = () => wrap.classList.contains('open');

// ---------- player lifecycle ----------
function createPlayer() {
  destroyPlayer();
  const video = document.createElement('video');
  video.className = 'video-js';
  slot.appendChild(video);
  player = pillarbox(video, PLAYER_OPTIONS);
  wire(player);
  return player;
}

function destroyPlayer() {
  if (player) {
    const p = player;
    player = null;
    try { p.pause(); } catch (_) { /* already gone */ }
    try { p.dispose(); } catch (_) { /* already gone */ }
  }
  slot.textContent = '';
}

function wire(p) {
  // quality: only the highest resolution; back to automatic if playback keeps stalling
  const levels = p.qualityLevels();
  let autoQuality = false;
  let stalls = [];
  const pinTop = () => {
    if (autoQuality || !levels.length) return;
    const top = Math.max(...Array.from(levels).map(l => l.height || 0));
    Array.from(levels).forEach(l => { l.enabled = (l.height || 0) === top; });
  };
  levels.on('addlevel', () => setTimeout(pinTop, 0));
  p.on(['loadedmetadata', 'playing'], pinTop);
  p.on('waiting', () => {
    if (autoQuality || p.seeking() || p.currentTime() < 3) return;
    const now = Date.now();
    stalls = stalls.filter(t => now - t < 60000).concat(now);
    if (stalls.length >= 3) {
      autoQuality = true;
      Array.from(levels).forEach(l => { l.enabled = true; });
      flash('Qualità automatica (rete lenta)');
    }
  });

  p.on(['resize', 'loadedmetadata', 'playing'], () => {
    const h = p.videoHeight();
    ov.quality.textContent = h ? `${h}p` : '';
  });
  p.on('loadedmetadata', () => {
    if (resumeAt > 0) { p.currentTime(resumeAt); resumeAt = 0; }
    applySubtitles();
    updateBar();
  });
  p.textTracks().addEventListener('addtrack', () => setTimeout(applySubtitles, 0));
  p.on('timeupdate', () => { updateBar(); saveProgress(false); });
  p.on(['play', 'pause'], () => { updateBar(); showOverlay(); });
  p.on('ended', () => { saveProgress(true); closePlayer(); });
  p.on('error', () => {
    const e = p.error();
    ov.error.textContent = (e && e.message) || 'Impossibile riprodurre questo video.';
    ov.error.classList.add('visible');
    showOverlay(0);
  });
}

// ---------- open / close ----------
export function openPlayer(m) {
  const live = m.type === 'LIVESTREAM' || /livestream_/.test(m.urn);
  playing = {
    urn: m.urn, title: m.title, show: m.show && m.show.title, imageUrl: m.imageUrl,
    duration: m.duration, date: m.date, lead: m.lead, live,
    channelId: live ? api.channelIdOf(m.urn) : null, channelTitle: live ? m.title : null
  };
  const saved = !live && progress.get(m.urn);
  resumeAt = m.startAt != null ? m.startAt : (saved ? saved.pos : 0);
  closeGuide();
  ov.error.classList.remove('visible');
  ov.quality.textContent = '';
  wrap.classList.add('open');
  wrap.classList.toggle('live', live);
  renderInfo();
  createPlayer();
  player.src({ src: m.urn, type: 'srgssr/urn' });
  player.play();
  showOverlay(live ? 7000 : 4000);
  clearInterval(liveTimer);
  if (live) {
    refreshLive();
    liveTimer = setInterval(refreshLive, 30000);
  }
}

export function closePlayer() {
  saveProgress(true);
  clearInterval(liveTimer);
  closeGuide();
  destroyPlayer();
  playing = null;
  liveNow = null;
  wrap.classList.remove('open', 'live');
  hideOverlay();
  const top = topScreen();
  if (top) top.onShow();
}

// visibilitychange: keep the position if the TV sends the app to the background
export function suspend() {
  if (player && playing) { saveProgress(true); player.pause(); }
}

// ---------- overlay ----------
function showOverlay(ms = 4000) {
  overlay.classList.add('visible');
  wrap.classList.add('overlay-on');
  clearTimeout(hideTimer);
  if (ms && player && !player.paused() && !guide) hideTimer = setTimeout(hideOverlay, ms);
}
function hideOverlay() {
  if (guide) return;
  overlay.classList.remove('visible');
  wrap.classList.remove('overlay-on');
}

function renderInfo() {
  if (!playing) return;
  if (playing.live) {
    ov.channel.textContent = playing.channelTitle || '';
    const p = guide ? guide.list[guide.i] : liveNow;
    if (!p) {
      ov.title.textContent = playing.title;
      ov.sub.textContent = 'In diretta';
      ov.desc.textContent = '';
      ov.next.textContent = '';
    } else {
      const now = Date.now();
      const when = p.end <= now ? 'Già andato in onda' : p.start > now ? 'Più tardi' : 'In onda ora';
      ov.title.textContent = p.title;
      ov.sub.textContent = [`${fmtTime(p.start)} – ${fmtTime(p.end)}`, guide ? when : '', p.lead].filter(Boolean).join('  ·  ');
      ov.desc.textContent = p.description || (p.show && p.show.lead) || '';
      const next = !guide && liveNext();
      ov.next.textContent = next ? `Dopo · ${fmtTime(next.start)}  ${next.title}` : '';
      if (guide && p.end <= now) ov.next.textContent = p.mediaUrn ? 'OK per rivederlo' : 'Replica non disponibile';
      else if (guide && p.start > now) ov.next.textContent = '';
    }
    ov.hints.textContent = guide
      ? '◀ ▶ Scorri   OK Guarda   Indietro Chiudi'
      : '▼ Guida TV   ◀ ▶ Cambia canale   ▲ Sottotitoli';
  } else {
    ov.channel.textContent = '';
    const two = playing.show && playing.show !== playing.title;
    ov.title.textContent = two ? playing.show : playing.title;
    ov.sub.textContent = two ? playing.title : fmtDate(playing.date);
    ov.desc.textContent = playing.lead || '';
    ov.next.textContent = '';
    ov.hints.textContent = '◀ ▶ −10 s / +30 s   ▲ Sottotitoli';
  }
  updateBar();
}

function updateBar() {
  if (!playing) return;
  if (playing.live) {
    const p = guide ? guide.list[guide.i] : liveNow;
    const paused = player && player.paused();
    ov.state.textContent = paused ? '❚❚  In pausa' : '● IN DIRETTA';
    ov.state.classList.toggle('live', !paused);
    if (p) {
      ov.time.textContent = fmtTime(p.start);
      ov.dur.textContent = fmtTime(p.end);
      const f = (Date.now() - p.start) / (p.end - p.start);
      ov.fill.style.width = `${Math.max(0, Math.min(1, f)) * 100}%`;
    } else {
      ov.time.textContent = ov.dur.textContent = '';
      ov.fill.style.width = '100%';
    }
    return;
  }
  if (!player) return;
  const t = player.currentTime() || 0, d = player.duration() || 0;
  ov.state.textContent = player.paused() ? '❚❚  In pausa' : '';
  ov.state.classList.remove('live');
  ov.time.textContent = fmtClock(t);
  ov.dur.textContent = isFinite(d) && d ? fmtClock(d) : '';
  ov.fill.style.width = d && isFinite(d) ? `${100 * t / d}%` : '0';
}

let flashTimer = 0;
function flash(text) {
  ov.flash.textContent = text;
  ov.flash.classList.add('visible');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => ov.flash.classList.remove('visible'), 2200);
}

// ---------- live: what's on, and the day's programme strip ----------
let todayList = [];
async function refreshLive() {
  if (!playing || !playing.live) return;
  const id = playing.channelId;
  try {
    const g = await api.programGuide(api.dayString(new Date()));
    if (!playing || playing.channelId !== id) return;
    todayList = (g[id] && g[id].programmes) || [];
    if (g[id] && g[id].channel) playing.channelTitle = g[id].channel.title;
  } catch (_) { todayList = []; }
  const now = Date.now();
  const cur = todayList.find(p => p.start <= now && now < p.end) || null;
  const changed = (cur && cur.startTime) !== (liveNow && liveNow.startTime);
  liveNow = cur;
  renderInfo();
  if (changed && liveNow) showOverlay(7000);
}
function liveNext() {
  if (!liveNow) return null;
  return todayList.find(p => p.start >= liveNow.end - 60000 && p !== liveNow) || null;
}

function openGuide() {
  if (!todayList.length) { flash('Guida TV non disponibile'); return; }
  const now = Date.now();
  let i = todayList.findIndex(p => p.start <= now && now < p.end);
  if (i < 0) i = 0;
  guide = { list: todayList, i };
  ov.guideTrack.textContent = '';
  guide.list.forEach((p, k) => {
    const card = $('div', 'g-card');
    if (p.end <= now) card.classList.add('past');
    if (p.start <= now && now < p.end) card.classList.add('now');
    card.appendChild($('div', 'g-time', `${fmtTime(p.start)} – ${fmtTime(p.end)}`));
    card.appendChild($('div', 'g-title', p.title));
    if (p.end <= now && p.mediaUrn) card.appendChild($('div', 'g-replay', '▶ Rivedi'));
    if (k === i) card.classList.add('focused');
    ov.guideTrack.appendChild(card);
  });
  ov.guide.classList.add('visible');
  wrap.classList.add('guide-on');
  clearTimeout(hideTimer);
  overlay.classList.add('visible');
  wrap.classList.add('overlay-on');
  moveGuide(0);
}
function closeGuide() {
  if (!guide) return;
  guide = null;
  ov.guide.classList.remove('visible');
  wrap.classList.remove('guide-on');
  renderInfo();
  showOverlay();
}
function moveGuide(d) {
  const cards = ov.guideTrack.children;
  const j = Math.max(0, Math.min(guide.list.length - 1, guide.i + d));
  cards[guide.i].classList.remove('focused');
  guide.i = j;
  const card = cards[j];
  card.classList.add('focused');
  const x = Math.min(0, 860 - card.offsetLeft - card.offsetWidth / 2);
  ov.guideTrack.style.transform = `translateX(${x}px)`;
  renderInfo();
}
function selectGuide() {
  const p = guide.list[guide.i];
  const now = Date.now();
  if (p.start <= now && now < p.end) { closeGuide(); return; }
  if (p.end <= now && p.mediaUrn) {
    openPlayer({ urn: p.mediaUrn, title: p.title, show: p.show, imageUrl: p.imageUrl, lead: p.lead, date: p.startTime });
    return;
  }
  flash(p.start > now ? `In onda alle ${fmtTime(p.start)}` : 'Replica non disponibile');
}

async function switchChannel(d) {
  let list;
  try { list = await api.livestreams(); } catch (_) { return; }
  if (!list.length || !playing || !playing.live) return;
  const i = list.findIndex(m => m.urn === playing.urn);
  const next = list[(i + d + list.length) % list.length];
  openPlayer(next);
}

// ---------- subtitles (off unless turned on with Up; remembered) ----------
const subtitleTracks = () => player ? Array.from(player.textTracks()).filter(t => t.kind === 'subtitles' || t.kind === 'captions') : [];
function applySubtitles() {
  const tracks = subtitleTracks();
  const pick = subsOn && (tracks.find(t => t.language === 'it') || tracks[0]);
  tracks.forEach(t => { t.mode = t === pick ? 'showing' : 'disabled'; });
}
function toggleSubtitles() {
  if (!subtitleTracks().length) { flash('Sottotitoli non disponibili'); return; }
  subsOn = !subsOn;
  localStorage.setItem('rsi-tv:subs', subsOn ? '1' : '0');
  applySubtitles();
  flash(subsOn ? 'Sottotitoli: attivi' : 'Sottotitoli: disattivati');
}

// ---------- progress ("Continua a guardare") ----------
function saveProgress(force) {
  if (!player || !playing || playing.live) return;
  const now = Date.now();
  if (!force && now - lastSave < 5000) return;
  lastSave = now;
  progress.save(playing, player.currentTime(), player.duration());
}

function seek(by) {
  if (!player || !playing || playing.live) return;
  const d = player.duration() || 0;
  player.currentTime(Math.max(0, Math.min(d - 1, (player.currentTime() || 0) + by)));
  updateBar();
  showOverlay();
}

function togglePlay() {
  if (!player) return;
  player.paused() ? player.play() : player.pause();
}

// ---------- keys ----------
export function playerKey(code) {
  if (guide) {
    switch (code) {
      case KEY.LEFT: case KEY.RW: moveGuide(-1); break;
      case KEY.RIGHT: case KEY.FF: moveGuide(1); break;
      case KEY.ENTER: selectGuide(); break;
      case KEY.UP: case KEY.DOWN: case KEY.BACK: case KEY.ESC: case KEY.BACKSPACE: case KEY.INFO: closeGuide(); break;
      case KEY.STOP: closePlayer(); break;
      case KEY.PLAYPAUSE: case KEY.PLAY: case KEY.PAUSE: togglePlay(); break;
      default: return false;
    }
    return true;
  }
  const live = playing && playing.live;
  switch (code) {
    case KEY.PLAYPAUSE: togglePlay(); break;
    case KEY.PLAY: if (player) player.play(); break;
    case KEY.PAUSE: if (player) player.pause(); break;
    case KEY.ENTER:
      if (live) { overlay.classList.contains('visible') ? hideOverlay() : showOverlay(8000); }
      else togglePlay();
      break;
    case KEY.INFO: overlay.classList.contains('visible') ? hideOverlay() : showOverlay(8000); break;
    case KEY.LEFT: case KEY.RW: live ? switchChannel(-1) : seek(-10); break;
    case KEY.RIGHT: case KEY.FF: live ? switchChannel(1) : seek(30); break;
    case KEY.CH_UP: if (live) switchChannel(1); break;
    case KEY.CH_DOWN: if (live) switchChannel(-1); break;
    case KEY.UP: toggleSubtitles(); break;
    case KEY.DOWN: live ? openGuide() : showOverlay(6000); break;
    case KEY.BACK: case KEY.ESC: case KEY.STOP: case KEY.BACKSPACE: closePlayer(); break;
    default: return false;
  }
  return true;
}
