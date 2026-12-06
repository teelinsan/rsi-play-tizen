#!/bin/sh
# Downloads the official Play RSI app icon (from rsi.ch/play's web manifest) into app/icon-playrsi.png.
curl -sSfL -o "$(dirname "$0")/../app/icon-playrsi.png" https://www.rsi.ch/play/v3/images/appIcons/rsi/play-rsi_512x512.png
