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
| `firstvisit.test.ts` | a first visit honours reduced motion with minimal camera motion; otherwise the defaults |
| `config.test.ts` | every config file meets the shared rules (a _note, notes as strings, numbers finite) and its schema; eight faults a hand-edit could make are each refused |
| `diagnostics.test.ts` | frame-time percentiles (a hitch the average hides), the error log, and redaction of credentials by field name and by look |
| `history.test.ts` | every finish kept in order and cut; the best so far; a typical run as a median; the improvement only from twenty finishes |
| `coach.test.ts` | the coach's report from a run (splits against the best and the finish, moves landed, misses grouped by reason); its brief explains every move name in the controller's source; its reply schema |
| `stats.test.ts` | the career stats add up per frame, keep the top speed, count only landed moves, and list most-landed first |
| `citydata.test.ts` | the city's binary parses to its meta's count; ropes, pads and spawns are inside the play area; every raised pad stands on a box |

## Writing a new one

1. Build only what the test needs with `world([...])`: boxes as `[minX, maxX, minZ, maxZ, base, top, slick?]`.
2. Spawn with `spawn(x, y, z, yaw)`; yaw 0 looks down -z, 180 down +z.
3. Hold keys for the whole run, tap a key for one frame, and step with `run(seconds)` or `until(condition)`.
4. Expect against the config's own numbers (`MOVE.*`, `EXTRA.*`), never against a number typed into the test: when the
   tuning changes, a test written against the table still means what it says.
5. To show a test catches what it is for, put the bug back and watch it fail before trusting it.

## The end-to-end suite

```bash
npm run e2e                      # every section, on its own Vite server
CHROME_ARGS=--use-angle=swiftshader npm run e2e   # drawn in software, as on CI's runners
E2E_ONLY=lab,rush npm run e2e    # only those sections
E2E_URL=http://localhost:5173/ npm run e2e   # against a server already running
```

`tools/e2e.ts` plays the built game in headless Chrome (puppeteer) on real key presses. Each section gets a fresh page
and fresh browser storage, so none leans on another's leftovers.

| Section | What it proves |
| --- | --- |
| `start` | the start screen offers the five places and the Settings, Leaderboards and Stats pages; on the production build, the Content Security Policy refuses an `eval`, an injected inline script and a call to another host |
| `lab` | sprint, slide, jump, double jump, dash and respawn on their keys; the speed trap; the tower's rope; the roof pad |
| `training` | the first rooms pass on their moves; the ability is held back before the DASH room |
| `therun` | the clock starts at the green line, and stops if you walk out mid-run |
| `menu` | a setting applies and is saved; Back returns where you came from; the leaderboards and stats pages |
| `city` | the city downloads, all 145,029 boxes mount, a district drop lands, and it plays |
| `rush` | CITY RUSH run gate to gate, the finish card, the time on its leaderboard and in its history, and the Progress page's chart of it |
| `a11y` | axe-core audits every menu page against WCAG 2.1 A and AA (after first catching a planted nameless button); a system set to reduce motion starts with minimal camera motion |
| `support` | a real uncaught error raises the notice; the diagnostics carry the build, GPU, place, error and frame times, and not a planted API key; F3's overlay |
| `coach` | with Anthropic's API stood in for in the browser: the coach before a race; after one, the report shown, the request sent (model, schema, fallback, the run's splits, the key's header), three tips shown, the same run not asked twice, a refused key explained |
| `lifecycle` | a later choice wins over a city still downloading; the lab's collision and GPU memory unchanged after trips to the city; MOVEMENT LAB leaves a course |

Every wait is a condition polled in the page, never a fixed sleep: CI's browsers draw in software at a fraction of a
desktop's frame rate, and a sleep that passes on a GPU fails there.

## The bug hunt

```bash
npm run hunt                       # every place twice, 20 s each, seed 1
HUNT_SEED=7 HUNT_SECS=60 npm run hunt
HUNT_PLACES=lab,city npm run hunt
```

`tools/hunt.ts` is for the faults nobody thought to write a check for. A seeded random player plays each place while a
watchdog in the page records:

| Fault | Fails the run |
| --- | --- |
| a page error, console error, failed request or HTTP error | yes |
| a position, velocity or view angle that is not a number | yes |
| a body far below the world that was not put back | yes |
| a horizontal speed over 90 m/s (no move reaches it) | yes |
| a frame over 1 s outside a download, on a GPU | yes |
| the second tour ending with more GPU textures or geometries than the first (a leak; each place is drawn whole, culling off, before it is counted, so the count is what is allocated rather than what the random walk happened to look at) | yes |
| a frame over 250 ms | no, a note |
| on the ground, running, and not moved for 8 s (trapped, or a wall) | no, a note |

The report (`shots/hunt/report.md` and `report.json`) lists each fault with its place and count, and what the GPU and
the JS heap held after every visit; a screenshot of each place sits beside it. The same seed plays the same inputs.

## Proving a check

A new check is proven by putting the bug back and watching it fail, then restoring the fix and watching it pass. The
lifecycle checks and the hunt's leak check were each proven this way: a lab rebuilt on every visit takes the textures
from 52 to 90 over two trips, and a city download that ignores a later choice leaves you in the city.

## Performance budgets

```bash
npm run build && npm run budget
```

`tools/budget.ts` measures the build against `tools/budgets.json` (the entry script, the stylesheet, the chunks that
load later, the city's data) and checks the coach's API client and schema library stay out of the entry chunk, each by
a string only it contains. Proven by putting a static import of the coach into the entry: the entry went from 185.6 to
212.2 KB of its 205 and the schema library was found in it, and the check failed on both.
