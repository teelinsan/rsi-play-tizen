# RSI Play for Samsung TVs (unofficial)

A Samsung TV (Tizen) app for watching RSI (Radiotelevisione svizzera italiana): live LA 1 and LA 2, recent programmes by topic, A–Z of shows, search, and a "Continua a guardare" row. Interface in Italian, made for the TV remote.

> [!IMPORTANT]
> **This is an unofficial, personal project.** It is not made, endorsed or supported by RSI or SRG SSR. "RSI", "Play RSI", "SRG SSR" and their logos are trademarks of their owners. All programmes, images and descriptions shown in the app (and in the screenshots below) belong to RSI / SRG SSR and are streamed from their public services; this repository contains none of that content. For the official apps, see [rsi.ch/play](https://www.rsi.ch/play).

Some content is only available in Switzerland.

![Home](docs/screenshots/home.jpg)

## Screenshots

| | |
|---|---|
| ![Home with live channels and "Continua a guardare"](docs/screenshots/home-live.jpg) | ![A category page: Serie TV](docs/screenshots/category.jpg) |
| Home: live LA 1 / LA 2 with what's on now, and "Continua a guardare" | A category (Serie TV), with portrait posters for shows |
| ![Programma TV](docs/screenshots/guide.jpg) | ![Detail page](docs/screenshots/detail.jpg) |
| Programma TV: a week back to a week ahead | Detail page: Guarda / Riprendi, and more from the same show |

![Player](docs/screenshots/player.jpg)
*Player overlay: title, progress, quality and remote hints.*

## What's in it

- **Menu on top** (Cerca, Home, Programma TV, A–Z, then RSI's categories): every entry opens its page as soon as the cursor rests on it, no OK needed. Categories are loaded in the background, so switching is instant. Back goes to the menu, then Home, then exits.
- **Home** laid out like rsi.ch/play: the editors' rows and highlights, "Continua a guardare", and LA 1 / LA 2 with what's on now.
- **Categories** (Info, Sport, Film, Serie TV, Kids…) from RSI's own category pages, with portrait posters for shows.
- **Programma TV**: LA 1 and LA 2 from a week back to a week ahead, with descriptions; past programmes can be watched again when RSI has the replay.
- **Detail pages** with description, Guarda / Riprendi, and other episodes.
- **Live channels** with what's on now, what's next, and the day's programme strip.
- **Search** and **A–Z**.
- Plays the highest quality RSI offers for each video, instead of starting low.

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

## How it works

It uses SRG SSR's own open-source pieces:

- [Pillarbox Web](https://github.com/SRGSSR/pillarbox-web) (MIT): SRG SSR's video player, built on [video.js](https://github.com/videojs/video.js) (Apache-2.0). It turns an RSI media URN into the right stream and handles DRM for live channels.
- The SRG SSR Integration Layer (`il.srgssr.ch/integrationlayer/2.0`): the public content API behind RSI Play. The endpoints are the ones used in SRG SSR's open-source [srgdataprovider-apple](https://github.com/SRGSSR/srgdataprovider-apple).

## License

The code in this repository is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): free to use, change and share for any non-commercial purpose; commercial use is not allowed.

The license covers only this project's own code. It does not cover RSI / SRG SSR names, logos or content, nor the third-party packages bundled into the app, which keep their own licenses: the build writes their notices to `app/dist/THIRD-PARTY-NOTICES.txt`, which ships inside the app.
