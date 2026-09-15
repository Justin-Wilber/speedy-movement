# 0004. Every gameplay number in config, with its reason

- Status: accepted
- Date: 2026-09-14

## Context

Movement feel is a few hundred numbers. Scattered through code, they cannot be reviewed together, tuned without a rebuild of understanding, or traced to where they came from.

## Decision

Every gameplay number lives in src/config/*.json beside a `_note` saying what it is and why it has its value. The movement table is kept in Source units so each value can be checked against its source; src/core/movement.ts converts it once.

## Consequences

A tuning change is a config diff whose commit says why. Tests read the same numbers, so they test the model rather than a copy of it.
