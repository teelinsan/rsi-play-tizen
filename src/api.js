// SRG SSR Integration Layer: the public content API behind rsi.ch/play and the Play RSI apps.
// Endpoints as used by SRG's own open-source code (srgdataprovider-apple, pillarbox-web).
const IL = 'https://il.srgssr.ch/integrationlayer/2.0';
const VECTOR = 'portalplay';

async function get(path, params = {}) {
  const url = new URL(IL + path);
  Object.entries({ vector: VECTOR, ...params }).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  return res.json();
}

// small in-memory cache for data that changes slowly
const cache = new Map();
function cached(key, ms, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ms) return hit.p;
  const p = load().catch(e => { cache.delete(key); throw e; });
  cache.set(key, { t: Date.now(), p });
  return p;
}

// ---------- pages, as laid out by RSI's editors on rsi.ch/play ----------
export const topics = () => cached('topics', 36e5, () =>
  get('/rsi/topicList/tv').then(d => d.topicList || []));

export const landingPage = () => cached('landing', 3e5, () =>
  get('/rsi/page/landingPage/byProduct/PLAY_VIDEO', { isPublished: true }));

export const topicPage = urn => cached('topic:' + urn, 3e5, () =>
  get(`/rsi/page/byTopicUrn/${urn}`, { isPublished: true }));

// Sections a TV app can show; personal ones (favourites, watch later…) need an RSI account.
const SECTION_PATH = { MediaSection: 'mediaSection', MediaSectionWithShow: 'mediaSectionWithShow', ShowSection: 'showSection' };
export const isSupportedSection = s => !!SECTION_PATH[s.sectionType];

export const sectionItems = (section, pageSize = 30) => cached(`section:${section.id}:${pageSize}`, 3e5, async () => {
  const d = await get(`/rsi/section/${SECTION_PATH[section.sectionType]}/${section.id}`, { isPublished: true, pageSize });
  if (d.showList) return { kind: 'show', items: d.showList };
  return { kind: 'media', items: d.mediaList || [] };
});

// Page size used for each kind of row; the same values are used when prefetching.
export const sectionPageSize = section => {
  const name = section.representation && section.representation.name;
  return name === 'HeroStage' || name === 'MediaElement' ? 8 : 24;
};

// Loads a category page and all its rows into the cache. Returns the rows' first items.
export async function prefetchTopic(urn) {
  const page = await topicPage(urn);
  const sections = (page.sectionList || []).filter(isSupportedSection);
  const results = await Promise.all(sections.map(sec =>
    sectionItems(sec, sectionPageSize(sec)).then(r => ({ section: sec, ...r })).catch(() => null)));
  return results.filter(Boolean);
}

// ---------- lists ----------
export const livestreams = () => cached('live', 36e5, () =>
  get('/rsi/mediaList/video/livestreams').then(d => d.mediaList || []));
export const allShows = () => cached('az', 36e5, () =>
  get('/rsi/showList/tv/alphabetical', { pageSize: 'unlimited', onlyActiveShows: true }).then(d => d.showList || []));

export async function showEpisodes(showUrn, n = 60) {
  const d = await get(`/episodeComposition/latestByShow/byUrn/${showUrn}`, { pageSize: n });
  return { show: d.show, media: (d.episodeList || []).map(e => e.mediaList && e.mediaList[0]).filter(Boolean) };
}

export async function search(q) {
  const [media, shows] = await Promise.all([
    get('/rsi/searchResultMediaList', { q, pageSize: 40, includeAggregations: false, includeSuggestions: false }).then(d => d.searchResultMediaList || []),
    get('/rsi/searchResultShowList', { q, pageSize: 20 }).then(d => (d.searchResultShowList || []).filter(s => s.urn.includes(':tv:')))
  ]);
  return { media, shows };
}

// ---------- live TV ----------
// "urn:rsi:video:livestream_La1" -> "la1"
export function channelIdOf(urn) {
  const m = /livestream_([a-z0-9]+)/i.exec(urn || '');
  return m ? m[1].toLowerCase() : null;
}

export const nowAndNext = channelId => cached('nn:' + channelId, 6e4, () =>
  get(`/rsi/channel/${channelId}/tv/nowAndNext`));

export function dayString(date) {
  const z = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${z(date.getMonth() + 1)}-${z(date.getDate())}`;
}

// { la1: [programmes…], la2: [...] } for one day; each programme gets numeric start/end.
export const programGuide = day => cached('guide:' + day, 3e5, async () => {
  const d = await get(`/rsi/programGuide/tv/byDate/${day}`);
  const out = {};
  (d.programGuide || []).forEach(c => {
    const programmes = (c.programList || []).map(p => ({ ...p, start: Date.parse(p.startTime), end: Date.parse(p.endTime) }));
    // the data sometimes has gaps (e.g. a match listed shorter than it ran): like rsi.ch,
    // let each programme last until the next one starts
    programmes.forEach((p, i) => {
      const next = programmes[i + 1];
      if (next && next.start > p.end) p.end = next.start;
    });
    out[c.channel.id] = { channel: c.channel, programmes };
  });
  return out;
});

// ---------- images ----------
// SRG's image service (the one rsi.ch/play uses): resized on a CDN, WebP, and much faster than
// RSI's own resizer. Widths are snapped to the ones the web app asks for, so they are cached.
const WIDTHS = [240, 320, 480, 960, 1920];
export function image(url, width = 480) {
  if (!url) return '';
  const w = WIDTHS.find(x => x >= width) || 1920;
  return `https://il.srgssr.ch/images/?imageUrl=${encodeURIComponent(url)}&format=webp&width=${w}`;
}
