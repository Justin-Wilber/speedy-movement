# Security

## Reporting a problem

Please report a security problem privately, through GitHub's **Report a vulnerability** button on this repository's
Security tab, rather than in a public issue. I aim to reply within a week.

## What the game handles

Speedy Movement is a static page with no server and no accounts. Everything it keeps stays in the player's own
browser (`localStorage`):

| Kept | Key | Sent anywhere |
| --- | --- | --- |
| settings and key bindings | `speedy.settings.v1` | no |
| leaderboards, best runs and every finish (for the Progress page) | `speedy.board.*`, `speedy.best.*`, `speedy.ghost.*`, `speedy.history.*` | no |
| career stats | `speedy.stats.v1` | no |
| the player's Anthropic API key, if they use the coach | `speedy.coach.key` | only to `api.anthropic.com`, as the request's credential, when the player asks the coach |

The only network calls the page makes are for its own files, Google Fonts, and, only when the player presses
**ASK THE COACH**, Anthropic's API. The report sent to the coach is shown on the page, in full, before it is sent.

## The API key

There is no server here to hold a secret, and a key built into a static page is a key given to everyone, so the coach
uses the player's own key. It is stored in their browser in plain text, like any credential a web page remembers: on
a shared computer, use **FORGET KEY** when done. The key never appears in the page's address, logs or the report.

## Defences

- **Content Security Policy** on the shipped page (`vite.config.ts`): scripts only from the page's own origin, no
  `eval`, no inline script, network calls only to the page's own origin and `api.anthropic.com`, no plugins, no form
  posts. The end-to-end suite runs against the production build in CI and checks the policy is in force: it tries an
  `eval`, an injected inline script and a call to another host, and each must be refused by the browser.
- **No HTML from data.** The menus build every element with `textContent`; nothing from storage or from the coach's
  reply is ever parsed as HTML.
- **Validated input.** Everything read back from storage is type-checked field by field and falls back to defaults
  when it is not what is expected; the coach's reply is constrained by a schema and validated before it is shown.
- **Dependencies.** CI fails on any known high or critical advisory in the packages the page ships
  (`npm audit --omit=dev`); Dependabot proposes updates weekly, each run through the full CI.
- **Static analysis.** GitHub CodeQL scans the code on every push and weekly.
- **Diagnostics are redacted.** The report a player copies for a bug passes through redaction first: a credential is
  removed by its field's name at any depth and by its look anywhere, including inside an error message.
- **Test tools cannot take the machine.** Under automation the game never requests the pointer or keyboard lock, so
  a test run cannot capture the mouse of the machine it runs on.
