# 0003. The slide's friction in closed form

- Status: accepted
- Date: 2026-09-15

## Context

The slide's friction depends on its speed (a constant plus a fast shed above a knee). Taking one friction step per frame is Euler's method, and its error depends on the frame time: measured, a slide at 30 fps ended 10.6 cm further and 2.1 hu/s faster than the same slide at 144.

## Decision

Solve the decay analytically. Above the knee the speed obeys dv/dt = -(a + b(v - c)), an exponential; below it, a straight line; the crossing between them is solved rather than stepped over (`slideDecay` in src/core/movement.ts).

## Consequences

A slide's speed after any time is the same at any frame rate. The tests compare it against a 100 kHz integration and across 30, 60 and 144 fps.
