// The Controls tab: every action, its keys, and a button to bind a new one. Click a key's button, press the key (or a
// mouse button, or scroll), and it is that action's; Escape cancels, Backspace clears. The changes go into the
// settings, which put them on the input (src/input/input.ts setBinds).
import { DEFAULT_BINDS, bindName, type Action } from "../input/input";

const NAMES: Record<Action, string> = {
  forward: "Forward",
  back: "Back",
  left: "Left",
  right: "Right",
  jump: "Jump",
  crouch: "Crouch / slide",
  sprint: "Sprint (when not always on)",
  interact: "Grab a rope",
  ability: "Ability",
  restart: "Back to the start",
  places: "Places (the city)",
  keyHints: "Show the keys",
};

/** draw the list into `page`; `binds` is the settings' map of changed actions, edited in place */
export function renderBinds(page: HTMLElement, binds: Record<string, string[]>, changed: () => void): void {
  for (const a of Object.keys(DEFAULT_BINDS) as Action[]) {
    const keys = binds[a] ?? [...DEFAULT_BINDS[a]];
    const row = document.createElement("label");
    const name = document.createElement("span");
    name.textContent = NAMES[a] ?? a;
    const btn = document.createElement("button");
    btn.className = "btn small";
    btn.textContent = keys.map(bindName).join(" / ") || "unbound";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      btn.textContent = "press a key...";
      const done = (code: string | null) => {
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("mousedown", onMouse, true);
        window.removeEventListener("wheel", onWheel, true);
        // (the action's keys as they are now: the ones the tab was drawn with went stale after a first rebind)
        const now = binds[a] ?? [...DEFAULT_BINDS[a]];
        if (code === "Backspace") binds[a] = [];
        else if (code && code !== "Escape") binds[a] = [code, ...now.filter((k) => k !== code)].slice(0, 2);
        changed();
        btn.textContent = (binds[a] ?? now).map(bindName).join(" / ") || "unbound";
      };
      const onKey = (ev: KeyboardEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
        done(ev.code);
      };
      const onMouse = (ev: MouseEvent) => {
        if (ev.target === btn) return;
        ev.preventDefault();
        done(`mouse${ev.button}`);
      };
      const onWheel = (ev: WheelEvent) => {
        ev.preventDefault();
        done(ev.deltaY < 0 ? "wheelup" : "wheeldown");
      };
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("mousedown", onMouse, true);
      window.addEventListener("wheel", onWheel, { capture: true, passive: false });
    });
    row.append(name, btn);
    page.append(row);
  }
  const reset = document.createElement("button");
  reset.className = "btn small";
  reset.textContent = "DEFAULT KEYS";
  reset.addEventListener("click", () => {
    for (const k of Object.keys(binds)) delete binds[k];
    changed();
    page.replaceChildren();
    renderBinds(page, binds, changed);
  });
  page.append(reset);
}
