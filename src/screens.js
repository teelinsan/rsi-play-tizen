import * as api from './api.js';
import * as progress from './progress.js';
import { openPlayer, KEY } from './player.js';
import {
  $, img, Screen, push, stack, topScreen, fmtDate, fmtDuration, fmtTime, fmtClock,
  mediaTile, posterTile, showTile, bannerTile, liveTile, moreTile, pill
} from './ui.js';

// ---------- shared helpers ----------
// A row whose content arrives later; removed if empty or failed. `alive` says whether the
// page that asked for it is still the one on screen.
function asyncRow(screen, title, opts, load, fill, alive = () => true) {
  const row = screen.addRow(title, opts);
  row.el.classList.add('loading');
  load().then(data => {
    if (!alive()) return;
    row.el.classList.remove('loading');
    if (!fill(row, data) || !row.items.length) return screen.removeRow(row);
    if (screen.rows[screen.r] === row || !screen.current()) screen.refocus();
  }).catch(err => {
    console.warn(title, err);
    if (alive()) screen.removeRow(row);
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

function status(screen, text, parent = screen.content) {
  const p = $('p', 'status', text);
  parent.appendChild(p);
  return p;
}

// Rows from an RSI Play page (home or category), in the editors' order and layout.
function renderSections(screen, sections, alive) {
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
      asyncRow(screen, null, { kind: 'hero' }, () => api.sectionItems(section, api.sectionPageSize(section)), (row, { items }) => {
        items.forEach(m => screen.addItem(row, bannerTile(m, label), () => openMedia(m)));
        return true;
      }, alive);
      return;
    }
    if (!title) title = lastElementTitle;
    lastElementTitle = null;
    asyncRow(screen, title, { kind: 'tiles' }, () => api.sectionItems(section, api.sectionPageSize(section)), (row, { kind, items }) => {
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
    }, alive);
  });
}

// Background loading of the category pages, one at a time, plus the covers of their first
// two rows (the browser keeps them, so they show at once when the page opens).
async function prefetchTopics(list) {
  for (const t of list) {
    try {
      const rows = await api.prefetchTopic(t.urn);
      rows.slice(0, 2).forEach(({ kind, items, section }) => {
        const hero = ['HeroStage', 'MediaElement'].includes(section.representation && section.representation.name);
        items.slice(0, hero ? 1 : 7).forEach(x => {
          const url = kind === 'show' && x.posterImageUrl && !x.posterImageIsFallbackUrl ? api.image(x.posterImageUrl, 320) : api.image(x.imageUrl, hero ? 1920 : 480);
          if (url) new Image().src = url;
        });
      });
    } catch (_) { /* try again when the page is opened */ }
  }
}

