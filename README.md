# RSI Play for Samsung TVs

A Samsung TV (Tizen) app for watching RSI (Radiotelevisione svizzera italiana): live LA 1 and LA 2, recent programmes by topic, A–Z of shows, search, and a "Continua a guardare" row. Interface in Italian, made for the TV remote.

Personal project, not affiliated with RSI or SRG SSR. It uses SRG SSR's own open-source pieces:

- [Pillarbox Web](https://github.com/SRGSSR/pillarbox-web) (MIT): SRG SSR's video player, built on video.js. It turns an RSI media URN into the right stream and handles DRM for live channels.
- The SRG SSR Integration Layer (`il.srgssr.ch/integrationlayer/2.0`): the public content API behind RSI Play.

Some content is only available in Switzerland.

## Remote

| Button | Home / lists | Player |
|---|---|---|
| Arrows | move | Left/Right: −10 s / +30 s · Up: subtitles on/off · Down: show info |
| OK | open | play / pause |
| Play, Pause, ⏯ | | play / pause |
| ⏪ ⏩ | | −10 s / +30 s |
| Stop | | close the video |
| Back | previous screen (exits on Home) | close the video |

The search field is a real text field, so OK opens Samsung's keyboard, including its voice typing.

## Build and install

```bash
npm install
npm run wgt
apps2samsung-cli install RSI-Play.wgt --tv <TV IP> --launch
```

`npm run serve` serves `app/` on port 8765 for trying the interface in a browser (live channels need the TV's DRM and won't play in a normal desktop browser). `tools/make_icon.py` redraws the icon (needs Pillow).

Developer Mode must be on with this computer's IP as Host PC IP (Apps → Settings → `12345`).
