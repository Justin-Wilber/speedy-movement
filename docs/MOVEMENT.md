# The movement model

Everything here is implemented in `src/core/player.ts` and numbered in `src/config/movement.json` (Source units, 1 hu =
1 inch = 0.0254 m; converted once in `src/core/movement.ts`). Values below are the current ones; the git history of
`movement.json` is the tuning history, and each change's commit says why.

## Units and the base table

The base table follows published frame-by-frame measurements of Source-family movement: hull 72 hu tall (1.83 m),
47 hu crouched, 16 hu radius; a 56 hu jump; 750 hu/s^2 gravity. Keeping the table in the engine's units means each value
can be checked against its source without arithmetic. On top of it sits this project's own profile, set out below with
its reasons.

## Ground

Acceleration toward a target speed, in three bands by **speed**, not stance (crouch, run and sprint accelerate the same
and differ only in their top speed):

| Band | Range (hu/s) | Rate (hu/s^2, before `accelScale` 0.5) |
| --- | --- | --- |
| low | 0 to 240 | 5000 |
| middle | 240 to 400 | 1600 |
| sprint tail | 400 to 550 | 280 |

From standing: 240 hu/s in 0.1 s, 400 in 0.3 s, the full 550 hu/s (14.0 m/s) sprint in 1.4 s. Stopping uses the
deceleration rate (2500): 0.22 s from a sprint. The bands are integrated **through their edges inside a frame**: choosing
one band per frame let a frame that started just under an edge run the fast band past it, up to 42 hu/s of overshoot at
60 fps, so movement was quicker at low frame rates.

