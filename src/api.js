// SRG SSR Integration Layer: the public content API behind rsi.ch/play and the Play RSI apps.
// Endpoints as used by SRG's own open-source code (pillarbox-web-demo, srgdataprovider-apple).
const IL = 'https://il.srgssr.ch/integrationlayer/2.0';
const VECTOR = 'srgplay';

async function get(path, params = {}) {
  const url = new URL(IL + path);
  Object.entries({ vector: VECTOR, ...params }).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  return res.json();
}

export const TOPICS = [
  { urn: 'urn:rsi:topic:tv:7', title: 'Info' },
  { urn: 'urn:rsi:topic:tv:8', title: 'Sport' },
  { urn: 'urn:rsi:topic:tv:6000', title: 'Film' },
  { urn: 'urn:rsi:topic:tv:600', title: 'Serie TV' },
  { urn: 'urn:rsi:topic:tv:40', title: 'Documentari' },
  { urn: 'urn:rsi:topic:tv:11', title: 'Kids' }
];

export const livestreams = () => get('/rsi/mediaList/video/livestreams').then(d => d.mediaList || []);
export const trending = (n = 24) => get('/rsi/mediaList/video/trending', { pageSize: n }).then(d => d.mediaList || []);
export const latestEpisodes = (n = 24) => get('/rsi/mediaList/video/latestEpisodes', { pageSize: n }).then(d => d.mediaList || []);
export const latestByTopic = (urn, n = 24) => get(`/mediaList/latest/byTopicUrn/${urn}`, { pageSize: n }).then(d => d.mediaList || []);
export const popularShows = (n = 24) => get('/rsi/showList/tv/mostClicked', { pageSize: n }).then(d => d.showList || []);
export const allShows = () => get('/rsi/showList/tv/alphabetical', { pageSize: 'unlimited', onlyActiveShows: true }).then(d => d.showList || []);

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

// RSI's resize service takes a width suffix; other image hosts are used as they are.
export function image(url, width = 480) {
  if (!url) return '';
  return url.includes('/rsi-api/resize/') ? `${url}/scale/width/${width}` : url;
}
