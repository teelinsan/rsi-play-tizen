import * as api from './api.js';
import * as progress from './progress.js';
import { openPlayer, KEY } from './player.js';
import {
  $, img, Screen, push, stack, topScreen, fmtDate, fmtDuration, fmtTime, fmtClock,
  mediaTile, posterTile, showTile, bannerTile, liveTile, moreTile, pill
} from './ui.js';

// ---------- shared helpers ----------
// A row whose content arrives later; removed if empty or failed.
function asyncRow(screen, title, opts, load, fill) {
  const row = screen.addRow(title, opts);
  row.el.classList.add('loading');
  load().then(data => {
    row.el.classList.remove('loading');
    if (!fill(row, data) || !row.items.length) return screen.removeRow(row);
    if (screen.rows[screen.r] === row || !screen.current()) screen.refocus();
  }).catch(err => {
    console.warn(title, err);
    screen.removeRow(row);
  });
  return row;
}

const openMedia = m => push(detailScreen(m));
const openShow = s => push(showScreen(s));

function gridRows(screen, list, makeTile, onSelect, cols, firstTitle) {
  for (let i = 0; i < list.length; i += cols) {
    const row = screen.addRow(i === 0 ? firstTitle : null, { kind: 'grid' });
    list.slice(i, i + cols).forEach(x => screen.addItem(row, makeTile(x), () => onSelect(x)));
  }
}

function status(screen, text) {
  const p = $('p', 'status', text);
  screen.content.appendChild(p);
  return p;
}

// Rows from an RSI Play page (home or category), in the editors' order and layout.
function renderSections(screen, sections) {
  let lastElementTitle = null;
  sections.forEach(section => {
    if (!api.isSupportedSection(section)) return;
    const rep = section.representation || {};
    const props = rep.properties || {};
    const detail = !!props.hasDetailPage;
    let title = props.title || null;

    if (rep.name === 'HeroStage' || rep.name === 'MediaElement') {
      const label = rep.name === 'MediaElement' ? title : null;
      lastElementTitle = label;
      asyncRow(screen, null, { kind: 'hero' }, () => api.sectionItems(section, 8), (row, { items }) => {
        items.forEach(m => screen.addItem(row, bannerTile(m, label), () => openMedia(m)));
        return true;
      });
      return;
    }
    if (!title) title = lastElementTitle;
    lastElementTitle = null;
    asyncRow(screen, title, { kind: 'tiles' }, () => api.sectionItems(section, 24), (row, { kind, items }) => {
      if (kind === 'show') {
        row.el.classList.replace('row-tiles', 'row-posters');
        items.forEach(sh => screen.addItem(row, posterTile(sh), () => openShow(sh)));
      } else {
        items.forEach(m => screen.addItem(row, mediaTile(m), () => openMedia(m)));
      }
      if (detail && items.length >= 10) {
        const more = moreTile();
        if (kind === 'show') more.classList.add('tile-poster');
        screen.addItem(row, more, () => push(sectionScreen(section, title)));
      }
      return true;
    });
  });
}

// Top bar: search, guide, A–Z and RSI's categories. `active` marks the current category.
function navRow(screen, active) {
  const row = screen.addRow(null, { kind: 'nav' });
  screen.addItem(row, pill('🔍  Cerca'), () => push(searchScreen()));
  screen.addItem(row, pill('Programma TV'), () => push(guideScreen()));
  screen.addItem(row, pill('A–Z'), () => push(azScreen()));
  api.topics().then(list => {
    list.forEach(t => {
      const p = screen.addItem(row, pill(t.title, t.urn === active ? 'active' : ''), () => {
        if (t.urn === active) return;
        // categories replace each other instead of piling up
        if (active) stack.pop().el.remove();
        push(topicScreen(t));
      });
      if (t.urn === active) row.c = row.items.indexOf(p);
    });
    if (screen.rows[screen.r] === row) screen.refocus();
  }).catch(() => {});
  return row;
}