Changing direction brakes the old motion and drives the new at once (deceleration plus the low band's rate), as Source
engines do; braking alone made a strafe reversal a visible stall. Against a wall the wish is clipped to the wall's plane
and renormalised, so running along a wall at 45 degrees keeps its speed (it kept 0.31 m/s of 6.54 before).

Sprint modes: **always** (the default: any direction is a sprint), auto (forward is a sprint), hold, and toggle (a press
arms it for 3 s).

## Air

Quake-style: no friction, no drag, and only the speed missing up to `airSpeed` (75 hu/s) along the wish is added
(`airAcceleration` 650). That is what makes air strafing work: turning the view while strafing adds speed a few hu/s at a
time.

Gravity is 690 hu/s^2, lighter than the base table's 750, so a double jump carries onto a balcony. It is integrated
**trapezoidally** (the average of the frame's start and end vertical speed), exact under constant gravity: a jump's apex
is the same at 30 fps as at 240. Plain Euler put a 56 hu jump's apex at 57 hu at 144 fps.

- **Coyote time:** 0.2 s after walking off a ledge you can still jump.
- **Jump fatigue:** a jump within 0.75 s of a landing, after a jump, is cut to 30% for the first 0.15 s and grows back to
  full by 0.75 s. Walking off a ledge turns fatigue off, which is why a jump on landing after a walk-off is full height.
- **Hop penalty:** leaving the ground within 0.1 s of landing above sprint speed costs up to 100 hu/s, never below the
  sprint.
- **Double jump:** a 52 hu jump in the air that replaces the fall rather than adding to it, so it is the same jump however
  far you have dropped. Once until the ground, a wall or a rope gives it back.
- **Lurch:** a direction pressed within 0.4 s of a jump blends the velocity toward (speed x the new wish) at up to 70%,
  full strength for the first 0.2 s. Small angles cost almost nothing; wide ones cost speed. Above 1200 hu/s it does
  nothing.

## Slide

Crouch at 200 hu/s or more: an instant boost of 90 hu/s on top of your speed, capped at 630 hu/s (16 m/s), at most once
per 2 s counted from the last slide **entry**, boosted or not.

Friction is a gentle constant (100 hu/s^2) plus a fast shed above 700 hu/s (13 per second of the excess). That law is
speed-dependent, so stepping it once a frame is Euler's method on an exponential, and Euler is wrong by an amount that
depends on the frame: a slide at 30 fps ended 10.6 cm further and 2.1 hu/s faster than at 144. `slideDecay` solves it in
closed form instead: the exponential above the knee, the line below it, and the crossing solved rather than stepped over
([ADR 0003](adr/0003-closed-form-slide.md)).

A slide steers: the speed vector turns toward the wish at up to 55 degrees a second, which keeps the speed (carving)
rather than adding a sideways drift. Gravity acts along slopes both ways: downhill reduces the decay and can reverse it,
up to 1120 hu/s. A slide jump keeps its speed only if the slide was boosted and you jump below 700 hu/s or after 0.24 s;
otherwise it is a **deadslide** and the feed says which rule you broke.

## Mantle and superglide

A ledge whose top is above the 22 hu step and within 90 hu of the feet, with room to stand on it and the input within
50 degrees of it, takes you up in one of four durations (0.2 to 0.4 s) by its height, on an eased path (smoothstep up,
then forward, overlapping), so a mantle glides rather than jolts. 55% of the speed you arrived with comes out on top.
A mantle refuses a ledge under a ceiling, and refuses to lift you through one.

The **superglide**: jump, then crouch exactly one frame later, in the last 0.15 s of a mantle you sprinted into (0.01 s
walking). You leave with the slide boost and a 87.8 hu jump at once, in the air, where no ground friction takes it back:
about 16 m/s off the top of any ledge. The misses are named (`crouch came before jump`, `crouch 3 frames after jump`). The
**mantle boost** setting does it for you when you hold jump through the mantle.

## Wall climb

Push into a wall you face within 45.57 degrees while in the air (or, with **auto-climb**, run at a wall too tall to
mantle) and you climb at 300 hu/s, inside a climb space 220 hu tall measured from where you left the ground and at most
200 hu above where you attached, then an end boost. The second jump of a double jump starts the space afresh, so jump,
double jump, climb goes a storey higher: the city's two-storey roofs are built for exactly that.

A jump off a climb depends on the zone: the bottom 19 hu is a mini-bounce (a crouch on the same frame makes it a crouch
kick), 19 to 47 hu a **wallbounce** (409 down to 236 hu/s up, more the lower you are, 258 out), above that a plain push.
Holding into the wall through the jump is a **wallskip**: the height without the distance.

## Wall run

Jump along a wall and hold forward. Within 70 degrees of the wall's line all your speed turns along it; holding forward
carries you up to 620 hu/s and anything faster is kept (to 790); the run holds your height (a run entered rising arcs up
and levels; one entered falling is caught level). It ends on a jump, steering away, a crouch, the ground, or after
3 s, its last 0.6 s no longer held up. An **inside corner** turns the run onto the next wall with its speed, found a
frame's step ahead so it works at 30 fps as at 144. The **kick** goes where you look, at least 35% away from the wall,
your speed kept with 70 hu/s on top, and gives back the double jump.

## Zip lines and ropes

Interact with a rope in reach (95 hu) and in view (35 degrees on the ground, 90 in the air, any direction looking
steeply up or down) to ride it where you look, away from the pole near an end, up to 600 hu/s (480 on a near-vertical
rope). Leave by a jump (a pop, capped), a crouch (no pop), or the end (capped at 600; at the top of a steep rope, onto
the floor you rode up to, choosing the nearest way round your look that has floor). Three grabs in the air before you
touch the ground; one back every 3 s. Half a second on a rope resets the climb space.

## The view

The landing dip is a critically damped spring stepped at no more than 1/120 s (stepped once a frame it went unstable
under 12 fps). A step up a stair keeps the view at its old height for a moment and closes the gap, so a staircase is not
a stutter per step. The crouch's view drop is a straight 0.1 s ramp on purpose: it is a measured timing, and easing it
would be smoother and wrong.
