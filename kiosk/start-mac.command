#!/bin/bash
# Opens the piece full screen in Chrome, keeps the display awake, and opens it
# again if Chrome closes. To stop: quit Chrome (Cmd+Q), then close this window
# within five seconds.
cd "$(dirname "$0")" || exit 1
HERE="$PWD"
for APP in "/Applications/Google Chrome.app" "$HOME/Applications/Google Chrome.app"; do
  [ -x "$APP/Contents/MacOS/Google Chrome" ] && CHROME="$APP/Contents/MacOS/Google Chrome" && break
done
CHROME="${KESI_CHROME:-$CHROME}"
if [ -z "$CHROME" ]; then
  echo "Google Chrome was not found in Applications. Install it first (this needs a network once)."
  read -r -p "Press Return to close."
  exit 1
fi
# Only one at a time: a second Chrome with the same profile would open a new window every few seconds.
LOCK="$HOME/.kesi-kiosk.pid"
if [ -f "$LOCK" ] && ps -p "$(cat "$LOCK")" -o command= 2>/dev/null | grep -q start-mac.command; then
  echo "The piece is already running."
  exit 0
fi
echo $$ > "$LOCK"
caffeinate -d -i -w $$ &
while true; do
  "$CHROME" --kiosk --no-first-run --no-default-browser-check --disable-session-crashed-bubble --hide-crash-restore-bubble --noerrdialogs \
    --disable-pinch --overscroll-history-navigation=0 --autoplay-policy=no-user-gesture-required \
    --disable-background-networking --disable-component-update --disable-features=Translate --enable-features=IsolateSandboxedIframes:grouping/per-document \
    --user-data-dir="$HOME/.kesi-kiosk" "$HERE/KESI.html" >/dev/null 2>&1
  echo "Chrome closed. The piece opens again in 5 seconds; close this window to stop."
  sleep 5
done
