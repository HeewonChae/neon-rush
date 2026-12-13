# Neon Rush

A small 3D street race through a city at night, for the browser. Three laps around a circuit of city blocks against three rivals. Slide through the corners to charge a turbo and fill the boost gauge, tuck in behind a rival for a slipstream, and finish first to raise the rivals' level. Plain WebGL and JavaScript with no dependencies and no build step; playable with a keyboard or by touch.

## How to play

| Keyboard | Touch | What it does |
|---|---|---|
| W / ↑ | automatic | Accelerate |
| S / ↓ | BRAKE | Brake, then reverse |
| A D / ← → | ◀ ▶ | Steer |
| Space | DRIFT | Drift while steering |
| Shift | BOOST | Spend the boost gauge |
| R | ↺ button | Back to the last checkpoint |
| P or Esc | ⏸ button | Pause (sound and quit are on the pause screen) |
| M | speaker button | Sound on or off |

- Every corner of the circuit is a checkpoint, marked by four cyan posts. The arrow at the top of the screen and the minimap point at the next one.
- Hold drift while steering into a corner. The longer the car slides, the higher the turbo level (cyan, orange, pink sparks at the rear wheels); letting go fires the turbo. Hitting a wall loses the charge.
- Drifting also fills the boost gauge. Spend it on the straights.
- Driving close behind a rival gives a slipstream: a higher top speed for as long as you stay tucked in.
- Finishing 1st raises the rival level (1 to 5): rivals get faster and start to boost. Finishing last lowers it.

The best race time, best lap, rival level and sound setting are kept in the browser's `localStorage`.

## Run it locally

Serve the `game/` folder and open the address in a browser:

```
cd game
python3 -m http.server 8000 --bind 127.0.0.1
```

## Files

| Path | What it is |
|---|---|
| `game/` | The game: `index.html` and `game.js` (renderer, physics, rivals, HUD, sound). No build step, no outside requests |
| `media/` | The cover image (`cover.png`, 1280×720) and a preview video (`neon-rush-gameplay.mp4`) |
| `RECIPE.md` | How the game was made |

## Forkomos

This game is made for [Forkomos](http://heeon-macbookair.tail19d071.ts.net:3100/), a place to publish browser games made with AI tools, play them, and fork them. It follows the layout of the [Forkomos starter template](https://github.com/HeewonChae/forkomos-starter), and the [creator docs](http://heeon-macbookair.tail19d071.ts.net:3100/docs) explain how to publish your own.

Code and art are released under the GPL-3.0 license (see `LICENSE`).
