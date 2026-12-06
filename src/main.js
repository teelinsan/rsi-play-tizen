import 'video.js/dist/video-js.css';
import '@srgssr/pillarbox-web/dist/pillarbox.min.css';
import './style.css';
import { push, pop, topScreen } from './ui.js';
import { KEY, isOpen, playerKey, suspend } from './player.js';
import { homeScreen } from './screens.js';

try {
  ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind',
    'ChannelUp', 'ChannelDown', 'Info']
    .forEach(k => { try { tizen.tvinputdevice.registerKey(k); } catch (_) { /* key not on this TV */ } });
} catch (_) { /* not on a TV */ }

document.addEventListener('keydown', e => {
  if (isOpen()) {
    if (playerKey(e.keyCode)) e.preventDefault();
    return;
  }
  // typing in the search field: leave keys to the field
  if (document.activeElement && document.activeElement.tagName === 'INPUT') {
    if (e.keyCode === KEY.DOWN) document.activeElement.blur();
    else return;
  }
  const s = topScreen();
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

document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });

push(homeScreen());
