# Speedy Movement

![CI](https://github.com/Justin-Wilber/speedy-movement/actions/workflows/ci.yml/badge.svg)
![CodeQL](https://github.com/Justin-Wilber/speedy-movement/actions/workflows/codeql.yml/badge.svg)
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
- **Career stats and a progress dashboard:** distance, air time, top speed and every named move landed, and every
  finish on each race charted with your best-so-far line and how much faster you are than when you started.
- **An AI coach:** finish a race and Claude reads it (your splits against your best, every move you landed, every miss
  with its cause) and gives back three tips tied to the rooms and gates where you lost time.
- **A movement lab** of practice stations with a speed trap and a frame-by-frame superglide trainer, and **a 300 m city**
  of 145,000 surfaces to free-roam.
- **Engineering you can check:** strict TypeScript, no engine, frame-rate-exact physics, and automated testing on
  every push: unit tests of the physics, an end-to-end suite that plays the production build in a real browser, and an
  automated bug hunt that plays every place looking for faults nobody wrote a check for.
- **Run like a product:** a Content Security Policy proven in force by the tests, CodeQL scanning, Dependabot and a
  dependency audit; an automated WCAG 2.1 AA audit of every menu page; every config file checked against a schema;
  performance budgets on what a player downloads; and,
  for when something breaks, an error notice with a copyable, redacted diagnostics report and an F3 performance overlay.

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
npm test            # the unit tests: every one should pass
npm run e2e         # the game played in headless Chrome, section by section: every check should say PASS
npm run hunt        # the automated bug hunt: should end with "no faults" (report in shots/hunt/report.md)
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
| `npm test` | the unit tests (Vitest) |
| `npm run e2e` | the end-to-end suite: the game played in headless Chrome; `E2E_ONLY=lab,rush` for some sections, `E2E_SERVE=build` against the production build |
| `npm run hunt` | the automated bug hunt: a seeded random player and a watchdog; `HUNT_SEED`, `HUNT_SECS` |
| `npm run verify` | everything before a release: type-check, unit tests and the end-to-end suite |
| `npm run budget` | after a build: what a player downloads, against the budgets in `tools/budgets.json` |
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
| F3 | performance overlay: frame-time percentiles, draw calls, GPU and JS memory |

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

### Progress

![Progress](docs/images/progress.jpg)

The leaderboard says what your best is; the **PROGRESS** page says whether you are getting better. Every finish on
each race is kept, and each race gets four numbers (attempts, best, a typical run now, and how much faster that is
than your first ten) and a chart of every attempt with your best-so-far line over it.

### The AI coach

Finish THE RUN or CITY RUSH and open **COACH** (start screen or pause menu). The page shows the run it is about to
send, word for word, and a box for your Anthropic API key. Ask, and a few seconds later three tips come back, each
naming the room or gate it is about, what to change, why that is faster, and where in the game to practise it.

It works because the game already knows a lot about your run. The movement controller names every move it sees and,
for a miss, says exactly why it failed ("crouch 3 frames after jump (needs exactly 1)", "jumped too early: wait
0.2 s"), and the courses keep a split at every room or gate against your best. The coach sends that evidence, not a
description of it, and the model is told to rest every tip on something in it.

## How it works

### The stack

TypeScript (strict) and three.js r170, bundled by Vite. No game engine and no physics library: three.js is the only
library in the first download. The AI coach's two (Anthropic's SDK and Zod) load only when the coach is asked, and a
CI budget keeps them out of the first download. Tests run in Node with Vitest against the same modules the page uses.

How the running game fits together:

```mermaid
flowchart LR
  subgraph Browser["The page (static, no server)"]
    Input["Input<br/>keyboard, mouse, controller"] --> Player["Player controller<br/>pure update(dt, input)"]
    Player <--> Grid["Collision grid<br/>145,029 boxes"]
    Player --> Places["Places<br/>Lab, City"]
    Places --> Races["Races<br/>Training, THE RUN, CITY RUSH"]
    Races --> Records["Leaderboards, history,<br/>ghosts, career stats"]
    Player --> View["Renderer, HUD, audio"]
    Errors["Error log and<br/>frame-time stats"] --> Report["Redacted diagnostics"]
    Records --> Coach["AI coach"]
  end
  Records <--> Storage[("localStorage")]
  Coach -- "the player's own key,<br/>on request only" --> API["Anthropic API"]
```

How a change reaches `main`:

```mermaid
flowchart LR
  Push["push or<br/>pull request"] --> Check["Audit, type-check,<br/>unit tests, build,<br/>performance budgets"]
  Check --> E2E["End-to-end on the<br/>production build:<br/>CSP, flows, coach,<br/>diagnostics, WCAG audit"]
  Check --> Hunt["Bug hunt:<br/>seeded random play,<br/>watchdog, leak check"]
  Push --> CodeQL["CodeQL<br/>security scan"]
  Bot["Dependabot<br/>(weekly)"] --> Push
```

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

### The AI coach

The coach is a small, production-shaped LLM integration, built the way one would be in a business application:

- **Structured data in.** The run goes as a typed JSON report (`src/coach/report.ts`): the time, each split with its
  difference from the best, moves landed by count, misses grouped by the controller's own reason, and a short career
  summary so the advice fits a beginner or a veteran. A system prompt explains the game's moves and how to read the
  report; it never changes between requests, so it is marked for prompt caching.
- **A schema, not parsing, out.** The reply is constrained by structured outputs to a Zod schema (a summary, then tips
  of title, place, detail and drill), and the SDK validates it, so the page never scrapes JSON out of prose.
- **Bring your own key.** There is no server here to hold a secret, and a key in a static page is a key for everyone,
  so the player pastes their own. It is kept only in their browser and sent only to Anthropic's API.
- **Every failure has a sentence.** A refused key, a rate limit, a timeout, no network, a declined request and a
  malformed reply each get their own message telling the player what to do; transient failures retry first.
- **Nothing on the hot path.** The SDK and the schema library load on the first question, so the game's bundle does
  not carry them, and the answer for a run is kept, so asking twice costs one request.
- **Tested without a key.** A unit test holds the system prompt to the controller's source: every move name the
  controller can report must be explained in the prompt, so a new move cannot reach the coach unexplained (it caught
  one, ZIP CROUCH, on its first run). The end-to-end suite stands in for the API inside the browser: it checks the
  request the page really sends (model, schema, fallback, the run's splits, where the key goes), returns a reply, and
  then a 401, and checks what the player sees for each.

### Security

The page is static, with no server and no accounts; everything it keeps stays in the player's browser.
[SECURITY.md](SECURITY.md) lists what is kept, what is sent where, and how to report a problem.

- **Content Security Policy** on the shipped page: scripts only from the page's own origin, no `eval`, no inline
  script, network calls only to its own files and Anthropic's API. The end-to-end suite runs against the production
  build and proves the policy is in force: it tries an `eval`, an injected inline script and a call to another host,
  and the browser must refuse each.
- **No HTML from data:** every element of the menus is built with `textContent`; nothing stored or returned by the API
  is ever parsed as HTML.
- **Supply chain:** CI fails on any known high or critical advisory in the shipped packages, Dependabot proposes
  updates weekly, and GitHub CodeQL scans the code on every push.

### Accessibility

Every menu page (start, settings, leaderboards, progress, stats, coach, pause) is audited by axe-core against WCAG 2.1
A and AA in the end-to-end suite on every push, and a serious or critical violation fails the build. The audit first
has to catch a fault planted for it, so a passing audit means something. The menus are native buttons and inputs,
usable by keyboard with a visible focus ring, and a system set to reduce motion starts the game with the camera's
bob, roll and kick at their minimum.

### Config contracts

Every number the game plays by lives in `src/config/*.json`, and a typo there would compile, load, and play wrong. So
each file has a contract (`src/config/schemas.ts`, Zod) with its invariants (crouching lower than standing, no key on
two actions, rank times rising, every number finite), checked on every push with the file, field and reason named on
failure. Each contract is proven by eight faults a hand-edit could make, each of which it must refuse. The schemas are
for the tests only: the game's bundle does not carry them.

### Supportability

When something goes wrong, the player gets a notice instead of a silent failure: what happened, that the game may
carry on, and **COPY DIAGNOSTICS**. The report is what a developer needs first: version and commit, browser and GPU,
settings, where the player was, the recent errors with their stacks, GPU memory, and frame times as percentiles
(an average hides the hitches a player feels). It is redacted before it leaves: a credential is removed by its field's
name at any depth and by its look anywhere, so an API key quoted inside an error message never appears. **F3** shows a
live performance overlay with the same numbers.

### Performance budgets

After every CI build, `tools/budget.ts` measures what a player downloads against `tools/budgets.json`: the entry
script that stands between opening the page and the start screen, the stylesheet, the code that loads later, and the
city's data. It also checks that the coach's API client and schema library stay out of the first download; a single
careless static import would add about 27 KB compressed to every first visit, and the check was proven against exactly
that mistake.

### Rendering and feel

A gradient sky dome with its sun or moon, filmic tone mapping, soft shadows
and a bloom pass tuned to catch only what is lit past white. The camera leans into a slide, into the way you steer in the air
and away from a wall you run; it bobs with the stride and dips and rolls on a landing. None of it moves the aim.
The sound is synthesised in the browser with the Web Audio API (footsteps on the stride, the slide's hiss, wind that
rises with speed, the rope's whir), so the game ships no audio files.

## Testing

Three layers, all automated and all run by GitHub Actions on every push, each writing its results to the run's
summary page:

```bash
npm test          # unit: the physics and the courses, headless, in milliseconds
npm run e2e       # end-to-end: the real game in a real browser, on real key presses
npm run hunt      # the bug hunt: a random player and a watchdog, looking for what nobody wrote a check for
```

**Unit.** The suite drives the real controller headlessly through a scripted input and a fixed-rate clock
(`tests/helpers/sim.ts`). It checks the model against its own numbers: the time to each acceleration band, the stop,
the crouch, the jump's apex at four frame rates, the slide's boost, cooldown and closed-form friction against a 100 kHz
integration, the mantle and its refusals, a frame-perfect superglide and its named misses, the climb's reach and its zones, the wall run, zip line rides, and the collision grid against brute force on thousands of random boxes and rays.
The courses are proved on their real geometry: a jump gets onto training's JUMP ledge and one jump does not get onto
its DOUBLE JUMP ledge while two do; standing does not fit through THE RUN's vent and a slide does; each of CITY RUSH's jump pads, ridden against the full
city, lands inside its gate.

**End-to-end.** `tools/e2e.ts` serves the game (in CI, the production build) and plays it in headless Chrome, one
section per place: the start screen and its Content Security Policy, every move on its real key, Training's rooms,
THE RUN's clock, the menus and saved settings, the city's download, CITY RUSH run gate to gate onto its leaderboard and
the Progress chart, the AI coach against a stand-in for Anthropic's API that checks what the page sends, the error
notice and redacted diagnostics after a real uncaught error, and an accessibility audit of every menu page. It also guards the faults past bug hunts
found (a GPU leak on every return to the lab, a slow download overriding a later choice), and each of those checks was
proven by putting its bug back and watching it fail. Waits are polled, never slept, so it passes the same on a
desktop GPU and in CI's software-rendered browser.

**Bug hunt.** `tools/hunt.ts` plays every place twice with a seeded random player (running, jumping, sliding, using
the ability, grabbing ropes, turning) while a watchdog inside the page records errors, failed requests, numbers that
are not numbers, falls the game did not catch, impossible speeds, stalls and a body trapped in geometry; and the
second tour must end with no more on the GPU than the first. It writes a report with screenshots, kept by CI as an
artifact, and the same seed replays the same run, so anything it finds can be played again. Its first run found a
real fault: the page had no icon, so every load logged a 404.

The browser tools never take the real mouse or keyboard: under automation the game never asks for the pointer lock,
so a test run cannot trap the cursor of the machine it is on.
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
  coach/       the AI coach: the run's report, and the request to Claude
  config/      every gameplay number, each file with a _note saying why, and the schemas they must meet
public/city/   the city's baked layout
tests/         the headless suite
tools/         command-line tools: the end-to-end suite, the bug hunt, the performance budgets, the route generator
.github/       CI (tests, end-to-end, bug hunt, budgets), CodeQL, Dependabot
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
- [SECURITY.md](SECURITY.md): what the game keeps and sends, the defences, and how to report a problem
- [CHANGELOG.md](CHANGELOG.md)

## Licence

MIT, see [LICENSE](LICENSE). Fonts (Rajdhani, Inter) are loaded from Google Fonts under the SIL Open Font Licence.

---

**There is more.** This repository is the movement on its own. A private, enhanced version goes much further than
movement, and it runs in a browser with nothing to install. Ask Justin W for a look.