// ---------- home ----------
export function homeScreen() {
  const s = new Screen({ cls: 'home' });
  const header = $('header', 'brand');
  header.appendChild($('span', 'brand-logo', 'RSI'));
  header.appendChild($('span', 'brand-name', 'Play'));
  s.content.appendChild(header);
  const nav = navRow(s, null);

  // "Continua a guardare", kept on the TV
  let continueRow = null;
  const renderContinue = () => {
    const list = progress.list();
    if (continueRow) { s.removeRow(continueRow); continueRow = null; }
    if (!list.length) return;
    const after = s.rows[s.rows.indexOf(nav) + 1];
    continueRow = s.addRow('Continua a guardare', { before: after });
    list.forEach(m => s.addItem(continueRow, mediaTile(m), () => openPlayer(m)));
  };
  renderContinue();

  // live channels with what's on now
  const liveTiles = [];
  const refreshLive = () => {
    if (!liveTiles.length) return;
    api.programGuide(api.dayString(new Date())).then(g => {
      const now = Date.now();
      liveTiles.forEach(({ el, id }) => {
        const list = (g[id] && g[id].programmes) || [];
        el._update(list.find(p => p.start <= now && now < p.end));
      });
    }).catch(() => {});
  };
  asyncRow(s, 'In diretta', {}, api.livestreams, (row, list) => {
    list.forEach(m => {
      const el = s.addItem(row, liveTile(m), () => openPlayer(m));
      liveTiles.push({ el, id: api.channelIdOf(m.urn) });
    });
    s.addItem(row, moreTile('Programma TV'), () => push(guideScreen()));
    refreshLive();
    return true;
  });
  let timer = 0;

  api.landingPage().then(page => renderSections(s, page.sectionList || []))
    .catch(() => status(s, 'Impossibile caricare la pagina. Controlla la connessione.'));

  s.onShow = () => {
    const focused = s.current();
    const onContinue = continueRow && s.rows[s.r] === continueRow;
    renderContinue();
    if (onContinue || !focused || !focused.isConnected) s.focus(s.rows.indexOf(nav) + (continueRow ? 1 : 0), 0);
    else s.refocus();
    refreshLive();
    clearInterval(timer);
    timer = setInterval(refreshLive, 60000);
  };
  s.onHide = () => clearInterval(timer);
  return s;
}

// ---------- category page ----------
export function topicScreen(topic) {
  const s = new Screen({ cls: 'topic' });
  s.content.appendChild($('h1', 'page-title', 'Programmi'));
  navRow(s, topic.urn);
  const head = $('header', 'topic-head');
  head.appendChild($('h2', 'topic-title', topic.title));
  s.content.appendChild(head);
  const st = status(s, 'Caricamento…');
  api.topicPage(topic.urn).then(page => {
    st.remove();
    renderSections(s, page.sectionList || []);
  }).catch(() => { st.textContent = 'Impossibile caricare la categoria.'; });
  return s;
}

// ---------- everything in one section ("Vedi tutti") ----------
function sectionScreen(section, title) {
  const s = new Screen({ grid: true });
  s.content.appendChild($('h1', 'page-title', title || 'Tutti'));
  const st = status(s, 'Caricamento…');
  api.sectionItems(section, 100).then(({ kind, items }) => {
    st.remove();
    if (kind === 'show') gridRows(s, items, posterTile, openShow, 7);
    else gridRows(s, items, mediaTile, openMedia, 5);
    s.refocus();
  }).catch(() => { st.textContent = 'Impossibile caricare i contenuti.'; });
  return s;
}

// ---------- show ----------
export function showScreen(show) {
  const s = new Screen({ grid: true, cls: 'show-page' });
  const bg = $('div', 'page-backdrop');
  const banner = show.bannerImageUrl || show.imageUrl;
  if (banner) bg.appendChild(img(banner, 1920));
  s.el.insertBefore(bg, s.content);
  const head = $('header', 'page-head');
  head.appendChild($('h1', 'page-title', show.title));
  const text = show.description || show.lead;
  if (text) head.appendChild($('p', 'page-lead', text.trim()));
  s.content.appendChild(head);
  const st = status(s, 'Caricamento…');
  api.showEpisodes(show.urn).then(({ media }) => {
    media = media.map(x => (x.show && x.show.urn ? x : { ...x, show }));
    st.remove();
    if (!media.length) { status(s, 'Nessun episodio disponibile.'); return; }
    gridRows(s, media, mediaTile, m => openMedia(m), 5, 'Episodi');
    s.refocus();
  }).catch(() => { st.textContent = 'Impossibile caricare gli episodi.'; });
  return s;
}

