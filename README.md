# Desk Cat

A tiny pixel-art tabby who lives along the bottom of your Mac screen, just above the Dock.
She idles, naps and wanders, nudges you to take breaks in Work mode, and pushes out a
water bowl every hour. Animation only: no sounds, no notifications.

## Run it from source

Needs Node.js 18 or newer.

```sh
cd "desk-cat"
npm install
npm start
```

A paw appears in the menu bar. Click it for the menu. To try the nudges quickly,
start with minutes shortened to seconds:

```sh
DESKCAT_FAST=1 npm start
```

Fast mode only works when running from source; the packaged app always uses real minutes.

To run the automated check (uses its own settings folder, saves pixel captures to `test-shots/`):

```sh
DESKCAT_FAST=1 TEST_MODE=chill npx electron tools/test-harness.js
DESKCAT_FAST=1 TEST_MODE=work npx electron tools/test-harness.js
```

## Build the .app

```sh
npm run dist
```

The app is written to `dist/mac-arm64/Desk Cat.app`. Drag it into your Applications folder.
It's signed ad hoc (no Apple developer account), so the first time, right click it and
choose Open, then Open again.

## Using her

- **Chill mode** (default): she idles (sits, loafs, sleeps, short walks) and reminds you to drink water.
- **Work mode**: 25 min focus, 5 min break, and a 15 min break after every 4th focus round.
  During focus she only sleeps or loafs.
  - Break time: she walks to the middle of the screen, stretches and paws at the glass. Click her to start the break; she rolls on her back and plays.
  - Break over: she walks back to her spot and sits up. Click her to start the next focus round.
- **Water** (both modes, every 60 min): she pushes out a bowl and sits by it until you click her.
- **Drag** her left or right to give her a new spot. Clicks pass through everything except her.
- **Menu bar paw**: mode and time left, Work/Chill switch, Pause, Settings (focus, break, long
  break, water interval), Launch at login, Quit. Settings are saved between launches.

Timers use the real clock, so they stay correct after your Mac sleeps and wakes.

## Project layout

```
src/main.js       window, menu bar, timers, settings
src/preload.js    safe bridge between main and the page
src/renderer.js   draws her and runs her behaviour
src/sprites.js    every sprite frame, drawn in code on a 32x32 grid
tools/preview.js  writes preview-sheet.png with every frame (npm run preview)
tools/make-icons.js  menu bar paw + app icon
tools/test-harness.js  drives the real app: captures, clicks, drags
```
