# 0005. A uniform grid under the collision list

- Status: accepted
- Date: 2026-09-26

## Context

Every movement step asked every box whether it overlapped. Fine for the lab's few hundred boxes; the city has 145,000, and the cost was paid on every step, every frame.

## Decision

A uniform grid of 8 m cells over the one collision list, rebuilt when the list changes (its length or its end boxes), with boxes wider than 96 m on an always-checked list, and a stamp written on each box per query so a box in several cells is returned once (a WeakMap cost three times as much). Rays walk the cells along their path.

## Consequences

A step queries a dozen boxes instead of the whole city. The list stays the one truth, and the tests check the grid never misses what brute force finds.
