## Tools

Claude Opus 5.5 wrote the first version; Claude Code with Claude Fable 5.2 made it fill any window, added touch controls and the turbo levels, rival levels and slipstream. Headless Chrome driven by Playwright was used to play-test it and to render the cover.

## Concept

A small arcade street race through a city at night: three laps around a circuit of city blocks, three rivals, and a car that wants to go sideways. The feeling it goes for is the rush of holding a slide a little longer than is sensible, then being fired down a dark street with neon and lit windows streaking past.

Everything is made in code. The city is boxes with windows drawn by the shader, the cars are a handful of boxes each, the sound is a few oscillators and some filtered noise. There are no image, model or audio files, so the whole game is two small files.

## Ideas

The city is a grid, so every corner is a right angle. That sounds dull for a racing game, but it is what makes drifting the heart of it: a right angle taken at full speed only works sideways. A rival slows to less than half speed for each corner; a player who slides through keeps most of it.

Things that were added because the first version promised them and did not quite deliver:

- **Turbo levels.** A drift used to pay out one small turbo. Now the slide charges three levels, shown by the colour of the sparks at the rear wheels and a three-part bar. One clean corner is level 1; the higher levels mean keeping the slide going past the exit, close to the walls, and a wall hit throws the charge away.
- **Rivals worth chasing.** They used to be three fixed speeds. Now there is a rival level from 1 to 5 that goes up when you win and down when you come last. Higher levels are faster, and from level 2 the rivals save up boost and spend it on straights.
- **Slipstream.** Sitting right behind a rival raises your top speed, so being behind is a position to attack from.
- **Speed you can see and hear.** Streaks from the edges of the screen, a wider camera angle, a slight rumble and a rush of air under boost, turbo and slipstream.
- **Coaching.** One short line at a time tells a new player how to steer, drift and boost, and each line goes away for good once the player has done it.

Dropped along the way:

- A gas button on touch. Two thumbs are busy enough with steering, drift and boost, so on touch the car accelerates by itself and BRAKE is the exception.
- Tilt steering. The platform turns the picture on some phones but not the sensor axes, and buttons work everywhere.
- A fixed 16:9 picture with black bars. On an upright phone the game was a thin strip. The view now fills the window and the HUD rearranges itself.
- Rivals that drift. Their slow-in, fast-out line is predictable to race against, and the player's drift stays the thing that beats them.

What could come next: a second circuit on the same grid (the route is one list of corners), traffic to weave through, a ghost of your best lap, and rivals that defend their line.

## Game flow

The title screen circles above the city and shows the controls for the input you are using, the rival level and your best times. A tap, click or Enter starts a three-second countdown on the grid, where you start last of four.

A race is three laps. Every corner of the route is a checkpoint marked by four cyan posts; an arrow at the top of the screen and the minimap point at the next one. You steer, hold drift into corners to charge a turbo and fill the boost gauge, let go to fire the turbo, and spend the gauge on straights. Tucking in behind a rival gives a slipstream to get past. If you end up facing a wall, the reset button puts you back at the last checkpoint.

It gets harder from race to race, not within one: winning raises the rival level, up to 5, and finishing last lowers it. The race ends when you cross the line after the third lap. The finish screen shows your place, race time and best lap, whether it was a record, the change in rival level and the standings, with buttons to race again or go back to the title. Best times, the rival level, the sound setting and which coaching lines you have outgrown are kept in `localStorage`.

## Implementation tips

- **The circuit is one list.** `CPS` near the top of `game/game.js` holds the corners as grid crossings, in order. Rivals, the minimap, lap counting and the checkpoint posts all read from it. Change the list to draw a new circuit; keep every leg along a street and the start on a straight.
- **Car physics is a few lines.** `stepCar` splits the velocity into forward and sideways parts. Steering turns the car but not the velocity, so a turn shows up as sideways slip, and grip bleeds the slip away: quickly in normal driving (`k = 10`), slowly in a drift (`k = 3.2`). Those two numbers are the handling. The step runs at 120 Hz whatever the frame rate.
- **Turbo levels count sliding, not time.** `driftT` only runs at full rate while the sideways speed is above a few units, so holding the button on a straight barely charges. The thresholds are `TIER_T`; one clean right angle at full speed is worth about 0.6 seconds.
- **Rival difficulty is two formulas.** `resetCar` sets `skill` from the rival level, and `aiDrive` gives rivals boost at a rate that grows with the level. Rivals brake for a corner from a distance computed from their speed, so they still make the corners when they are made faster.
- **The HUD is drawn in units, not pixels.** `resize` picks a scale so the short side of the window is 375 units (up to 1.5 times larger on big windows), and every position comes from `UW` and `UH`, the window in units with the safe-area insets (notch, home bar) taken off. Full-screen overlays are laid out in a small fixed box that `overlay` scales to fit. This is what lets one layout work on an upright phone, a phone on its side and a desktop window. On touch, the pad takes the bottom corners and the minimap moves up.
- **Buttons live on the canvas.** Each frame, drawing a button also registers its rectangle; pointer events are matched against that list. Each pointer remembers which button it is on, so two thumbs work at once and a thumb can slide from one arrow to the other.
- **Upright phones need a wider lens.** `render` widens the vertical field of view as the window gets narrower, by the square root of the change in shape. Without it an upright phone cannot see into a corner; matching the desktop view exactly stretches the edges too much.
- **Everything moving is one buffer.** Particles, skid marks and checkpoint posts are written into one preallocated array each frame and drawn in one call, so nothing is allocated while racing.
- **Sound starts on the first key or tap** (`initAudio`), as browsers require, and is all oscillators plus one loop of noise.
