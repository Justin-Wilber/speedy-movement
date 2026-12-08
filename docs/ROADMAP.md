# Roadmap

Every shipped milestone, numbered in the order it landed, with its date. The devlog (docs/devlog) has the day-by-day notes; the commits have the detail.

## v0.1.0 (2026-09-15)

| # | Date | Milestone |
| --- | --- | --- |
| M1 | 2026-09-14 | Project scaffold: Vite, strict TypeScript, three.js, a frame loop |
| M2 | 2026-09-14 | First-person controller: banded ground acceleration, air strafing, exact jumps, AABB collision |
| M3 | 2026-09-15 | Headless test harness: the real controller driven at any frame rate |
| M4 | 2026-09-15 | Slide: boost, cooldown, slopes, slide jump, frame-rate-exact friction |
| M5 | 2026-09-15 | Mantle |
| M6 | 2026-09-15 | Wall climb and wallbounce zones |
| M7 | 2026-09-15 | Zip lines and ropes |

## v0.2.0 (2026-09-21)

| # | Date | Milestone |
| --- | --- | --- |
| M8 | 2026-09-16 | The Movement Lab: the yard, the speed strip, the slide ramp, ledges, the tower and its ropes |
| M9 | 2026-09-16 | HUD: speedometer, tech feed, prompts, key list |
| M10 | 2026-09-18 | Controller support |
| M11 | 2026-09-19 | Settings: cm/360 sensitivity, 4:3 FOV, persisted |
| M12 | 2026-09-19 | Menus: start, pause, settings |
| M13 | 2026-09-20 | Superglide and the mantle boost |
| M14 | 2026-09-20 | Superglide trainer |
| M15 | 2026-09-21 | Lurch (tap-strafe) |
| M16 | 2026-09-21 | Double jump and wall run |
| M17 | 2026-09-21 | Step smoothing, eased mantle path, stable landing dip |
| M18 | 2026-09-21 | Camera feel: bob, leans, landing, lurch kick |
| M19 | 2026-09-21 | Frame-rate independence held by tests |

## v0.3.0 (2026-09-28)

| # | Date | Milestone |
| --- | --- | --- |
| M20 | 2026-09-26 | Movement profile v2: lighter gravity, more air control, taller climb |
| M21 | 2026-09-26 | Speed pass: sprint 14 m/s, slide cap 16 m/s |
| M22 | 2026-09-26 | Auto-climb |
| M23 | 2026-09-26 | Spatial grid for collision and rays |
| M24 | 2026-09-26 | Lab stations |
| M25 | 2026-09-27 | Jump pads |
| M26 | 2026-09-27 | Ability framework and DASH |
| M27 | 2026-09-27 | GRAPPLE |
| M28 | 2026-09-27 | LEAP and the glide |
| M29 | 2026-09-27 | SLAM |
| M30 | 2026-09-28 | Wall-run camera lean and HUD streaks |

## v0.4.0 (2026-10-04)

| # | Date | Milestone |
| --- | --- | --- |
| M31 | 2026-09-29 | The City: baked layout, binary loader, instanced graybox |
| M32 | 2026-09-30 | City districts, place names, drop-in |
| M33 | 2026-09-30 | Bloom and the night look |
| M34 | 2026-10-02 | City jump pads |
| M35 | 2026-10-02 | Procedural audio |
| M36 | 2026-10-03 | City chunking and frustum culling |
| M37 | 2026-10-04 | City streaming and loading bar |

## v0.5.0 (2026-10-18)

| # | Date | Milestone |
| --- | --- | --- |
| M38 | 2026-10-09 | Architecture, movement and testing docs; ADRs |
| M39 | 2026-10-12 | Wall run v2: held, momentum wall to wall, inside corners, aimed kick |
| M40 | 2026-10-17 | Start screen |
| M41 | 2026-10-17 | Course engine: rooms, doors, hazards, clock and splits |
| M42 | 2026-10-17 | Training course |
| M43 | 2026-10-18 | THE RUN |

## v0.6.0 (2026-11-04)

| # | Date | Milestone |
| --- | --- | --- |
| M44 | 2026-10-24 | City lighting: lit ledges by district |
| M45 | 2026-10-28 | Key rebinding |
| M46 | 2026-10-29 | Sub-stepped collision against tunnelling |
| M47 | 2026-11-01 | Movement review fixes: ceilings, push-out, rope tops |
| M48 | 2026-11-04 | Ghost of your best run |

## v1.0.0 (2026-11-30)

| # | Date | Milestone |
| --- | --- | --- |
| M49 | 2026-11-05 | Course proofs by simulation |
| M50 | 2026-11-13 | City stats tool |
| M51 | 2026-11-30 | 1.0: screenshots, badges, changelog |

## v1.1.0 (2026-12-01)

| # | Date | Milestone |
| --- | --- | --- |
| M52 | 2026-12-01 | Leaderboards: top ten per course, timed Training, finish card placing, Leaderboards page |

## v1.2.0 (2026-12-05)

| # | Date | Milestone |
| --- | --- | --- |
| M53 | 2026-12-05 | CITY RUSH: a pad-measured checkpoint race round the city, with its route test |
| M54 | 2026-12-05 | Career stats and the Stats page |
| M55 | 2026-12-05 | Bug hunt: thirteen fixes across the menu, the courses, the lab's lifetime and the pause |

## v1.3.0 (2026-12-06)

| # | Date | Milestone |
| --- | --- | --- |
| M56 | 2026-12-06 | End-to-end suite: the real game in headless Chrome, section by section, regressions proven by putting bugs back |
| M57 | 2026-12-06 | Automated bug hunt: seeded random play, an in-page watchdog, a leak check; both browser suites in CI |
| M58 | 2026-12-06 | The AI coach: a run report to Claude, structured tips back, tested against an API stand-in |

## v1.4.0 (2026-12-07)

| # | Date | Milestone |
| --- | --- | --- |
| M59 | 2026-12-07 | Security: CSP proven in force on the production build, CodeQL, Dependabot, dependency audit, SECURITY.md |
| M60 | 2026-12-07 | Config contracts: a schema per config file, checked in CI |
| M61 | 2026-12-07 | Supportability: error notice, redacted diagnostics, F3 performance overlay |
| M62 | 2026-12-07 | Progress page: every finish charted |
| M63 | 2026-12-07 | Performance budgets in CI |

## v1.5.0 (2026-12-07)

| # | Date | Milestone |
| --- | --- | --- |
| M64 | 2026-12-07 | Accessibility: automated WCAG audit of every menu page, reduced motion honoured |

## Next

- A replay viewer for the ghost: scrub your best run and watch it from a free camera.
- Per-room best splits for training, and a medal per room.
- Leaderboards shared between players, behind an optional sign-in.
- More CITY RUSH routes: one per district, generated the same way, using the ropes as well as the pads.
- Medals per gate and per room, and a stats page that shows your best runs over time.
- The coach on Training too, and a "what changed" view comparing a run with the coach's last tips.
- Touch controls for tablets.
