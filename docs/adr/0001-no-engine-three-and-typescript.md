# 0001. No game engine: three.js and TypeScript

- Status: accepted
- Date: 2026-09-14

## Context

A first-person movement sandbox needs a renderer, input and a physics controller. A game engine brings all three, along with an editor, a build pipeline, a runtime download in the megabytes and a physics engine whose character controller is somebody else's idea of movement.

## Decision

Build on three.js for drawing and write the rest: the controller, collision, input, the frame loop. TypeScript in strict mode, bundled by Vite, so the page is static files any host can serve.

## Consequences

The controller is ours to the last number, which is the point of the project. The page loads in a fraction of an engine's download. We pay in writing what an engine would give (a frame loop, input mapping, menus), each a small module.
