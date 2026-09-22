# 0007. Variable frame time, with integrators that are exact

- Status: accepted
- Date: 2026-09-21

## Context

A fixed physics step with interpolation is the usual way to make movement independent of frame rate. It adds a frame of latency between input and view, which a movement game feels.

## Decision

Step the controller once per rendered frame with the real dt (clamped to 0.1 s), and make each integrator exact instead: trapezoidal gravity, acceleration integrated through its band edges inside the frame, the slide in closed form, and a stiff camera spring sub-stepped at 1/120 s.

## Consequences

No added latency, and the same jump, sprint and slide at 30, 60, 144 and 240 fps, which the tests hold. Anything new that integrates over time has to be written the same way.
