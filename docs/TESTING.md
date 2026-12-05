# Testing

```bash
npm test            # once
npm run test:watch  # on every save
```

## How a movement test works

The controller is a pure function of its inputs: `player.update(dt, now, input)` reads no clock and no device. So a
test builds a world of boxes, holds and taps keys through a scripted input, and steps a clock at whatever frame rate it
wants (`tests/helpers/sim.ts`):

```ts
world([[-5, 5, -10, -6, 0, 2.0]]);                     // a 2 m ledge ahead
const sim = new Sim(spawn(), new Script().hold("forward"), 120);
sim.until((s) => s.p.pos.z <= -7.2);                    // run at it
sim.input.tap("jump");
sim.until((s) => s.p.mantling);                         // the mantle takes it
sim.until((s) => !s.p.mantling);
expect(sim.p.pos.y).toBeCloseTo(2.0, 4);                // and puts you on top
```

## What the suite proves

| File | Proves |
| --- | --- |
| `ground.test.ts` | the sprint and no more; the same time to each band edge at 30 and 144 fps; the band rates; the stop; the crouch's delay; staying crouched under a ceiling |
| `jump.test.ts` | the apex at 30, 60, 144 and 240 fps; coyote time; jump fatigue; the double jump's height and that it is spent |
| `slide.test.ts` | the boost and its cap; the cooldown from the last entry; the closed form against a 100 kHz integration; the same speed at any frame rate; the break-even slope; the slide jump |
| `mantle.test.ts` | a ledge taken, one refused for headroom, the speed carried; a frame-perfect superglide, a named miss, the mantle boost |
| `climb.test.ts` | a climb over a wall too tall to mantle; the climb's ceiling; a named wall jump |
| `wallrun.test.ts` | a run that holds you up; its duration; the kick away from the wall |
| `zipline.test.ts` | the grab, the ride's speed, the jump off, the end's cap |
| `solidgrid.test.ts` | the grid never misses a box a brute-force scan finds, for 300 rectangles and 200 rays over 4000 random boxes |
| `abilities.test.ts` | DASH's distance, its stop at a wall, its cooldown, its momentum; GRAPPLE's refusal and pull; SLAM's apex and order; LEAP's glide |
| `pads.test.ts` | a roof pad lands you on its roof and holds its column |
| `courses.test.ts` | training's JUMP and DOUBLE JUMP rooms pass with their move and not without; THE RUN's vent takes a slide and not a standing body; training waits on its first room |
| `leaderboard.test.ts` | a finish goes in time order and says where it landed; the board keeps ten; a tie goes below the earlier time |
| `rush.test.ts` | CITY RUSH's route: each gate's jump pad, ridden by the real controller against the full city's 145,029 boxes, lands you inside the gate; the start has room to stand |
| `stats.test.ts` | the career stats add up per frame, keep the top speed, count only landed moves, and list most-landed first |
| `citydata.test.ts` | the city's binary parses to its meta's count; ropes, pads and spawns are inside the play area; every raised pad stands on a box |

## Writing a new one

1. Build only what the test needs with `world([...])`: boxes as `[minX, maxX, minZ, maxZ, base, top, slick?]`.
2. Spawn with `spawn(x, y, z, yaw)`; yaw 0 looks down -z, 180 down +z.
3. Hold keys for the whole run, tap a key for one frame, and step with `run(seconds)` or `until(condition)`.
4. Expect against the config's own numbers (`MOVE.*`, `EXTRA.*`), never against a number typed into the test: when the
   tuning changes, a test written against the table still means what it says.
5. To show a test catches what it is for, put the bug back and watch it fail before trusting it.
