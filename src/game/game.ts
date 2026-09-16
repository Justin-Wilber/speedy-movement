// The game: one loop that reads the input, steps the controller and whatever is in flight, moves the camera, and draws.
// Every system it wires together keeps its own state; this file is the order they run in each frame and the glue
// between them, and nothing else.
import * as THREE from "three";
import { Player, type MoveInput } from "../core/player";
import { Input, currentBinds, bindName, type Action } from "../input/input";
import { Renderer } from "../render/renderer";
import { WORLD_SOLIDS } from "../core/solids";
import { solidFrom } from "../core/solids";
import { MOVE } from "../core/movement";
import { ZIPLINES } from "../core/traversal";

const DEG = Math.PI / 180;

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

  constructor(canvas: HTMLCanvasElement, hudCanvas: HTMLCanvasElement | null, ui: HTMLElement | null) {
    this.renderer = new Renderer(canvas, this.scene, this.camera);
    this.input = new Input(canvas);
    this.player = new Player({ minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 });
    this.buildTestFloor();
    void hudCanvas;
    void ui;
    canvas.addEventListener("click", () => void this.input.lock());
    window.addEventListener("keydown", (e) => {
      void e;
    });
  }

  /** the first test floor: a plane, a few blocks to jump and climb, and a rope */
  private buildTestFloor(): void {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x8d939e, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor, new THREE.GridHelper(400, 400, 0x3b4252, 0x5b6272), new THREE.HemisphereLight(0xdde8ff, 0x6d6570, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(40, 80, 30);
    this.scene.add(sun);
    this.scene.background = new THREE.Color(0x9fb7d8);
    const mat = new THREE.MeshStandardMaterial({ color: 0x5a6276, roughness: 0.8 });
    for (const [x, z, w, h, d] of [
      [-6, -12, 4, 1, 4],
      [0, -14, 4, 2, 4],
      [6, -16, 4, 4, 4],
      [0, -30, 12, 8, 1],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, h / 2, z);
      this.scene.add(m);
      WORLD_SOLIDS.push(solidFrom(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h));
    }
    ZIPLINES.push({ a: new THREE.Vector3(-10, MOVE.ziplineHang + 6, -30), b: new THREE.Vector3(-10, MOVE.ziplineHang + 0.4, 10) });
    this.player.teleport(0, 0, 0, 0);
  }

  /** where the menu sends you */
  go(id: string): void {
    void id;
    void this.input.lock();
  }

  inCourse(): boolean {
    return false;
  }

  /** a key's name for the prompts: the pad's button when a controller is in hand */
  keyName(a: Action): string {
    return bindName(currentBinds()[a]?.[0] ?? "?").toUpperCase();
  }

  say(text: string): void {
    void text;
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
    this.lastFrame = t;
    if (dt <= 0) return;
    this.now += dt;
    this.fpsAvg += (1 / dt - this.fpsAvg) * 0.05;
    const input = this.input;
    const playing = input.playing;

    // ----- look -----
    if (playing) {
      const m = input.consumeMouse();
      this.player.applyMouse(m.dx, m.dy, 0.022, false);
    } else input.consumeMouse();
    const moveIn: MoveInput = playing ? input : NO_INPUT;

    // ----- the body -----
    this.player.update(dt, this.now, moveIn);

    // ----- the camera -----
    this.camera.position.copy(this.player.eyePosition());
    this.camera.position.y += this.player.viewDip;
    this.camera.quaternion.copy(this.player.orientation());
    const vfov = (2 * Math.atan(Math.tan((104 * DEG) / 2) * 0.75)) / DEG;
    if (this.camera.fov !== vfov) {
      this.camera.fov = vfov;
      this.camera.updateProjectionMatrix();
    }

    // ----- the rest of the frame -----
    this.renderer.render();
    input.endFrame();
  }

}
