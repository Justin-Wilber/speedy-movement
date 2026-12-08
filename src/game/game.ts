// The game: one loop that reads the input, steps the controller and whatever is in flight, moves the camera, and draws.
// Every system it wires together keeps its own state; this file is the order they run in each frame and the glue
// between them, and nothing else.
import * as THREE from "three";
import { Player, type MoveInput } from "../core/player";
import { Input, currentBinds, bindName, type Action } from "../input/input";
import { Renderer } from "../render/renderer";
import { WORLD_SOLIDS } from "../core/solids";
import { FLOORS } from "../core/floors";
import { buildLab, placeSun } from "../world/lab";
import { makeSky, LOOKS, type Sky } from "../world/sky";
import type { Region } from "../world/region";
import { ladderAhead } from "../core/traversal";
import { clearTraversal } from "../core/traversal";
import { Hud, type CourseHud, type HudState, type TechLine } from "../ui/hud";
import { loadSettings, saveSettings, degPerCount, type Settings } from "../ui/settings";
import { Menu, type Place } from "../ui/menu";
import { SuperglideTrainer } from "../ui/trainer";
import { CameraFeel } from "./camerafeel";
import { stepPads, newPadState } from "../core/pads";
import { Abilities, abilityDef } from "../abilities/abilities";
import { AbilityRuntime, type AbilityEvent } from "../abilities/runtime";
import { AbilityFx } from "./abilityfx";
import { loadCity, buildCityRegion, type CityRegion } from "../world/city/cityview";
import type { Courses } from "../world/course/courses";
import { Audio } from "../audio/audio";
import { Stats, statRows } from "./stats";
import { buildReport, type RunReport } from "../coach/report";
import { diagnostics, ErrorLog, FrameStats } from "./diagnostics";
import { PerfOverlay, showErrorNotice } from "../ui/support";
import { padLabel } from "../input/gamepad";
import { setBinds } from "../input/input";

/** an input with nothing held, for the frames the menu is up */
const NO_INPUT: MoveInput = { held: () => false, pressedNow: () => false };

