// The sound, made in the browser rather than played from files: footsteps, the jump, the landing, the slide's hiss, the
// wind that rises with speed, the rope's whir, the pads and the abilities. Every one is a few oscillators or a burst of
// filtered noise through the Web Audio API, so the game ships no audio assets and every sound follows the body's
// numbers exactly (a footstep falls on the stride the camera bobs on; the wind's pitch is the speed).
import type * as THREE from "three";
import cfg from "../config/audio.json";
import type { Player } from "../core/player";
import type { AbilityEvent } from "../abilities/runtime";

export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private wind: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private slide: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private whir: { gain: GainNode; osc: OscillatorNode } | null = null;
  private stride = 0;
  private wasGround = true;
  private wasSliding = false;
  private _volume = cfg.volume;

  constructor() {
    // a browser starts audio only after a gesture: the first click or key starts it
    const start = () => {
      this.boot();
      window.removeEventListener("pointerdown", start);
      window.removeEventListener("keydown", start);
    };
    window.addEventListener("pointerdown", start);
    window.addEventListener("keydown", start);
  }

  set volume(v: number) {
    this._volume = v;
    if (this.master) this.master.gain.value = v;
  }

  private boot(): void {
    if (this.ctx) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this._volume;
    this.master.connect(ctx.destination);
    // a second of white noise, the raw material of every footstep, slide and gust
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.wind = this.loop("bandpass", 400, 0.6);
    this.slide = this.loop("highpass", 2400, 0.8);
    const g = ctx.createGain();
    g.gain.value = 0;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 90;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 600;
    osc.connect(lp).connect(g).connect(this.master);
    osc.start();
    this.whir = { gain: g, osc };
  }

  /** a looping noise through a filter, silent until its gain is raised */
  private loop(type: BiquadFilterType, freq: number, q: number): { gain: GainNode; filter: BiquadFilterNode } {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master!);
    src.start();
    return { gain, filter };
  }

  /** a short burst of filtered noise: a step, a thud, a puff */
  private burst(freq: number, q: number, level: number, decay: number, type: BiquadFilterType = "bandpass"): void {
    const ctx = this.ctx;
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.5, decay + 0.05);
  }

  /** a pitched blip that slides: the pad's spring, the abilities' tones */
  private tone(from: number, to: number, level: number, dur: number, type: OscillatorType = "sine"): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** a frame: steps on the stride, the landing, the slide's hiss, the wind by speed, the rope's whir */
  update(_now: number, dt: number, p: Player, _camera: THREE.Camera): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // footsteps: one a stride, on the ground and moving (the camera's bob uses the same stride)
    if (p.onGround && !p.sliding && p.speed > 0.6) {
      this.stride += dt * p.speed * 0.85;
      if (this.stride >= Math.PI) {
        this.stride -= Math.PI;
        this.burst(cfg.step.freq + Math.random() * 120, 1.2, cfg.step.level * Math.min(1, p.speed / 8), 0.09);
      }
    }
    // a wall run steps too, a little brighter and louder than a sprint, against the wall
    if (p.onWall) {
      this.stride += dt * p.speed * 0.95;
      if (this.stride >= Math.PI) {
        this.stride -= Math.PI;
        this.burst(cfg.step.freq * 1.6, 1.4, cfg.step.level * 1.2, 0.08);
      }
    }
    // the landing: a thud by how hard
    if (p.onGround && !this.wasGround) {
      const k = Math.min(1, p.landingSpeed / 14);
      if (k > 0.1) this.burst(140, 0.9, cfg.land.level * k, 0.25, "lowpass");
    }
    this.wasGround = p.onGround;
    // the slide's hiss, while it lasts
    if (p.sliding && !this.wasSliding) this.burst(3000, 0.7, cfg.slide.level, 0.2, "highpass");
    this.wasSliding = p.sliding;
    this.slide!.gain.gain.setTargetAtTime(p.sliding ? cfg.slide.level * 0.5 * Math.min(1, p.speed / 14) : 0, t, 0.05);
    // the wind: louder and higher the faster you go, in the air most
    const v = Math.hypot(p.vel.x, p.vel.y, p.vel.z);
    const w = Math.max(0, (v - 6) / 20);
    this.wind!.gain.gain.setTargetAtTime(Math.min(1, w) * cfg.wind.level * (p.onGround ? 0.6 : 1), t, 0.15);
    this.wind!.filter.frequency.setTargetAtTime(300 + v * 45, t, 0.2);
    this.whir!.gain.gain.setTargetAtTime(p.onZip ? cfg.zip.level : 0, t, 0.06);
    this.whir!.osc.frequency.setTargetAtTime(70 + p.speed * 9, t, 0.1);
  }

  /** paused: the loops (wind, slide, rope) fall silent, or the last frame's slide would hiss on behind the menu */
  pause(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const loop of [this.wind, this.slide, this.whir]) loop?.gain.gain.setTargetAtTime(0, t, 0.05);
  }

  /** a piece of tech the controller named: a jump's push, a superglide's chime, a miss's buzz */
  tech(name: string, good: boolean): void {
    if (!this.ctx) return;
    if (name === "SUPERGLIDE") this.tone(660, 1320, 0.18, 0.25, "triangle");
    else if (name === "WALLBOUNCE" || name === "WALL KICK") this.burst(900, 1.5, 0.35, 0.12);
    else if (name === "DOUBLE JUMP") this.burst(1600, 0.8, 0.3, 0.16, "highpass");
    else if (!good) this.tone(220, 180, 0.05, 0.12, "square");
  }

  pad(): void {
    this.tone(180, 720, 0.25, 0.35, "sine");
    this.burst(500, 0.6, 0.3, 0.3);
  }

  ability(e: AbilityEvent): void {
    if (!this.ctx) return;
    switch (e.kind) {
      case "dash":
        this.burst(2200, 0.6, 0.5, 0.18, "highpass");
        this.tone(900, 300, 0.12, 0.18, "sawtooth");
        break;
      case "grapple":
        this.tone(400, 1400, 0.14, 0.2, "square");
        break;
      case "leap":
      case "slamUp":
        this.burst(300, 0.6, 0.6, 0.5, "lowpass");
        this.tone(200, 500, 0.12, 0.4);
        break;
      case "slamDown":
        this.tone(600, 150, 0.12, 0.3, "sawtooth");
        break;
      case "slamLand":
        this.burst(90, 0.7, 1, 0.6, "lowpass");
        this.tone(120, 40, 0.4, 0.5);
        break;
      case "refused":
        this.tone(200, 160, 0.06, 0.12, "square");
        break;
      default:
        break;
    }
  }
}
