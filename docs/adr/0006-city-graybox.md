# 0006. The city drawn as its own collision

- Status: accepted
- Date: 2026-09-29

## Context

The city was laid out with a licensed commercial art kit, which cannot be redistributed in a public repository. Its layout, though, is ours, and what it collides with is 145,000 boxes.

## Decision

Ship the layout as baked data (a float32 binary of the boxes and a JSON of ropes, pads and districts) and draw the city as those boxes: one instanced unit cube, a world-space metre grid, and lit top edges in each district's colour.

## Consequences

What you see is exactly what you can stand on, climb and run along, which for a movement game is the honest picture, and the whole city costs a hundred draw calls. It looks like a stylised graybox rather than a dressed street, by choice.
