# Contributing

Issues and pull requests are welcome.

1. `npm install`, then `npm run dev` to play your change and `npm test` to check it.
2. Gameplay numbers go in `src/config/*.json` with a `_note` saying why, never as a literal in code.
3. A change to how you move comes with a test in `tests/` written against the config's own numbers.
4. Comments say why, not what.
5. Before opening a pull request: `npm run typecheck && npm test && npm run build`.
