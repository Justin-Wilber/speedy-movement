# Architecture

Speedy Movement is a static web page: one HTML file, one bundled script, the city's data in `public/`. There is no
server and no game engine; three.js draws, and everything else is this repository's own TypeScript.

## The modules and who depends on whom

```
main.ts ──> game/game.ts  (the frame loop and the glue)
              ├── core/        the controller and the world's collision        (no DOM, no rendering)
              │     player.ts ── movement.ts ── config/movement.json
              │     solids.ts, solidgrid.ts, floors.ts, traversal.ts, pads.ts, raycast.ts
              ├── input/       keyboard, mouse, controller                       (DOM events only)
              ├── abilities/   the slot and cooldown; the runtime that moves the body
              ├── world/       the places: sky, shared look, lab, courses, city (three.js scene graphs + colliders)
              ├── render/      the WebGL renderer and the bloom pass
              ├── audio/       synthesised sound (Web Audio)
              └── ui/          the HUD (2D canvas), menus and settings (DOM)
```

The rule that keeps it testable: **`core/` imports nothing from the page.** The controller, the collision, the pads and
the abilities' runtime run in Node exactly as in the browser, so the tests drive the real thing.

## One frame, in order

`Game.frame` (src/game/game.ts) runs once per `requestAnimationFrame`:

1. **Clock.** `dt` is the real frame time, clamped to 0.1 s (a hitch is one long frame, not a leap across the map). The
   game clock `now` advances by it. Nothing downstream reads the wall clock.
2. **Input.** The controller pad is polled; mouse counts are turned into degrees (`degPerCount` from the cm/360 setting)
   and the pad's look stick into degrees a second.
3. **The body.** `player.update(dt, now, input)`: the whole movement model, collision included.
4. **What the body touched.** Jump pads (`stepPads`), the ability key and anything in flight (`AbilityRuntime.step`), the
   place's own update (the lab's speed trap, a course's doors, clock and steps), falling out of the world.
5. **The camera.** `CameraFeel.apply`: the eye, the look, and the feel on top (bob, leans, landing, lurch, the slide's FOV).
6. **Everything else.** The superglide trainer, the audio, the HUD drawn from a plain `HudState` object.
7. **Draw**, then `input.endFrame()` clears this frame's presses.

## Places and regions

A `Region` (src/world/region.ts) is one place the player can be: its scene graph, its bounds, its spawn, its look and its
pads. Only one is in the world at a time: entering one puts its boxes into the shared collision list (`WORLD_SOLIDS`),
its ropes into `ZIPLINES` and its sunken floors into `FLOORS`; leaving one clears them. The controller never knows which
place it is in. The lab is rebuilt on entry (a few hundred boxes, milliseconds); the city builds its 145,000 `Solid`
objects once and pushes the same ones back on each visit.

## Data

- **Gameplay numbers** live in `src/config/*.json`, each file with a `_note` saying what the numbers mean and why they
  are what they are. Code reads them; no gameplay number is a literal in code.
- **The city** is `public/city/solids.bin` (a magic number, a count, six float32 per box) and `public/city/city.json`
  (floors, ropes, pads, districts, spawns, signs). Fetched with progress when you first go there.
- **The player's data** (settings, best times, each course's top-ten leaderboard, the best run's ghost) is in `localStorage`, every access guarded: a private
  window or blocked storage runs on the defaults.

## Rendering

One `WebGLRenderer` with ACES filmic tone mapping and PCF soft shadows from one directional light, optionally through an
`EffectComposer` with an `UnrealBloomPass` (threshold high, so only what is lit past white blooms). Every surface uses
`MeshStandardMaterial` with a world-space grid added in its shader (`addGrid` in src/world/geo.ts): world space rather
than UVs, so a box of any size has lines a metre apart. Materials are cached per colour; a caller that changes one
clones it first.

The city is a unit cube instanced 145,000 times in 48 m chunks (one draw each, frustum-culled), with a second instanced
attribute carrying each box's edge colour, and a shader that finds the box's top edges from the pixel's position in its
cube and the instance's scale, so a lit edge is the same width in metres on a kerb and on a tower.

## Performance notes

- Collision queries go through a uniform 8 m grid that rebuilds itself when the list changes and de-duplicates with a
  per-query stamp written on the box (a `WeakMap` cost three times as much per query).
- The controller allocates nothing per frame on its hot paths: its scratch vectors and quaternions are reused.
- Rays (DASH, GRAPPLE, the slam ring) walk the grid's cells along the ray (Amanatides and Woo), not the ray's bounding box.
