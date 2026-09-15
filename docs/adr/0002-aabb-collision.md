# 0002. Collision against axis-aligned boxes, one axis at a time

- Status: accepted
- Date: 2026-09-14

## Context

The controller needs collision that is exact, cheap and predictable at speed. General meshes need a physics library and its tolerances; movement tech (mantles, climbs, wall runs) needs to know which face of what it is against.

## Decision

The world is axis-aligned boxes and nothing else. A move resolves X, then Z, then Y, each against the boxes it overlaps, pushing out to the face it came from (chosen by the previous position). Faces are always on an axis, so a wall's normal is exact. A move longer than the body's radius is tested along its way a radius at a time.

## Consequences

Ramps are thin steps (a slide runs down them, as each is under the step height). Curved shapes are approximated by slices. In exchange, every collision question has an exact answer, and a hitch cannot carry a body through a wall.