// ---------- video detail ----------
export function detailScreen(m) {
  const s = new Screen({ cls: 'detail' });
  s.topPad = 760;
  const bg = $('div', 'page-backdrop');
  bg.appendChild(img(m.imageUrl, 1920));
  s.el.insertBefore(bg, s.content);

  const info = $('div', 'detail-info');
  const showTitle = m.show && m.show.title;
  if (showTitle && showTitle !== m.title) info.appendChild($('div', 'detail-show', showTitle));
  info.appendChild($('h1', 'detail-title', m.title));
  info.appendChild($('div', 'detail-meta', [fmtDate(m.date), fmtDuration(m.duration)].filter(Boolean).join('  ·  ')));
  if (m.lead) info.appendChild($('p', 'detail-lead', m.lead));
  if (m.description) info.appendChild($('p', 'detail-desc', m.description.trim()));
  s.content.appendChild(info);

  const actions = s.addRow(null, { kind: 'actions' });
  const renderActions = () => {
    s.clearRow(actions);
    const p = progress.get(m.urn);
    if (p && p.pos > 30) {
      s.addItem(actions, pill(`▶  Riprendi da ${fmtClock(p.pos)}`, 'primary'), () => openPlayer(m));
      s.addItem(actions, pill('↺  Dall’inizio'), () => openPlayer({ ...m, startAt: 0 }));
    } else {
      s.addItem(actions, pill('▶  Guarda', 'primary'), () => openPlayer(m));
    }
    if (m.show && m.show.urn) s.addItem(actions, pill('Tutti gli episodi'), () => openShow(m.show));
  };
  renderActions();

  if (m.show && m.show.urn) {
    asyncRow(s, 'Altri episodi', {}, () => api.showEpisodes(m.show.urn, 30), (row, { media }) => {
      media.filter(x => x.urn !== m.urn).map(x => (x.show && x.show.urn ? x : { ...x, show: m.show })).forEach(x => s.addItem(row, mediaTile(x), () => {
        stack.pop().el.remove();
        push(detailScreen(x));
      }));
      return true;
    });
  }
  s.onShow = () => {
    const onActions = s.rows[s.r] === actions;
    renderActions();
    if (onActions) s.focus(s.r, 0);
  };
  return s;
}

