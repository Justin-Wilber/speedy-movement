# Speedy Movement

![CI](https://github.com/Justin-Wilber/speedy-movement/actions/workflows/ci.yml/badge.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![three.js](https://img.shields.io/badge/three.js-r170-black)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

![Speedy Movement](docs/images/hero.jpg)

**A first-person movement sandbox that runs in the browser.** Learn the moves in Training, race THE RUN, chase
checkpoints over the roofs in CITY RUSH, and free-roam a 300-metre neon city.
There is nothing to fight and nothing to collect: the movement is the game.

It is built from scratch in TypeScript on three.js, with no game engine. The movement model is a physics controller
with every number in one config table, measured against published frame-by-frame data from Source-family movement and
then tuned into its own faster profile, and it is covered by a headless test suite that drives the real controller at
30, 60 and 144 frames a second.

**At a glance**

- **A complete movement kit:** sprint, slide, mantle, wall climb and wallbounce, wall run, double jump, tap-strafe,
  superglide, zip lines, jump pads, and four abilities (DASH, GRAPPLE, LEAP, SLAM).
- **Three timed races with leaderboards:** guided Training, the THE RUN time trial and CITY RUSH, a checkpoint race
  over the city's roofs. Each keeps a top-ten leaderboard of your fastest finishes, with ranks from S to C, live splits
  against your best, and a ghost of your best run to race.
- **Career stats:** distance run, time in the air, top speed, and a count of every named move you have landed.
- **A movement lab** of practice stations with a speed trap and a frame-by-frame superglide trainer, and **a 300 m city**
  of 145,000 surfaces to free-roam.
- **Engineering you can check:** strict TypeScript, no engine, frame-rate-exact physics, 67 automated tests and CI on
  every push.

> Want to see the full, enhanced version running without installing anything? Ask Justin W.

> Claude Code wrote all of the code, under my direction: I set the goals, the rules and the bar, reviewed every
> change, and measured the results. How that worked in practice,
> and the guardrails that kept it honest, is in [docs/AI_WORKFLOW.md](docs/AI_WORKFLOW.md).

---

## Contents

- [Play it](#play-it)
- [Controls](#controls)
- [What you can do](#what-you-can-do)
- [The places](#the-places)
- [How it works](#how-it-works)
- [Testing](#testing)
- [Project layout](#project-layout)
- [Documentation](#documentation)
- [Licence](#licence)

## Play it

### Run it locally, step by step

You need three things installed. Check each in a terminal (PowerShell, Terminal or any shell):

| Tool | Version | Check | Get it |
| --- | --- | --- | --- |
| Git | any recent | `git --version` | https://git-scm.com/downloads |
| Node.js | 20 or newer (LTS) | `node --version` | https://nodejs.org (the LTS installer includes npm) |
| npm | 10 or newer | `npm --version` | comes with Node.js |

And a desktop browser with WebGL2: Chrome, Edge or Firefox. Chrome is the smoothest, as it delivers raw mouse input.

**1. Get the code**

```bash
git clone https://github.com/Justin-Wilber/speedy-movement.git
cd speedy-movement
```

**2. Install the dependencies** (three.js, Vite, TypeScript, Vitest; about a minute, nothing global)

```bash
npm install
```

**3. Start the game**

```bash
npm run dev
```

Vite prints a local address, `http://localhost:5173/`. Open it in your browser.

**4. Play**

Click a card on the start screen (Training is the place to begin). The game takes the mouse; press **Esc** to get it
back and open the menu.
the start screen and in the Esc menu, and are kept in your browser.

**5. Check it** (optional: what CI runs on every push)

```bash
npm run typecheck   # the TypeScript compiler in strict mode, no output means no errors
npm test            # the headless test suite: 67 tests, every one should pass
npm run build       # a production build in dist/
npm run preview     # serve that build at http://localhost:4173/
```

**If something goes wrong**

- `npm install` fails on an old Node: run `node --version`; anything under 20, install the current LTS and try again.
- Port 5173 is taken: `npm run dev -- --port 5180`, then open `http://localhost:5180/`.
- A black screen: the browser has WebGL turned off or blocked; try Chrome, and check `chrome://gpu` says WebGL2 is
  hardware accelerated.
- The mouse is not captured: click inside the page once more; browsers only allow the pointer lock after a click, and
  not within a second of pressing Esc.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | the game on a local dev server, reloading on save |
| `npm run build` | type-check, then a static production build in `dist/` |
| `npm run preview` | serve the production build |
| `npm test` | the test suite (Vitest) |
| `npm run typecheck` | the TypeScript compiler, no output |
| `npm run city:stats` | numbers about the city's layout, read off its baked data |

## Controls

| Key | Action |
| --- | --- |
| W A S D | move (always a sprint by default; see Settings) |
| Space / wheel up | jump; again in the air for the double jump |
| Ctrl / C | crouch; at speed, slide |
| E | grab a zip line or rope |
| F / Q | use your ability |
| R | back to the start (of the course you are in) |
| M | the city's districts, to drop into |
| / | show or hide the key list |
| Esc | menu and settings |

Scroll down is bound to forward as well: each notch is one press, which is how a scroll-wheel tap-strafe works.

**Controller:** left stick move, right stick look, A jump, B crouch, X grab, LB ability, Y restart, Start menu. The
prompts on screen follow the device in your hands and show Xbox or PlayStation names.
Every key can be rebound in Settings, Controls.

## What you can do

### The moves

| Move | How | What the model does |
| --- | --- | --- |
| Sprint | move | ground speed accelerates in three bands by speed (not stance), integrated through the band edges inside a frame so it is identical at any frame rate |
| Jump | Space | trapezoidal gravity makes the apex exact at any frame rate; coyote time; jump fatigue after a landing; a hop penalty above sprint speed |
| Slide | crouch at speed | an instant boost capped at a top speed, once per cooldown; friction in closed form; steerable; gravity along slopes both ways |
| Mantle | jump at a ledge | four durations by height, on an eased path, carrying some of your speed over the top |
| Wall climb | run or jump at a wall and hold forward | a climb space measured from where you left the ground and an attach offset; leave it with a jump |
| Wallbounce | jump off a climb low on the wall | three zones by height: a mini-bounce, a wallbounce (more height the lower you are), a plain push |
| Superglide | jump, then crouch exactly one frame later, at the end of a mantle | a slide boost and a jump at once, in the air where no friction takes it back. A trainer times your presses |
| Lurch (tap-strafe) | press a direction just after a jump | redirects your velocity: small angles cost almost nothing, wide ones cost speed |
| Double jump | jump in the air | replaces the fall with a fresh jump, once until the ground, a wall or a rope gives it back |
| Wall run | jump along a wall and hold forward | holds your height, carries speed from wall to wall round inside corners, up to 3 s; jump to kick off where you look |
| Zip lines and ropes | E in reach | ride where you look; leave by a jump, a crouch or the end; three grabs in the air before you land |
| Jump pads | step on one | up the pad's column, then carried over the roof's edge onto it |

Every move names itself as you do it: the feed on the right says SUPERGLIDE, WALLBOUNCE or LURCH, and when something does
not happen it says why (`NO WALL: look at it (52 deg off, 45 max)`, `SUPERGLIDE MISS: crouch 3 frames after jump`).

### Abilities

One equipped at a time (Settings, Movement), on F, Q or LB, each with a cooldown:

| Ability | What it does |
| --- | --- |
| DASH | a 26 m blink the way you look, up and down too, to the farthest spot a body fits; your momentum kept |
| GRAPPLE | a line to the first surface within 35 m; it pulls you there |
| LEAP | straight up 16 m, then a glide: look level to travel, look down to dive |
| SLAM | up 30 m, a moment's hang, then straight down hard, with a ring on the floor showing where you will land |

An ability that cannot go off where you are (DASH with no room, GRAPPLE with nothing in reach) does not spend its
cooldown. Settings has a practice switch with no cooldowns.

## The places

### Training

![Training](docs/images/training.jpg)

Nine rooms, each teaching one move, and each door opening only once you have done the move the room asks for: MOVE,
JUMP, DOUBLE JUMP, MANTLE, WALL RUN, DASH, HIGH GROUND, CLIMB and SUPERGLIDE (with an optional bridge for anyone who
cannot time it yet). A marker shows where to go, a room you are stuck in tells you what to change, and holding interact
skips it. Every room's geometry was sized against the controller's measured reach so that the room's move passes it
and the move before it does not, and the tests prove it.

Training is timed. Finish every room without skipping one and your time goes onto the **Training leaderboard**, so the
second run through is a race against the first.

### The Movement Lab

![The Movement Lab](docs/images/lab.jpg)

A walled yard of stations, each a move to practise: a speed strip with distance marks and a speed trap, a slide ramp
at the angle a slide gains speed on, superglide ledges, a tower with a rope up its face and a zip line down the yard, a roof pad, climb blocks of 2, 4 and 8 m, a long wall to wall run along, gap decks a storey up and a tall wall marked with the
wallbounce's window.

### THE RUN

![THE RUN](docs/images/therun.jpg)

A time trial, nine rooms out and back: jump a low wall, slide a vent too low to stand in, climb a wall no jump tops,
double jump a gap, wall run a pit, superglide a gap (or climb out of it the slow way), slalom the pillars, take the high
ground, and sprint for the gold line.

Every run is timed to the hundredth with live splits per room against your best. The finish card gives your time, your
rank (S to C) and where the run landed on the **leaderboard**: each course keeps its ten fastest finishes with the rank
and date of each, and the Leaderboards page on the start screen lists them all. Your best run comes back as a ghost to
race next time.

![The leaderboards](docs/images/leaderboards.jpg)

### The City

![The City](docs/images/city.jpg)

A dense, vertical city about 300 m square: a 144 m central tower, decks and bridges round it, nine districts of roofs,
stairs, fire escapes and alleys, 13 ropes and lifts and 49 jump pads. Free roam, drop into any district from the menu,
and the district's name comes up as you cross into it.

The city's layout was made with a licensed commercial art kit that this repository does not redistribute. What ships
is the layout's collision: 145,029 boxes, exactly what you stand on, climb and run along. The game draws the city as
those boxes, a night graybox with a metre grid on every face and the top edge of every ledge lit in its district's
colour, so every ledge a mantle or a wall run could take reads from across the street.

![A street in the city](docs/images/city-street.jpg)

### CITY RUSH

![CITY RUSH](docs/images/rush.jpg)

A checkpoint race round the whole city. Six gates sit on roofs on every side of it, and the race is a loop: out from a
street, through all six in order, and back to where you began. The next gate glows amber with a light column over it,
the HUD's marker points at it from anywhere (held to the screen's edge when it is behind you), taken gates turn green,
and a fall out of the world puts you back on the last gate with the clock still running. It has the same splits,
ranks, leaderboard and ghost as THE RUN.

The route is **measured, not placed**. A command-line tool (`tools/rush-route.ts`) loads the city's 145,029 collision
boxes, stands the real movement controller on each of the 49 jump pads in turn, lets each pad throw it, and records
where it comes down. Of the 49, 41 land somewhere higher than they start; the tool keeps the highest landing in each
sixth of the compass and makes those the gates, so every gate is reachable by construction: ride its pad and you land
in it. A test rides each pad again on every push, so a change to the city or the movement that broke the route would
fail CI before anyone played it.

### Your stats

The Stats page (start screen and pause menu) keeps your career in this browser: distance covered, time played, time in
the air and its share, your top speed, and how many of each named move you have landed (superglides, wallbounces,
slide jumps, wall runs and the rest; a miss or a penalty does not count). It saves every few seconds and when you
leave, and a private window or blocked site data costs the stats, never the game.

## How it works

### The stack

TypeScript (strict) and three.js r170, bundled by Vite. No game engine, no physics library, no runtime dependency but
three.js. Tests run in Node with Vitest against the same modules the page uses.

### The controller

`src/core/player.ts` is one class with one public step: `update(dt, now, input)`. It takes its time and its input as
arguments and reads nothing else, which is what lets the tests drive it frame by frame at any frame rate. Inside, it is
a state machine over ground, air, slide, mantle, climb, zip line and wall run, with collision against axis-aligned
boxes resolved one axis at a time.

A few decisions carry most of the feel, and each is written up in [docs/adr](docs/adr) with the measurement that
forced it:

- **One table of numbers.** Every value is in `src/config/movement.json` in Source units (1 hu = 1 inch), converted to
  metres once in `src/core/movement.ts`. No movement number is typed anywhere else.
- **Frame-rate independence by construction.** Gravity is integrated trapezoidally, which is exact under constant
  acceleration, so a jump's apex is the same at 30 fps as at 240. Ground acceleration is integrated through its band
  edges inside the frame. The slide's speed-dependent friction is solved in closed form instead of stepped (stepping it
  left a slide 10.6 cm further and 2.1 hu/s faster at 30 fps than at 144).
- **Collision that cannot be outrun.** A move longer than the body's radius is tested along its way, a radius at a
  time, so a 0.1 s hitch at a sprint cannot carry the body through a thin wall. A body found inside something is
  pushed to the nearest free spot found three faces deep, never further than a throw.
- **A uniform grid** under the collision list (8 m cells, a per-query stamp to hand each box back once), so a step
  queries the dozen boxes near it rather than the city's 145,000.
- **Tech that names itself.** The controller reports every named move and every near miss through one callback, with
  the reason. The HUD's feed, the superglide trainer and the audio all listen to it.

### The city

The city's boxes ship as a 3.5 MB binary (`public/city/solids.bin`: a magic number, a count, then six float32s a
box), which is already the array the game wants: no parse. It is drawn as one instanced unit cube
in 48 m chunks the frustum can drop,
with a shader that draws the metre grid in world space and lights each box's top edges in its district's colour,
measured in metres from the instance's own scale so a kerb and a tower get the same line.

### Rendering and feel

A gradient sky dome with its sun or moon, filmic tone mapping, soft shadows
and a bloom pass tuned to catch only what is lit past white. The camera leans into a slide, into the way you steer in the air
and away from a wall you run; it bobs with the stride and dips and rolls on a landing. None of it moves the aim.
The sound is synthesised in the browser with the Web Audio API (footsteps on the stride, the slide's hiss, wind that
rises with speed, the rope's whir), so the game ships no audio files.

## Testing

```bash
npm test
```

The suite drives the real controller headlessly through a scripted input and a fixed-rate clock
(`tests/helpers/sim.ts`). It checks the model against its own numbers: the time to each acceleration band, the stop,
the crouch, the jump's apex at four frame rates, the slide's boost, cooldown and closed-form friction against a 100 kHz
integration, the mantle and its refusals, a frame-perfect superglide and its named misses, the climb's reach and its zones, the wall run, zip line rides, and the collision grid against brute force on thousands of random boxes and rays.
The courses are proved on their real geometry: a jump gets onto training's JUMP ledge and one jump does not get onto
its DOUBLE JUMP ledge while two do; standing does not fit through THE RUN's vent and a slide does; each of CITY RUSH's jump pads, ridden against the full
city, lands inside its gate.
GitHub Actions type-checks, tests and builds every push.
More in [docs/TESTING.md](docs/TESTING.md).

## Project layout

```
src/
  core/        the controller, its numbers, collision, zip lines, jump pads
  input/       keyboard and mouse (pointer lock, raw input), controller
  abilities/   the ability slot and cooldown, and what each ability does
  world/       the sky, the shared look, the lab, the courses, the city
  game/        the frame loop, the camera's feel, ability effects, the ghost
  render/      the renderer and its bloom
  audio/       the synthesised sound
  ui/          the HUD, the menus, the settings, the superglide trainer
  config/      every gameplay number, each file with a _note saying why
public/city/   the city's baked layout
tests/         the headless suite
tools/         command-line tools
docs/          architecture, the movement model, testing, decisions, the roadmap and the devlog
```

## Documentation

- [docs/MOVEMENT.md](docs/MOVEMENT.md): the movement model, move by move, with its numbers
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit, and the frame in order
- [docs/TESTING.md](docs/TESTING.md): what the tests prove and how to add one
- [docs/AI_WORKFLOW.md](docs/AI_WORKFLOW.md): how this was built with AI, and what kept it honest
- [docs/ROADMAP.md](docs/ROADMAP.md): every milestone, dated
- [docs/adr](docs/adr): the decisions, each with its reason
- [docs/devlog](docs/devlog): the working diary
- [CHANGELOG.md](CHANGELOG.md)

## Licence

MIT, see [LICENSE](LICENSE). Fonts (Rajdhani, Inter) are loaded from Google Fonts under the SIL Open Font Licence.

---

**There is more.** This repository is the movement on its own. A private, enhanced version goes much further than
movement, and it runs in a browser with nothing to install. Ask Justin W for a look.
