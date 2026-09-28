// The camera moves with the body (src/config/camera.json): a bob in the sprint, a lean into a slide, a lean into the
// way you steer in the air, a lean off a wall you run, a roll and a dip on a landing, a kick out of a lurch, and the
// slide's wider view. None of it touches the aim: the player's yaw and pitch are where you look, and these are the
// camera's roll, height and field of view only.
import * as THREE from "three";
import cfg from "../config/camera.json";
import type { Player, MoveInput } from "../core/player";

const DEG = Math.PI / 180;
const FORWARD = new THREE.Vector3(0, 0, -1);

export type CameraMotion = "normal" | "minimal" | "off";

/** a vertical field of view from a horizontal one measured at 4:3 */
export function verticalFov(horizontal43: number): number {
  return (2 * Math.atan(Math.tan((horizontal43 * DEG) / 2) * 0.75)) / DEG;
}

export class CameraFeel {
  motion: CameraMotion = "normal";
  private bob = 0;
  private stride = 0;
  private slideLean = 0;
  private airLean = 0;
  /** the lean off a wall, -1 to 1: the HUD's streaks follow it */
  wallLean = 0;
  private readonly q = new THREE.Quaternion();

  private get scale(): number {
    return this.motion === "off" ? 0 : this.motion === "minimal" ? cfg.minimal : 1;
  }

  /**
   * Put the camera on the player for this frame: its place from the eye, its rotation from the look, then the feel on
   * top. `now` is the controller's clock (the landing and lurch times are on it).
   */
  apply(camera: THREE.PerspectiveCamera, p: Player, input: MoveInput, dt: number, now: number, fovH: number): void {
    const k = this.scale;
    camera.position.copy(p.eyePosition());
    // the landing dip lowers the eye rather than pitching it, so where you look stays where you look
    camera.position.y += p.viewDip;
    camera.quaternion.copy(p.orientation());

    // the sprint's bob, as the stride: the eye drops at each step and the view rolls a touch
    const want = p.sprinting && p.onGround && !p.sliding ? 1 : 0;
    this.bob += (want - this.bob) * Math.min(1, dt / cfg.bobIn);
    if (p.onGround && p.speed > 0.5) this.stride += dt * p.speed * cfg.stride;
    camera.position.y += -Math.abs(Math.sin(this.stride)) * cfg.bobDepth * this.bob * k;
    let roll = Math.sin(this.stride) * cfg.bobRoll * this.bob;

    // the slide: lean into the way it carries you, against where you look
    const yaw = p.yaw * DEG;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const sp = Math.hypot(p.vel.x, p.vel.z);
    const carve = p.sliding && sp > 0.5 ? Math.max(-1, Math.min(1, ((p.vel.x * rightX + p.vel.z * rightZ) / sp) * 2)) : 0;
    this.slideLean += (carve - this.slideLean) * Math.min(1, dt / (Math.abs(carve) > Math.abs(this.slideLean) ? cfg.slideIn : cfg.slideOut));
    roll += this.slideLean * cfg.slideRoll;

    // the air: lean into the way you steer, which is the wish and not the velocity
    const wish = !p.onGround && !p.climbing ? p.moveDir(input) : null;
    const airWant = wish ? Math.max(-1, Math.min(1, wish.x * rightX + wish.z * rightZ)) : 0;
    this.airLean += (airWant - this.airLean) * Math.min(1, dt / (Math.abs(airWant) > Math.abs(this.airLean) ? cfg.airIn : cfg.airOut));
    roll += this.airLean * cfg.airRoll;

    // on a wall the view leans away from it
    const wallWant = p.wallSide;
    this.wallLean += (wallWant - this.wallLean) * Math.min(1, dt / (Math.abs(wallWant) > Math.abs(this.wallLean) ? cfg.wallIn : cfg.wallOut));
    roll -= this.wallLean * cfg.wallRoll;

    // a landing: a dip by how hard, and a roll by how fast sideways
    const sinceLand = now - p.landAt;
    if (sinceLand >= 0 && sinceLand < cfg.landDipTime) {
      const hard = Math.max(0, Math.min(1, p.landingSpeed / 9));
      camera.position.y -= cfg.landDip * hard * Math.sin((1 - sinceLand / cfg.landDipTime) * Math.PI * 0.9) * k;
    }
    if (sinceLand >= 0 && sinceLand < cfg.landTime) {
      const env = 1 - sinceLand / cfg.landTime;
      roll += Math.max(-1, Math.min(1, p.landSide / 6)) * cfg.landRoll * env * env;
    }
    if (roll !== 0 && k > 0) camera.quaternion.multiply(this.q.setFromAxisAngle(FORWARD, -roll * DEG * k));

    // a lurch rolls the view a touch and settles
    const sinceLurch = now - p.lurchAt;
    if (sinceLurch >= 0 && sinceLurch < cfg.lurchTime && k > 0) {
      const env = Math.sin((1 - sinceLurch / cfg.lurchTime) * Math.PI);
      camera.quaternion.multiply(this.q.setFromAxisAngle(FORWARD, -p.lurchSide * cfg.lurchKick * env * DEG * k));
    }

    // the slide widens the view (slideFovScale), the one field-of-view change the model itself makes
    const fov = verticalFov(fovH) * (1 + p.slideFov);
    if (Math.abs(camera.fov - fov) > 1e-4) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
}
