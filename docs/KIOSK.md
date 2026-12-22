# KIOSK — running KESI on an exhibition computer

The exhibition package runs from files. It needs Google Chrome and nothing else: no network, no server, no Node.

## 1. Make the package (on the development computer)

```bash
npm run build:kiosk
```

This writes `dist-kiosk/` (about 11 MB). Copy the whole folder to a USB stick.

| File | What it is |
| --- | --- |
| `KESI.html` | the shell: opens the piece, restarts it when it stops, plays the recording when it cannot run |
| `piece.js` | the piece: its page, script, styles and fonts in one file |
| `recording.mp4` | the recording for the fallback |
| `start-mac.command`, `start-windows.bat` | open Chrome full screen, and open it again if it closes |
| `README.txt`, `font-licenses.txt` | short instructions; the font licences (SIL OFL 1.1) |

## 2. Set up the exhibition computer (no network needed after step 1)

1. Install Google Chrome beforehand. This is the only step that needs a network. An offline installer can be brought on the USB stick.
2. Copy the folder to the computer's own disk (not run from the stick).
3. Start it:
   - **Mac:** double-click `start-mac.command`. If macOS refuses because the file came from another computer: System Settings → Privacy & Security → Open Anyway (on older systems: right-click → Open). Not tested on a second Mac yet.
   - **Windows:** double-click `start-windows.bat`. SmartScreen may ask once: More info → Run anyway.
   - **By hand:** open `KESI.html` in Chrome and go full screen (Mac Ctrl+Cmd+F, Windows F11).
4. Save one image from the finished screen while setting up: macOS may ask once whether Chrome may use the Downloads folder, and a visitor should not meet that question.
5. Turn off: sleep and screen saver, automatic updates, notifications, and (Windows) the touch edge gestures.
6. To start with the computer: Mac, add `start-mac.command` under System Settings → General → Login Items; Windows, put a shortcut to `start-windows.bat` in the folder `shell:startup`.

**To stop:** quit Chrome (Mac Cmd+Q, Windows Alt+F4), then close the script's window within five seconds. A keyboard is needed for this; visitors should not have one.

## 3. What is different with `?kiosk=1`

The package always runs this way. On a website, add `?kiosk=1` to the address (for a look, not for an unattended stand: there is no shell, so a script that never returns is not caught, and if the network is down when the page restarts, the browser's error page stays).

- No Expert panel, no `?debug=1`, no image import, no share sheet, no right-click menu, no page zoom.
- The first screen has two ways in: **Draw your own** (①), and **Use this pattern**, which goes straight to ② with the sample.
- **Finish now** is on screen all through ③. The finished screen opens however the weave ends.
- Saving is on the finished screen only: image (4K), record, video (1080p). The files go to Chrome's download folder on this computer.
- After 80 s without a touch: "Still there?"; after 90 s: the first screen, with everything back at its default. Only the paced weave and an export count as someone being there.
- After 4 hours the piece starts afresh, at a moment when the first screen is showing.

## 4. When something goes wrong

| What happens | What the piece does |
| --- | --- |
| The graphics context is lost | restarts after 3 s |
| Drawing stops (an error in the frame loop) | restarts after about 10 s |
| A script never returns, or the piece's process crashes | the shell restarts it after about 20 s |
| An export stops moving on (the video encoder no longer answers) | restarts after about 40 s |
| The first picture is slow (a weak computer) | waits up to a minute before it counts as a failure |
| Chrome itself closes | the start script opens it again after 5 s |
| 3 restarts within 3 minutes and then another failure, or no WebGL2 | plays the recording, and tries the piece again every 5 minutes |

Not covered: the shell page's own process dying (it does almost nothing, so this is unlikely), and Chrome refusing 3D after repeated graphics resets, which ends in the recording. Quit Chrome for both; the start script opens it again.

Why there is a shell: a page that hangs cannot restart itself. The shell holds the piece in a sandboxed frame, which Chrome runs in a process of its own, so the shell keeps running and notices the silence. (Without the sandbox both hang together; tested in Chrome 161.) Two details matter, both found by testing: the piece is *written into* the frame, not opened from a file, because Chrome puts frames opened from files into one shared process, so after a hang the new one often hung too; and the shell waits 3 s before it opens the new frame, so that the hung process can end.

The recording is the piece's own video export (loom, then off the loom, back-lit and from behind), joined and compressed. To make it again: export both 1080p videos from ③, join them, and save the result as `src/assets/fallback.mp4` with no metadata.

## 5. Test

```bash
npm run build:kiosk && node scripts/kiosk-test.mjs "<path to a Chrome or Chromium binary>"
```

It copies the package to a new folder, opens it in a browser with an empty profile and no network, goes through the quick path by touch, saves all three files, and then causes failures: a lost context, drawing that stops, a script that never returns, a stuck export, a slow start, no WebGL. About a minute.

**Last run:** 2026-12-21, macOS, Chrome for Testing 161 headless: 23 of 23 passed, all scenarios at the same time.

**Still to do by hand, on the real machine:**
- [ ] A computer that has never had the development tools, with the network off: start by the script, go through the piece once.
- [ ] Windows: `start-windows.bat` has not been run.
- [ ] The real touch screen: painting, sliders, dragging the cloth, pinch does not zoom the page.
- [ ] A full day running; look at the memory in the evening.
- [ ] Pull the power, start again.

## 6. To decide

- What happens to the files visitors save. They stay on this computer (a video is about 40 MB); there is no network to send them. Options: leave them, empty the folder every day, or print the record card.
- Whether the video button is worth having on the stand: each file is about 40 MB, and nobody can take it home.
