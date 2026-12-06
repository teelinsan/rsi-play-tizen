// Screens, focus movement and tiles. Everything is driven by the remote: a screen is a
// vertical list of rows, each row a horizontal list of focusable elements.
import * as api from './api.js';
import * as progress from './progress.js';

export const $ = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

export function fmtDuration(ms) {
  if (!ms) return '';
  const m = Math.round(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}
export function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('it-CH', { day: 'numeric', month: 'short', year: 'numeric' });
}
export function fmtTime(t) {
  return new Date(t).toLocaleTimeString('it-CH', { hour: '2-digit', minute: '2-digit' });
}
export function fmtClock(s) {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

export function img(url, width, cls) {
  const i = new Image();
  i.decoding = 'async';
  i.loading = 'lazy';
  if (cls) i.className = cls;
  if (url) i.src = api.image(url, width);
  i.onerror = () => { i.style.visibility = 'hidden'; };
  return i;
}

// ---------- screens ----------
const appEl = document.getElementById('app');
export const stack = [];

export class Screen {
  constructor({ grid = false, cls = '' } = {}) {
    this.el = $('div', `screen ${cls}`);
    this.content = $('div', 'screen-content');
    this.el.appendChild(this.content);
    this.rows = [];
    this.r = 0;
    this.grid = grid;
    this.topPad = 150;      // where the focused row sits, from the top
    this.onFocus = null;    // (el) => void
  }
  addRow(title, { kind = 'tiles', before = null } = {}) {
    const row = { el: $('section', `row row-${kind}`), items: [], c: 0, kind, x: 0 };
    if (title) row.el.appendChild($('h2', 'row-title', title));
    row.track = $('div', 'row-track');
    row.el.appendChild(row.track);
    if (before) {
      this.content.insertBefore(row.el, before.el);
      this.rows.splice(this.rows.indexOf(before), 0, row);
    } else {
      this.content.appendChild(row.el);
      this.rows.push(row);
    }
    return row;
  }
  addItem(row, el, onSelect) {
    el.classList.add('focusable');
    el._onSelect = onSelect;
    row.items.push(el);
    row.track.appendChild(el);
    return el;
  }
  clearRow(row) {
    row.items = [];
    row.c = 0;
    row.x = 0;
    row.track.textContent = '';
    row.track.style.transform = '';
  }
  removeRow(row) {
    const i = this.rows.indexOf(row);
    if (i < 0) return;
    const wasFocused = i === this.r;
    this.rows.splice(i, 1);
    row.el.remove();
    if (i < this.r) this.r--;
    this.r = Math.max(0, Math.min(this.r, this.rows.length - 1));
    if (wasFocused || stack[stack.length - 1] === this) this.refocus();
  }
  refocus() {
    const row = this.rows[this.r];
    this.focus(this.r, row ? row.c : 0);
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
    if (this.onFocus) this.onFocus(el, row);
  }
  scrollTo(row, el) {
    if (!this.grid || row.kind !== 'grid') {
      const viewW = 1920;
      const pad = 96;
      const left = el.offsetLeft, right = left + el.offsetWidth;
      let x = row.x || 0;
      if (right + x > viewW - pad) x = viewW - pad - right;
      if (left + x < pad) x = pad - left;
      row.x = Math.min(0, x);
      row.track.style.transform = `translateX(${row.x}px)`;
    }
    if (this.scrollY === false) return;
    const first = this.rows.find(rw => rw.items.length) === row;
    const y = first ? 0 : Math.max(0, row.el.offsetTop - this.topPad);
    this.content.style.transform = `translateY(${-y}px)`;
  }
  move(dr, dc) {
    if (!this.rows.length) return;
    if (dr) {
      let target = this.r + dr;
      while (target >= 0 && target < this.rows.length && !this.rows[target].items.length) target += dr;
      if (target < 0 || target >= this.rows.length) return;
      const from = this.rows[this.r], to = this.rows[target];
      let c = to.c;
      if (to.pick) c = to.pick(this.current());
      else if (from.kind === 'grid' && to.kind === 'grid') c = Math.min(from.c, to.items.length - 1);
      this.focus(target, c);
    } else {
      const row = this.rows[this.r];
      if (!row) return;
      const c = row.c + dc;
      if (c < 0 || c >= row.items.length) return;
      this.focus(this.r, c);
    }
  }
  select() {
    const el = this.current();
    if (el && el._onSelect) el._onSelect(el);
  }
  onShow() {}
  onHide() {}
}

export function push(screen) {
  const top = stack[stack.length - 1];
  if (top) { top.el.classList.add('hidden'); top.onHide(); }
  stack.push(screen);
  appEl.appendChild(screen.el);
  screen.refocus();
  screen.onShow();
}
export function pop() {
  const cur = stack[stack.length - 1];
  if (cur && cur.onBack && cur.onBack()) return;
  if (stack.length <= 1) return exitApp();
  const s = stack.pop();
  s.onHide();
  s.el.remove();
  const top = stack[stack.length - 1];
  top.el.classList.remove('hidden');
  top.onShow();
  top.refocus();
}
export function topScreen() {
  return stack[stack.length - 1];
}
export function exitApp() {
  try { tizen.application.getCurrentApplication().exit(); } catch (_) { /* browser */ }
}

// ---------- tiles ----------
function progressBar(fraction) {
  const bar = $('div', 'tile-progress');
  const fill = $('div', 'tile-progress-fill');
  fill.style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
  bar.appendChild(fill);
  return bar;
}

// Landscape tile for a video
export function mediaTile(m) {
  const el = $('div', 'tile');
  const pic = $('div', 'tile-image');
  pic.appendChild(img(m.imageUrl, 480));
  if (m.duration) pic.appendChild($('span', 'badge-duration', fmtDuration(m.duration)));
  const p = progress.get(m.urn);
  if (p) pic.appendChild(progressBar(progress.fraction(p)));
  el.appendChild(pic);
  const show = m.show && m.show.title;
  el.appendChild($('div', 'tile-title', m.title));
  el.appendChild($('div', 'tile-sub', [show && show !== m.title ? show : '', fmtDate(m.date)].filter(Boolean).join(' · ')));
  return el;
}

// Portrait poster for a show (falls back to the landscape image)
export function posterTile(s) {
  const el = $('div', 'tile tile-poster');
  const pic = $('div', 'tile-image');
  if (s.posterImageUrl && !s.posterImageIsFallbackUrl) pic.appendChild(img(s.posterImageUrl, 320));
  else {
    pic.classList.add('no-poster');
    pic.appendChild(img(s.imageUrl, 480));
    pic.appendChild($('div', 'poster-title', s.title));
  }
  el.appendChild(pic);
  return el;
}

// Landscape tile for a show (A–Z, search)
export function showTile(s) {
  const el = $('div', 'tile tile-show');
  const pic = $('div', 'tile-image');
  pic.appendChild(img(s.imageUrl, 480));
  el.appendChild(pic);
  el.appendChild($('div', 'tile-title', s.title));
  return el;
}

// Wide banner with text over the picture (editors' highlights)
export function bannerTile(m, label) {
  const el = $('div', 'tile tile-banner');
  const pic = $('div', 'tile-image');
  pic.appendChild(img(m.imageUrl, 1920));
  const text = $('div', 'banner-text');
  if (label) text.appendChild($('div', 'banner-label', label));
  text.appendChild($('div', 'banner-title', m.title));
  const lead = m.lead || (m.show && m.show.title !== m.title ? m.show.title : '');
  if (lead) text.appendChild($('div', 'banner-lead', lead));
  text.appendChild($('div', 'banner-meta', [m.duration && fmtDuration(m.duration), m.date && fmtDate(m.date)].filter(Boolean).join(' · ')));
  pic.appendChild(text);
  el.appendChild(pic);
  return el;
}

// Live channel tile, showing what is on now
export function liveTile(channel) {
  const el = $('div', 'tile tile-live');
  const pic = $('div', 'tile-image');
  const picture = img(channel.imageUrl, 480);
  pic.appendChild(picture);
  pic.appendChild($('span', 'badge-live', '● IN DIRETTA'));
  const bar = progressBar(0);
  pic.appendChild(bar);
  el.appendChild(pic);
  const title = el.appendChild($('div', 'tile-title', channel.title));
  const sub = el.appendChild($('div', 'tile-sub', 'Canale TV'));
  // p: the programme on air, from the day's guide
  el._update = p => {
    if (!p) return;
    const pic = p.imageUrl && !p.imageIsFallbackUrl ? p.imageUrl : (p.show && p.show.imageUrl);
    if (pic) picture.src = api.image(pic, 480);
    title.textContent = `${channel.title} · ${p.title}`;
    sub.textContent = `${fmtTime(p.start)} – ${fmtTime(p.end)}`;
    bar.firstChild.style.width = `${Math.max(0, Math.min(1, (Date.now() - p.start) / (p.end - p.start))) * 100}%`;
  };
  return el;
}

export function moreTile(label = 'Vedi tutti') {
  const el = $('div', 'tile tile-more');
  el.appendChild($('div', 'more-inner', `${label}  ›`));
  return el;
}

export function pill(text, cls = '') {
  return $('div', `pill ${cls}`, text);
}