export class Game {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.03, 2400);
  readonly renderer: Renderer;
  readonly input: Input;
  readonly player: Player;
  /** the game's clock, seconds: what the controller and everything timed reads */
  private now = 0;
  private lastFrame = performance.now();
  private fpsAvg = 60;
  private sky: Sky;
  private fill = new THREE.HemisphereLight(0x9ab8e8, 0x8a6f62, 0.85);
  private region: Region | null = null;
  private lab: ReturnType<typeof buildLab> | null = null;
  private hud: Hud;
  private tech: TechLine[] = [];
  private notice: { text: string; at: number } | null = null;
  private keyHints = true;
  private settings: Settings = loadSettings();
  private menu: Menu;
  private trainer = new SuperglideTrainer();
  private feel = new CameraFeel();
  private padState = newPadState();
  private abilities = new Abilities();
  private runtime: AbilityRuntime;
  private abilityFx: AbilityFx;
  private city: CityRegion | null = null;
  private cityLoading: Promise<CityRegion> | null = null;
  private placeName = "";
  private placeAt = -Infinity;
  private courses: Courses | null = null;
  private audio = new Audio();
  /** career stats across visits, on the menu's Stats page */
  private stats = new Stats();

  constructor(canvas: HTMLCanvasElement, hudCanvas: HTMLCanvasElement | null, ui: HTMLElement | null) {
    this.renderer = new Renderer(canvas, this.scene, this.camera);
    this.input = new Input(canvas);
    this.player = new Player({ minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 });
    this.sky = makeSky(LOOKS.dusk);
    this.scene.add(this.sky.mesh, this.fill);
    this.hud = new Hud(hudCanvas!);
    this.player.onTech = (name, detail, good) => {
      this.tech.push({ name, detail, good, at: this.now });
      if (this.tech.length > 24) this.tech.shift();
      this.trainer.onTech(name, detail);
      this.audio.tech(name, good);
      this.stats.onTech(name, good);
      // (while a race's clock runs, every named move and miss goes into its report for the coach)
      if (this.runHud) this.runLog.push({ name, detail, good, at: this.now });
    };
    this.runtime = new AbilityRuntime(this.player, this.abilities);
    this.abilityFx = new AbilityFx(this.scene);
    this.runtime.onEvent = (e) => this.onAbility(e);
    this.menu = new Menu(
      ui!,
      this.places(),
      {
        play: () => void this.input.lock(),
        go: (id) => this.go(id),
        changed: (s) => this.applySettings(s),
        districts: () => (this.region?.id === "city" && this.city ? this.city.districts.map((d) => ({ id: d.id, name: d.name })) : []),
        district: (id) => this.dropInto(id),
        restart: () => this.restart(),
        stats: () => statRows(this.stats.data),
        lastRun: () => this.lastRun,
        diagnostics: () => this.diagnostics(),
      },
      this.settings,
    );
    this.input.onLockChange = (locked) => {
      if (locked) this.menu.hide();
      else if (!this.menu.visible) this.menu.showPause(this.inCourse());
    };
    this.input.onLockRefused = () => this.menu.say("The browser did not give the game the mouse. Click again.");
    // an uncaught error anywhere: noted with its stack, and the player offered a report to copy (once, not per error)
    this.errors.install();
    this.errors.onFirst = (e) => showErrorNotice(e.message, () => this.diagnostics());
    this.applySettings(this.settings);
    this.enterLab();
    window.addEventListener("keydown", (e) => {
      // Escape with a controller in play (no pointer lock to end): the pause menu
      if (e.code === "Escape" && this.input.padPlaying) this.input.unlock();
      if (e.code === "F1") this.keyHints = !this.keyHints;
      if (e.code === "F3") this.perf.toggle();
      void e;
    });
  }

  /** the places the menu offers */
  private places(): Place[] {
    const out: Place[] = [];
    out.push({ id: "training", name: "TRAINING", blurb: "Every move, a room at a time. Each door opens when you do its move.", card: true, accent: "#7ddc8a" });
    out.push({ id: "lab", name: "MOVEMENT LAB", blurb: "A yard of stations: climb blocks, a wall run, gaps, a slide ramp, ropes and a speed trap.", card: true, accent: "#2ee6ff" });
    out.push({ id: "therun", name: "THE RUN", blurb: "Nine rooms out and back against the clock, with splits, ranks and your best run's ghost.", card: true, accent: "#ffb020" });
    out.push({ id: "rush", name: "CITY RUSH", blurb: "A checkpoint race over the city's roofs: six gates, each a jump pad's landing. Chain the pads and beat your ghost.", card: true, accent: "#ffb020" });
    out.push({ id: "city", name: "THE CITY", blurb: "Free roam a 300 m city of roofs, ropes and jump pads. Nine districts to drop into.", card: true, accent: "#ff4fd8" });
    return out;
  }

  /** out of the region you are in: its boxes, ropes and floors out of the world */
  private leave(): void {
    if (!this.region) return;
    this.region.group.removeFromParent();
    WORLD_SOLIDS.length = 0;
    FLOORS.length = 0;
    clearTraversal();
    this.region = null;
  }

  /** into a region: its look on the sky, its bounds on the player, the player at its spawn */
  private enter(r: Region): void {
    this.region = r;
    r.mount?.();
    this.scene.add(r.group);
    const look = { ...LOOKS[r.look], ...(r.lookOverride ?? {}) };
    this.sky.setLook(look);
    this.scene.fog = new THREE.Fog(this.sky.fogColor.getHex(), look.fog[0], look.fog[1]);
    this.fill.color.setHex(look.fillSky);
    this.fill.groundColor.setHex(look.fillGround);
    this.fill.intensity = look.fill;
    this.renderer.exposure = look.exposure;
    this.renderer.setBloom(r.bloom);
    placeSun(r.group, look.sunDir);
    const sun = r.group.getObjectByName("sun") as THREE.DirectionalLight | undefined;
    if (sun) {
      sun.color.setHex(look.light);
      sun.intensity = look.intensity;
    }
    this.player.setBounds(r.bounds);
    this.respawn();
  }

  /** the lab: built on the first visit and kept */
  private enterLab(): void {
    if (this.lab && this.region === this.lab) return;
    this.leave();
    // Built once and kept, its boxes pushed back on each visit as the city's are. Rebuilt on every return it leaked a
    // 4096 x 4096 shadow map and every sign's canvas texture per trip, a few trips from losing the GPU context.
    if (!this.lab) {
      this.lab = buildLab();
      this.courses = this.lab.courses;
      this.courses.keyName = (a) => this.keyName(a as Action);
      this.courses.onDashFall = () => this.abilities.reset();
      // a pit's respawn ends whatever an ability had in flight, as R does
      this.courses.onTeleport = () => this.runtime.cancel();
      this.enter(this.lab);
      return;
    }
    this.enter(this.lab);
    // (after enter: its boxes are back in by then, so a shut door is not pushed in twice)
    this.courses?.reset();
  }

  /** back to the place's spawn (or the course's start), standing still */
  private respawn(): void {
    const s = this.region!.spawn;
    this.player.teleport(s.x, s.y, s.z, s.yaw);
    this.runtime.cancel();
    this.abilities.reset();
  }

  /** where the menu sends you */
  go(id: string): void {
    // every choice is numbered: a slow city download that finishes after another choice was made must not pull you
    // out of it into the city
    const ask = ++this.goAsk;
    if (id === "city" || id === "rush") {
      void this.enterCity(ask).then(() => {
        if (ask !== this.goAsk || this.region !== this.city) return;
        if (id === "rush") this.city!.rush.start(this.player);
        else this.city!.rush.stop();
      });
      return;
    }
    this.city?.rush.stop();
    const wasLab = this.region !== null && this.region === this.lab;
    this.enterLab();
    if (id === "training" || id === "therun") this.courses!.start(id, this.player, this.now);
    // the lab chosen from inside a course: out of the course and back to the lab's spawn (the lab was already the
    // region, so entering it did nothing and the menu only resumed the run)
    else if (wasLab) {
      this.courses?.stop();
      this.respawn();
    }
    // a course starts as R starts it: nothing in flight, every cooldown ready
    this.runtime.cancel();
    this.abilities.reset();
    void this.input.lock();
  }
  /**
   * The race in progress, for the coach: from the clock starting to the finish card, the HUD's splits and the tech line
   * are kept, and at the finish they become the run's report. The HUD drops the splits once a run is finished, so the
   * last frame's are the ones kept.
   */
  private trackRun(): void {
    const k = this.region === this.lab ? this.courses?.hud(this.now) : this.region === this.city ? this.city?.rush.hud(this.now) : null;
    if (k && k.time !== null && !k.finished) {
      if (!this.runHud) this.runLog = [];
      // (a copy: the HUD hands out its live splits array, which goes on changing)
      this.runHud = { ...k, splits: [...k.splits] };
    } else if (k?.finished && this.runHud) {
      const course = this.region === this.city ? "CITY RUSH" : "THE RUN";
      this.lastRun = buildReport(course, k.finished, this.runHud.splits, this.runLog, this.stats.data);
      this.runHud = null;
    } else this.runHud = null;
  }
  private runHud: CourseHud | null = null;
  private runLog: TechLine[] = [];
  /** the last finished race's report, for the coach */
  private lastRun: RunReport | null = null;

  /** frame times, uncaught errors and the F3 overlay: what goes into a player's diagnostics */
  private readonly frames = new FrameStats();
  readonly errors = new ErrorLog();
  private readonly perf = new PerfOverlay();

  /** the report a player copies for a bug: the build, browser, GPU, settings, place, errors and frame times, redacted */
  diagnostics(): string {
    const gl = this.renderer.gl;
    return JSON.stringify(diagnostics({ gl: gl.getContext(), info: gl.info, settings: this.settings, place: this.region?.id ?? null, frames: this.frames, errors: this.errors.errors }), null, 2);
  }

  /** read-only numbers for the test tools, which cannot import the game's modules from a production build */
  readonly debug = {
    /** the boxes in the collision now */
    solids: (): number => WORLD_SOLIDS.length,
  };

  /** the number of the latest choice made in the menu */
  private goAsk = 0;

  /** the city: its data fetched once (with a loading line), its region built once and kept */
  private async enterCity(ask = this.goAsk): Promise<void> {
    if (!this.city) {
      const bar = this.loadingBar();
      this.cityLoading ??= loadCity((share) => bar.set(share)).then((d) => buildCityRegion(d));
      try {
        this.city = await this.cityLoading;
      } catch (e) {
        this.cityLoading = null;
        this.menu.say(`The city did not load (${(e as Error).message}). Try again.`);
        bar.done();
        return;
      }
      bar.done();
      // another place was chosen while the city downloaded: stay there (the city is kept for next time)
      if (ask !== this.goAsk) return;
    }
    this.courses?.stop();
    this.leave();
    this.enter(this.city);
    void this.input.lock();
  }

  /** a line and a bar under the menu while the city downloads */
  private loadingBar(): { set(share: number): void; done(): void } {
    const wrap = document.createElement("div");
    wrap.className = "loading";
    wrap.textContent = "LOADING THE CITY";
    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("div");
    bar.append(fill);
    wrap.append(bar);
    document.getElementById("ui")?.append(wrap);
    return {
      set: (share) => (fill.style.width = `${Math.round(share * 100)}%`),
      done: () => wrap.remove(),
    };
  }

  /** drop into a district from above: the city's spawns are on its roofs and streets */
  private dropInto(id: string): void {
    const c = this.city;
    if (!c || this.region !== c) return;
    // (a drop mid-race would skip its gates: it ends the race)
    c.rush.stop();
    const at = c.spawnIn(id);
    this.player.teleport(at.x, at.y, at.z, at.yaw);
    this.runtime.cancel();
    void this.input.lock();
  }

  inCourse(): boolean {
    return !!this.courses?.active || !!(this.region === this.city && this.city?.rush.active);
  }

  /** the course you are in, from its start; or the place's spawn */
  private restart(): void {
    if (this.region === this.city && this.city?.rush.active) this.city.rush.start(this.player);
    else if (this.courses?.active) this.courses.restart(this.player, this.now);
    else this.respawn();
    this.runtime.cancel();
    this.abilities.reset();
    void this.input.lock();
  }

  applySettings(s: Settings): void {
    this.settings = s;
    saveSettings(s);
    this.player.sprintMode = s.sprintMode;
    this.player.mantleBoost = s.mantleBoost;
    this.feel.motion = s.cameraMotion;
    if (this.abilities.equipped !== s.ability) this.abilities.reset();
    this.abilities.equipped = s.ability;
    this.abilities.free = s.freeAbilities;
    this.renderer.setQuality({ scale: s.renderScale, shadows: s.shadows, bloom: s.bloom });
    this.audio.volume = s.volume;
    this.input.pad.settings = s.pad;
    setBinds(s.binds as Partial<Record<Action, string[]>>);
  }

  /** a key's name for the prompts: the pad's button when a controller is in hand */
  keyName(a: Action): string {
    if (this.input.device === "pad") return padLabel(a, this.input.pad.family) ?? bindName(currentBinds()[a]?.[0] ?? "?");
    return bindName(currentBinds()[a]?.[0] ?? "?").toUpperCase();
  }

  private onAbility(e: AbilityEvent): void {
    this.abilityFx.show(e, this.now);
    this.audio.ability(e);
    if (e.kind === "refused") this.say(`${abilityDef(e.id)?.name ?? e.id}: ${e.why}`);
    if (e.kind === "slamLand" && this.input.device === "pad") this.input.pad.rumble(0.8, 0.8, 160);
  }

  say(text: string): void {
    this.notice = { text, at: this.now };
  }

  start(): void {
    const loop = (t: number) => {
      this.frame(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private frame(t: number): void {
    // a long hitch is one 0.1 s frame, not a leap across the map
    const dt = Math.min(0.1, Math.max(0, (t - this.lastFrame) / 1000));
    // (the real frame time, before the clamp: a hitch the clamp hides from the physics is still a hitch on screen)
    if (this.lastFrame > 0) this.frames.push(t - this.lastFrame);
    this.lastFrame = t;
    if (dt <= 0) return;
    this.fpsAvg += (1 / dt - this.fpsAvg) * 0.05;
    const input = this.input;
    input.pad.poll();
    if (input.pad.touched) input.device = "pad";
    if (this.menu.visible && input.pad.connected) this.menu.pad(input.pad.buttonPressed("UP"), input.pad.buttonPressed("DOWN"), input.pad.buttonPressed("A"), input.pad.buttonPressed("B"));
    if (input.pad.menuPressed()) {
      if (input.playing) input.unlock();
      else void input.lock();
    }
    const playing = input.playing;

    // ----- look -----
    if (playing) {
      const m = input.consumeMouse();
      this.player.applyMouse(m.dx, m.dy, degPerCount(this.settings), this.settings.invertY);
      const pl = input.pad.lookDelta(dt);
      if (pl.yawLeft || pl.pitchUp) this.player.addAngles(pl.pitchUp, pl.yawLeft);
    } else input.consumeMouse();
    // Paused (the menu is up, the mouse given back): the world stops. The game clock only runs in play, so a course's
    // timer, an ability's cooldown and a ghost all stand still behind the menu; a run timed with the menu open counted
    // every second spent in Settings.
    if (!playing) {
      this.audio.pause();
      this.sky.follow(this.camera);
      this.hud.clear();
      this.renderer.render();
      input.endFrame();
      return;
    }
    this.now += dt;
    const moveIn: MoveInput = playing ? input : NO_INPUT;

    // ----- the body -----
    this.player.update(dt, this.now, moveIn);
    if (playing) this.stats.tick(dt, this.player.speed, this.player.onGround);
    if (this.region && stepPads(this.region.pads, this.padState, this.player, this.now)) {
      this.audio.pad();
    }
    // Training lends you DASH from its DASH room on, and holds the ability back before it. Set every frame, not only on
    // a press: set on a press, the HUD showed the wrong ability and DASH stayed equipped after training was over.
    const forced = this.region === this.lab ? (this.courses?.forcedAbility() ?? null) : null;
    const want = forced === "dash" ? "dash" : this.settings.ability;
    if (want !== this.abilities.equipped) {
      this.abilities.equipped = want;
      this.abilities.reset();
    }
    if (playing && input.pressedNow("ability")) {
      if (forced === "locked") this.say("YOUR ABILITY COMES ON IN THE DASH ROOM");
      else {
        const eye = this.player.eyePosition().clone();
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.player.orientation());
        this.runtime.use(this.now, eye, fwd);
      }
    }
    this.runtime.step(this.now);
    this.abilityFx.update(this.now, this.player, this.runtime);
    this.region?.update?.(this.now, dt, this.player);
    if (this.region === this.lab) this.courses?.update(this.now, dt, this.player, moveIn);
    if (this.region === this.city) this.city?.rush.update(this.now, this.player);
    this.trackRun();
    // out of the world: back to the start (or, in CITY RUSH, to the last gate taken)
    if (this.region && this.player.pos.y < this.region.fallY) {
      if (this.region === this.city && this.city?.rush.active) this.city.rush.respawn(this.player);
      else if (this.courses?.active) this.courses.restart(this.player, this.now);
      else this.respawn();
    }
    if (playing && input.pressedNow("restart")) this.restart();
    if (playing && input.pressedNow("places") && this.region === this.city) input.unlock();
    if (this.city && this.region === this.city) {
      const here = this.city.placeAt(this.player.pos.x, this.player.pos.z);
      if (here && here !== this.placeName) {
        this.placeName = here;
        this.placeAt = this.now;
      }
    }
    if (playing && input.pressedNow("keyHints")) this.keyHints = !this.keyHints;

    // ----- the camera -----
    this.feel.apply(this.camera, this.player, moveIn, dt, this.now, this.settings.fov);
    this.sky.follow(this.camera);

    // ----- the rest of the frame -----
    this.trainer.update(this.now, this.player, moveIn);
    this.audio.update(this.now, dt, this.player, this.camera);
    this.hud.draw(this.hudState());
    this.renderer.render();
    this.perf.update(t / 1000, this.frames, this.renderer.gl.info);
    input.endFrame();
  }

  private hudState(): HudState {
    const p = this.player;
    let prompt: HudState["prompt"] = null;
    if (p.zipPrompt) prompt = { key: this.keyName("interact"), text: "GRAB THE ROPE" };
    else if (p.onGround && ladderAhead(p.pos.x, p.pos.y, p.pos.z, p.yaw)) prompt = { key: this.keyName("forward"), text: "HOLD: CLIMB THE LADDER" };
    const trap = this.lab?.trap ?? null;
    const hints: Array<[string, string]> = [
      [this.keyName("forward"), "move (always a sprint)"],
      [this.keyName("jump"), "jump, and again in the air"],
      [this.keyName("crouch"), "crouch; at speed, slide"],
      [this.keyName("interact"), "grab a rope"],
      [this.keyName("ability"), `${abilityDef(this.abilities.equipped)?.name ?? ""}`],
      [this.keyName("restart"), "back to the start"],
      [this.keyName("places"), "places (in the city)"],
      ["ESC", "menu and settings"],
    ];
    return {
      now: this.now,
      speed: p.speed,
      stance: p.stance,
      tech: this.tech,
      prompt,
      notice: this.notice,
      fps: this.settings.showFps ? this.fpsAvg : null,
      keyHints: this.keyHints ? hints : null,
      trainer: this.trainer.hud(this.now),
      cue: this.trainer.cue,
      trap: trap ? { speed: trap.speed, age: this.now - trap.at } : null,
      wall: this.feel.wallLean,
      ability: { name: abilityDef(this.abilities.equipped)?.name ?? "", key: this.keyName("ability"), left: this.abilities.left(this.now), fraction: this.abilities.fraction(this.now) },
      place: this.placeName && this.region === this.city ? { name: this.placeName, age: this.now - this.placeAt } : null,
      course: this.region === this.lab ? (this.courses?.hud(this.now) ?? null) : this.region === this.city ? (this.city?.rush.hud(this.now) ?? null) : null,
      tutorial: this.region === this.lab ? (this.courses?.tutorialHud(this.now, this.player) ?? null) : null,
      camera: this.camera,
    };
  }
}
