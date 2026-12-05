// "Continua a guardare": playback positions kept on the TV (localStorage).
// pos and secs are in seconds; duration (from the API) is in milliseconds.
const KEY = 'rsi-tv:progress';
const MAX = 30;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (_) { return []; }
}
function store(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch (_) { /* storage full or blocked */ }
}

export function get(urn) {
  return load().find(x => x.urn === urn) || null;
}

// Fraction watched, 0..1
export function fraction(p) {
  return p && p.secs ? Math.min(1, p.pos / p.secs) : 0;
}

// Most recent first: videos started and not finished.
export function list() {
  return load().filter(x => x.pos > 30 && fraction(x) < 0.95);
}

export function save(item, posSeconds, durationSeconds) {
  if (!durationSeconds || !isFinite(durationSeconds)) return;
  const rest = load().filter(x => x.urn !== item.urn);
  if (posSeconds >= 0.95 * durationSeconds) return store(rest); // finished: drop it
  if (posSeconds < 30) return; // barely started: leave the list as it was
  store([{
    urn: item.urn,
    title: item.title,
    show: item.show ? { title: item.show } : null,
    imageUrl: item.imageUrl,
    date: item.date,
    duration: item.duration || durationSeconds * 1000,
    pos: posSeconds,
    secs: durationSeconds,
    t: Date.now()
  }].concat(rest));
}