// ---------- TV guide ----------
const DAY_NAMES = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
function dayLabel(offset, d) {
  if (offset === 0) return 'Oggi';
  if (offset === -1) return 'Ieri';
  if (offset === 1) return 'Domani';
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`;
}

export function guideScreen() {
  const s = new Screen({ cls: 'guide' });
  s.scrollY = false;
  s.content.appendChild($('h1', 'page-title', 'Programma TV'));

  // info about the focused programme
  const panel = $('div', 'guide-panel');
  const pImg = panel.appendChild(img('', 960, 'guide-img'));
  const pText = panel.appendChild($('div', 'guide-text'));
  const pWhen = pText.appendChild($('div', 'guide-when'));
  const pTitle = pText.appendChild($('div', 'guide-title'));
  const pLead = pText.appendChild($('div', 'guide-lead'));
  const pDesc = pText.appendChild($('div', 'guide-desc'));
  const pHint = pText.appendChild($('div', 'guide-hint'));
  s.content.appendChild(panel);

  const days = s.addRow(null, { kind: 'nav' });
  let channelRows = [];
  let livestreams = [];
  api.livestreams().then(l => { livestreams = l; }).catch(() => {});

  const showInfo = (p, channelTitle) => {
    const now = Date.now();
    const state = p.end <= now ? '' : p.start <= now ? '● IN ONDA  ·  ' : '';
    pWhen.textContent = `${state}${channelTitle}  ·  ${fmtTime(p.start)} – ${fmtTime(p.end)}`;
    pWhen.classList.toggle('on-air', p.start <= now && now < p.end);
    pTitle.textContent = p.title;
    pLead.textContent = p.lead || (p.show && p.show.title !== p.title ? p.show.title : '');
    pDesc.textContent = p.description || (p.show && p.show.description) || '';
    pHint.textContent = p.start <= now && now < p.end ? 'OK per guardare in diretta'
      : p.end <= now ? (p.mediaUrn ? 'OK per rivederlo' : 'Replica non disponibile')
        : `In onda alle ${fmtTime(p.start)}`;
    pImg.style.visibility = '';
    pImg.src = api.image(p.imageUrl || (p.show && p.show.imageUrl), 960);
  };
  s.onFocus = el => { if (el._p) showInfo(el._p, el._channel); };

  const play = (p, channelId) => {
    const now = Date.now();
    if (p.start <= now && now < p.end) {
      const live = livestreams.find(m => api.channelIdOf(m.urn) === channelId);
      if (live) openPlayer(live);
    } else if (p.end <= now && p.mediaUrn) {
      openPlayer({ urn: p.mediaUrn, title: p.title, show: p.show, imageUrl: p.imageUrl, lead: p.lead, date: p.startTime });
    }
  };

  // closest programme in time when moving between channels
  const pickByTime = row => prev => {
    const now = Date.now();
    const q = prev && prev._p;
    const t = !q || (q.start <= now && now < q.end) ? now : q.start + 60000;
    let best = 0, bestD = Infinity;
    row.items.forEach((el, i) => {
      const d = el._p.start <= t && t < el._p.end ? -1 : Math.abs(el._p.start - t);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  };

  const load = async offset => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    channelRows.forEach(r => s.removeRow(r));
    channelRows = [];
    let g;
    try { g = await api.programGuide(api.dayString(date)); } catch (_) { pTitle.textContent = 'Guida TV non disponibile.'; return; }
    const now = Date.now();
    Object.keys(g).forEach(id => {
      const { channel, programmes } = g[id];
      const row = s.addRow(channel.title, { kind: 'guide' });
      row.pick = pickByTime(row);
      programmes.forEach(p => {
        const card = $('div', 'g-card');
        card._p = p;
        card._channel = channel.title;
        if (p.end <= now) card.classList.add('past');
        if (p.start <= now && now < p.end) {
          card.classList.add('now');
          const bar = card.appendChild($('div', 'tile-progress'));
          bar.appendChild($('div', 'tile-progress-fill')).style.width = `${100 * (now - p.start) / (p.end - p.start)}%`;
        }
        card.appendChild($('div', 'g-time', `${fmtTime(p.start)} – ${fmtTime(p.end)}`));
        card.appendChild($('div', 'g-title', p.title));
        if (p.end <= now && p.mediaUrn) card.appendChild($('div', 'g-replay', '▶ Rivedi'));
        s.addItem(row, card, () => play(p, id));
      });
      row.c = pickByTime(row)(null);
      channelRows.push(row);
    });
    if (channelRows.length) s.focus(s.rows.indexOf(channelRows[0]), channelRows[0].c);
  };

  for (let off = -7; off <= 7; off++) {
    const d = new Date();
    d.setDate(d.getDate() + off);
    const p = s.addItem(days, pill(dayLabel(off, d), off === 0 ? 'active' : ''), () => {
      days.items.forEach(x => x.classList.remove('active'));
      p.classList.add('active');
      load(off);
    });
  }
  days.c = 7;
  load(0);
  return s;
}

// ---------- A–Z ----------
export function azScreen() {
  const s = new Screen({ grid: true });
  s.content.appendChild($('h1', 'page-title', 'Programmi A–Z'));
  const st = status(s, 'Caricamento…');
  api.allShows().then(list => {
    st.remove();
    gridRows(s, list, posterTile, openShow, 7);
    s.refocus();
  }).catch(() => { st.textContent = 'Impossibile caricare i programmi.'; });
  return s;
}

// ---------- search ----------
// A real <input>, so Samsung's on-screen keyboard (with its voice typing) opens on OK.
export function searchScreen() {
  const s = new Screen({ grid: true });
  s.content.appendChild($('h1', 'page-title', 'Cerca'));
  const row = s.addRow(null, { kind: 'actions' });
  const box = $('input', 'search-input');
  box.type = 'search';
  box.placeholder = 'Titolo, programma, argomento…';
  const wrap = $('div', 'search-wrap');
  wrap.appendChild(box);
  s.addItem(row, wrap, () => box.focus());

  let lastQ = '';
  let st = null;
  const run = async () => {
    const q = box.value.trim();
    box.blur();
    if (!q || q === lastQ) return;
    lastQ = q;
    s.rows.slice(1).forEach(r => s.removeRow(r));
    if (st) st.remove();
    st = status(s, 'Ricerca…');
    try {
      const { media, shows } = await api.search(q);
      st.remove();
      st = null;
      if (!media.length && !shows.length) { st = status(s, `Nessun risultato per “${q}”.`); return; }
      if (shows.length) {
        const sr = s.addRow('Programmi', { kind: 'posters' });
        shows.forEach(sh => s.addItem(sr, posterTile(sh), () => openShow(sh)));
      }
      gridRows(s, media, mediaTile, openMedia, 5, 'Video');
      s.focus(1, 0);
    } catch (e) {
      st.textContent = 'Ricerca non riuscita.';
    }
  };
  box.addEventListener('keydown', e => {
    if (e.keyCode === KEY.ENTER || e.keyCode === KEY.IME_DONE) { e.preventDefault(); e.stopPropagation(); run(); }
    else if (e.keyCode === KEY.IME_CANCEL || e.keyCode === KEY.BACK || e.keyCode === KEY.ESC) { e.preventDefault(); e.stopPropagation(); box.blur(); }
  });
  box.addEventListener('change', run);
  s.onShow = () => setTimeout(() => { if (!lastQ && topScreen() === s) box.focus(); }, 300);
  return s;
}
