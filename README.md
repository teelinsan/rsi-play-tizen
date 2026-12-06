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

## Installation

The app isn't in Samsung's app store. You install it on your own TV from a computer, using the TV's Developer Mode. Tested on a 2025 Samsung TV (Tizen 10). It should also work on other Tizen TVs with Chrome 94 or newer, roughly 2022 and later.

You need:

- a Samsung Tizen TV and a computer (macOS, Windows or Linux) on the **same network**;
- [Node.js](https://nodejs.org) 18 or newer, only if you build the app yourself;
- [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) (open source), to sign the app and send it to the TV. Use either its desktop app or its command-line tool, `apps2samsung-cli`, from the [releases page](https://github.com/Apps2Samsung/Apps2Samsung/releases);
- a free Samsung account. Samsung requires apps to be signed for your TV, and Apps2Samsung asks you to sign in once to create that certificate.

### 1. Turn on Developer Mode on the TV

1. Find your computer's IP address on the local network (for example `192.168.1.20`). On macOS it's under System Settings → Wi-Fi → Details; on Windows, run `ipconfig`.
2. On the TV, open **Apps**.
3. With the remote, enter **1 2 3 4 5**. On a remote without number keys, use the on-screen number pad. A Developer Mode window opens.
4. Switch **Developer mode** to **On**, enter your computer's IP as **Host PC IP**, and confirm.
5. Restart the TV: hold the power button until it switches off and on again, or unplug it for a few seconds.

If your computer's IP changes later, update the Host PC IP the same way. Otherwise installing fails with an "IP mismatch" error.

### 2. Get the app

**Download it:** take `RSI-Play.wgt` from the latest release on the [Releases page](https://github.com/teelinsan/rsi-play-tizen/releases), then go to step 3. You don't need Node.js for this.

**Or build it yourself:**

```bash
git clone https://github.com/teelinsan/rsi-play-tizen.git
cd rsi-play-tizen
npm install
npm run wgt
```

This creates `RSI-Play.wgt`, the app package.

### 3. Install it on the TV

Find the TV's IP (TV: Settings → General → Network → Network Status → IP Settings, or run `apps2samsung-cli scan`). Then run:

```bash
apps2samsung-cli install RSI-Play.wgt --tv <TV IP> --launch
```

With the desktop app, choose the local file `RSI-Play.wgt` and your TV instead.

The first time, a browser window asks you to sign in with your Samsung account to create the signing certificate. After that, installing takes a few seconds. The app then appears in the TV's Apps list as **RSI Play**.

To **update**, download the newer release (or pull and rebuild) and repeat step 3: your "Continua a guardare" list and settings are kept. To **remove** it, uninstall it from the TV's Apps list, or run `apps2samsung-cli uninstall RsiTvApp01.RSIPlay --tv <TV IP>`.

### Troubleshooting

- **TV not found / connection refused:** check Developer Mode is on, the Host PC IP is this computer's current IP, and the TV was restarted after changing it. A VPN on the computer can get in the way.
- **Some programmes don't play:** RSI restricts some content to Switzerland.

## Development

`npm run serve` serves `app/` on port 8765 for trying the interface in a browser with the keyboard arrows, Enter and Escape. Live channels need the TV's DRM and won't play in a normal desktop browser.

`tools/get_icon.sh` downloads the official Play RSI icon from rsi.ch into `app/icon-playrsi.png`.

## How it works

It uses SRG SSR's own open-source pieces:

- [Pillarbox Web](https://github.com/SRGSSR/pillarbox-web) (MIT): SRG SSR's video player, built on [video.js](https://github.com/videojs/video.js) (Apache-2.0). It turns an RSI media URN into the right stream and handles DRM for live channels.
- The SRG SSR Integration Layer (`il.srgssr.ch/integrationlayer/2.0`): the public content API behind RSI Play. The endpoints are the ones used in SRG SSR's open-source [srgdataprovider-apple](https://github.com/SRGSSR/srgdataprovider-apple).

## License

The code in this repository is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): free to use, change and share for any non-commercial purpose; commercial use is not allowed.

The license covers only this project's own code. It does not cover RSI / SRG SSR names, logos or content, nor the third-party packages bundled into the app, which keep their own licenses: the build writes their notices to `app/dist/THIRD-PARTY-NOTICES.txt`, which ships inside the app.