// ---------- home and categories ----------
// One screen with the menu on top; the page below changes as the cursor moves along the menu.
export function homeScreen() {
  const s = new Screen({ cls: 'browse', grid: true });
  const header = $('header', 'brand');
  const logo = header.appendChild(new Image());
  logo.className = 'brand-icon';
  logo.src = 'icon-playrsi.png';
  s.content.appendChild(header);

  const nav = s.addRow(null, { kind: 'nav' });
  const body = s.content.appendChild($('div', 'page-body'));

  let page = null;        // 'search', 'home', 'guide', 'az' or a topic URN
  let gen = 0;            // bumped on every page change; late answers for old pages are dropped
  let switchTimer = 0;
  const pills = new Map();

  const addPagePill = (key, label, topic, cls = '') => {
    const p = s.addItem(nav, pill(label, cls), () => {
      // OK on a menu entry: show it now and go down into it
      clearTimeout(switchTimer);
      showPage(key, topic);
      if (s.rows.length > 1) s.move(1, 0);
    });
    p._page = key;
    p._topic = topic;
    pills.set(key, p);
    return p;
  };
  addPagePill('search', '🔍  Cerca');
  addPagePill('home', 'Home');
  addPagePill('guide', 'Programma TV');
  addPagePill('az', 'A–Z', null, 'nav-last-action');
  api.topics().then(list => {
    list.forEach(t => addPagePill(t.urn, t.title, t));
    if (s.rows[s.r] === nav) s.refocus();
    // fetch every category (and its first covers) in the background, so switching is instant
    setTimeout(() => prefetchTopics(list), 2500);
  }).catch(() => {});

  // moving the cursor along the menu changes the page after a short pause
  let pageFocus = null;   // the current page's own focus handler (TV guide info panel)
  s.onFocus = (el, row) => {
    clearTimeout(switchTimer);
    if (row !== nav) { if (pageFocus) pageFocus(el, row); return; }
    if (!el._page || el._page === page) return;
    switchTimer = setTimeout(() => { if (s.current() === el) showPage(el._page, el._topic); }, 180);
  };

  // home extras: "Continua a guardare" (kept on the TV) and live channels
  let continueRow = null;
  let liveTiles = [];
  let liveTimer = 0;
  const renderContinue = () => {
    if (continueRow) { s.removeRow(continueRow); continueRow = null; }
    const list = progress.list();
    if (!list.length) return;
    continueRow = s.addRow('Continua a guardare', { before: s.rows[1] });
    list.forEach(m => s.addItem(continueRow, mediaTile(m), () => openPlayer(m)));
  };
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

  function showPage(key, topic) {
    if (key === page) return;
    page = key;
    const my = ++gen;
    const alive = () => gen === my && page === key;
    pills.forEach((p, k) => p.classList.toggle('active', k === key));
    clearInterval(liveTimer);
    liveTiles = [];
    continueRow = null;
    s.rows.slice(1).forEach(r => r.el.remove());
    s.rows.length = 1;
    body.textContent = '';
    s.content.style.transform = '';
    s.el.classList.toggle('on-topic', key !== 'home');
    s.el.dataset.page = key.startsWith('urn:') ? 'topic' : key;
    pageFocus = null;
    s.scrollY = key !== 'guide';   // the guide fits on one screen

    if (PAGES[key]) {
      const hooks = PAGES[key](s, body, alive) || {};
      pageFocus = hooks.onFocus || null;
    } else if (key === 'home') {
      renderContinue();
      asyncRow(s, 'In diretta', {}, api.livestreams, (row, list) => {
        list.forEach(m => {
          const el = s.addItem(row, liveTile(m), () => openPlayer(m));
          liveTiles.push({ el, id: api.channelIdOf(m.urn) });
        });
        s.addItem(row, moreTile('Programma TV'), () => { showPage('guide'); s.focus(0, nav.items.indexOf(pills.get('guide'))); });
        refreshLive();
        return true;
      }, alive);
      liveTimer = setInterval(refreshLive, 60000);
      api.landingPage().then(p => { if (alive()) renderSections(s, p.sectionList || [], alive); })
        .catch(() => { if (alive()) status(s, 'Impossibile caricare la pagina. Controlla la connessione.', body); });
    } else {
      const head = body.appendChild($('header', 'topic-head'));
      head.appendChild($('h2', 'topic-title', topic ? topic.title : ''));
      const st = status(s, 'Caricamento…', body);
      api.topicPage(key).then(p => {
        if (!alive()) return;
        st.remove();
        renderSections(s, p.sectionList || [], alive);
      }).catch(() => { if (alive()) st.textContent = 'Impossibile caricare la categoria.'; });
    }
  }

  showPage('home');
  s.r = 0;
  nav.c = 1;   // start on "Home"

  // Back: from the page to the menu, then to Home, then out of the app
  s.onBack = () => {
    const current = pills.get(page);
    if (s.r !== 0) { s.focus(0, nav.items.indexOf(current)); return true; }
    if (page !== 'home') {
      showPage('home');
      s.focus(0, nav.items.indexOf(pills.get('home')));
      return true;
    }
    return false;
  };

  s.onShow = () => {
    if (page === 'home') {
      // the continue row may appear, change or vanish; keep the cursor on the same tile
      const focused = s.current();
      const onContinue = continueRow && s.rows[s.r] === continueRow;
      renderContinue();
      const r = s.rows.findIndex(rw => rw.items.includes(focused));
      if (onContinue) s.focus(continueRow ? s.rows.indexOf(continueRow) : 1, 0);
      else if (r >= 0) s.focus(r, s.rows[r].items.indexOf(focused));
      else s.refocus();
      refreshLive();
      clearInterval(liveTimer);
      liveTimer = setInterval(refreshLive, 60000);
    } else s.refocus();
  };
  s.onHide = () => { clearInterval(liveTimer); clearTimeout(switchTimer); };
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
    if (m.show && m.show.urn) s.addItem(actions, pill(`Vai a ${m.show.title || 'programma'}`), () => openShow(m.show));
  };
  renderActions();

  if (m.show && m.show.urn) {
    asyncRow(s, `Altro da ${m.show.title || 'questo programma'}`, {}, () => api.showEpisodes(m.show.urn, 30), (row, { media }) => {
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

// Pages shown under the menu. Each one adds its rows to the menu screen `s` (after `body`)
// and may return { onFocus, scrollY }.
const PAGES = { guide: renderGuide, az: renderAz, search: renderSearch };

function renderGuide(s, body, alive) {
  // info about the focused programme
  const panel = body.appendChild($('div', 'guide-panel'));
  const pImg = panel.appendChild(img('', 960, 'guide-img'));
  const pText = panel.appendChild($('div', 'guide-text'));
  const pWhen = pText.appendChild($('div', 'guide-when'));
  const pTitle = pText.appendChild($('div', 'guide-title'));
  const pLead = pText.appendChild($('div', 'guide-lead'));
  const pDesc = pText.appendChild($('div', 'guide-desc'));
  const pHint = pText.appendChild($('div', 'guide-hint'));

  const days = s.addRow(null, { kind: 'days' });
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
    try { g = await api.programGuide(api.dayString(date)); } catch (_) { if (alive()) pTitle.textContent = 'Guida TV non disponibile.'; return; }
    if (!alive()) return;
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
      // show the rows already scrolled to the programme on air
      const el = row.items[row.c];
      if (el) { row.x = 0; s.scrollTo(row, el); }
      channelRows.push(row);
    });
    const first = channelRows[0];
    if (!first || !first.items.length) return;
    if (s.r === 0) showInfo(first.items[first.c]._p, first.items[first.c]._channel);  // cursor still on the menu
    else s.focus(s.rows.indexOf(first), first.c);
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
  s.scrollTo(days, days.items[7]);
  load(0);
  return { onFocus: el => { if (el._p) showInfo(el._p, el._channel); } };
}

function renderAz(s, body, alive) {
  body.appendChild($('h2', 'browse-title', 'Programmi A–Z'));
  const st = status(s, 'Caricamento…', body);
  api.allShows().then(list => {
    if (!alive()) return;
    st.remove();
    gridRows(s, list, posterTile, openShow, 6);
  }).catch(() => { if (alive()) st.textContent = 'Impossibile caricare i programmi.'; });
}

// A real <input>, so Samsung's on-screen keyboard (with its voice typing) opens on OK.
function renderSearch(s, body, alive) {
  body.appendChild($('h2', 'browse-title', 'Cerca'));
  const row = s.addRow(null, { kind: 'actions' });
  const box = $('input', 'search-input');
  box.type = 'search';
  box.placeholder = 'Titolo, programma, argomento…  (OK per scrivere o dettare)';
  const wrap = $('div', 'search-wrap');
  wrap.appendChild(box);
  s.addItem(row, wrap, () => box.focus());

  let lastQ = '';
  let st = null;
  let results = [];
  const run = async () => {
    const q = box.value.trim();
    box.blur();
    if (!q || q === lastQ) return;
    lastQ = q;
    results.forEach(r => s.removeRow(r));
    results = [];
    if (st) st.remove();
    st = status(s, 'Ricerca…');
    try {
      const { media, shows } = await api.search(q);
      if (!alive()) return;
      st.remove();
      st = null;
      if (!media.length && !shows.length) { st = status(s, `Nessun risultato per “${q}”.`); return; }
      const before = s.rows.length;
      if (shows.length) {
        const sr = s.addRow('Programmi', { kind: 'posters' });
        shows.forEach(sh => s.addItem(sr, posterTile(sh), () => openShow(sh)));
      }
      gridRows(s, media, mediaTile, openMedia, 5, 'Video');
      results = s.rows.slice(before);
      s.focus(before, 0);
    } catch (e) {
      if (st) st.textContent = 'Ricerca non riuscita.';
    }
  };
  box.addEventListener('keydown', e => {
    if (e.keyCode === KEY.ENTER || e.keyCode === KEY.IME_DONE) { e.preventDefault(); e.stopPropagation(); run(); }
    else if (e.keyCode === KEY.IME_CANCEL || e.keyCode === KEY.BACK || e.keyCode === KEY.ESC) { e.preventDefault(); e.stopPropagation(); box.blur(); }
  });
  box.addEventListener('change', run);
}
