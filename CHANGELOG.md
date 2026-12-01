# Changelog

All notable changes. Versions follow semantic versioning.

## 1.1.0 (2026-12-01)

- Leaderboards: each course keeps its ten fastest finishes with their rank and date; the finish card says where a run
  landed, and a Leaderboards page on the start screen and the pause menu lists them
- Training is timed: a run through every room without a skip goes onto the Training leaderboard
- README: captioned screenshots, an at-a-glance summary, the leaderboards

## 1.0.0 (2026-11-30)

- Course proofs by simulation
- City stats tool
- 1.0: screenshots, badges, changelog

## 0.6.0 (2026-11-04)

- City lighting: lit ledges by district
- Key rebinding
- Sub-stepped collision against tunnelling
- Movement review fixes: ceilings, push-out, rope tops
- Ghost of your best run

## 0.5.0 (2026-10-18)

- Architecture, movement and testing docs; ADRs
- Wall run v2: held, momentum wall to wall, inside corners, aimed kick
- Start screen
- Course engine: rooms, doors, hazards, clock and splits
- Training course
- THE RUN

## 0.4.0 (2026-10-04)

- The City: baked layout, binary loader, instanced graybox
- City districts, place names, drop-in
- Bloom and the night look
- City jump pads
- Procedural audio
- City chunking and frustum culling
- City streaming and loading bar

## 0.3.0 (2026-09-28)

- Movement profile v2: lighter gravity, more air control, taller climb
- Speed pass: sprint 14 m/s, slide cap 16 m/s
- Auto-climb
- Spatial grid for collision and rays
- Lab stations
- Jump pads
- Ability framework and DASH
- GRAPPLE
- LEAP and the glide
- SLAM
- Wall-run camera lean and HUD streaks

## 0.2.0 (2026-09-21)

- The Movement Lab: the yard, the speed strip, the slide ramp, ledges, the tower and its ropes
- HUD: speedometer, tech feed, prompts, key list
- Controller support
- Settings: cm/360 sensitivity, 4:3 FOV, persisted
- Menus: start, pause, settings
- Superglide and the mantle boost
- Superglide trainer
- Lurch (tap-strafe)
- Double jump and wall run
- Step smoothing, eased mantle path, stable landing dip
- Camera feel: bob, leans, landing, lurch kick
- Frame-rate independence held by tests

## 0.1.0 (2026-09-15)

- Project scaffold: Vite, strict TypeScript, three.js, a frame loop
- First-person controller: banded ground acceleration, air strafing, exact jumps, AABB collision
- Headless test harness: the real controller driven at any frame rate
- Slide: boost, cooldown, slopes, slide jump, frame-rate-exact friction
- Mantle
- Wall climb and wallbounce zones
- Zip lines and ropes
