# RSI Play for Samsung TVs

A Samsung TV (Tizen) app for watching RSI (Radiotelevisione svizzera italiana): live LA 1 and LA 2, recent programmes by topic, A–Z of shows, search, and a "Continua a guardare" row. Interface in Italian, made for the TV remote.

Personal project, not affiliated with RSI or SRG SSR. It uses SRG SSR's own open-source pieces:

- [Pillarbox Web](https://github.com/SRGSSR/pillarbox-web) (MIT): SRG SSR's video player, built on video.js. It turns an RSI media URN into the right stream and handles DRM for live channels.
- The SRG SSR Integration Layer (`il.srgssr.ch/integrationlayer/2.0`): the public content API behind RSI Play.

Some content is only available in Switzerland.

## What's in it

- **Menu on top** (Cerca, Home, Programma TV, A–Z, then RSI's categories): every entry opens its page as soon as the cursor rests on it, no OK needed. Categories are loaded in the background, so switching is instant. Back goes to the menu, then Home, then exits.
- **Home** laid out like rsi.ch/play: the editors' rows and highlights, "Continua a guardare", and LA 1 / LA 2 with what's on now.
- **Categories** (Info, Sport, Film, Serie TV, Kids…) from RSI's own category pages, with portrait posters for shows.
- **Programma TV**: LA 1 and LA 2 from a week back to a week ahead, with descriptions; past programmes can be watched again when RSI has the replay.
- **Detail pages** with description, Guarda / Riprendi, and other episodes.
- **Search** and **A–Z**.

## Remote

| Button | Lists | On-demand video | Live channel |
|---|---|---|---|
| Arrows | move | Left/Right −10 s / +30 s · Down info · Up subtitles | Left/Right change channel · Down day's programme strip · Up subtitles |
| OK | open | play / pause | show / hide what's on |
| Play, Pause, ⏯ | | play / pause | pause / resume |
| CH + / CH − | | | change channel |
| Stop, Back | previous screen (exits on Home) | close | close |

The search field is a real text field, so OK opens Samsung's keyboard, including its voice typing.

## Build and install

```bash
npm install
npm run wgt
apps2samsung-cli install RSI-Play.wgt --tv <TV IP> --launch
```

`npm run serve` serves `app/` on port 8765 for trying the interface in a browser (live channels need the TV's DRM and won't play in a normal desktop browser). `tools/get_icon.sh` downloads the official Play RSI icon from rsi.ch into `app/icon-playrsi.png`.

Developer Mode must be on with this computer's IP as Host PC IP (Apps → Settings → `12345`).
