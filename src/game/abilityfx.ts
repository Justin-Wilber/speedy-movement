// What the abilities look like: a streak behind a DASH, the GRAPPLE's line while it pulls, and SLAM's ring on the floor
// under you on the way up and its shockwave on landing. Drawn only: the runtime (src/abilities/runtime.ts) has
// already moved the body, and this shows it.
import * as THREE from "three";
import cfg from "../config/abilities.json";
import { PAL } from "../world/geo";
import { solidHit } from "../core/raycast";
import type { AbilityEvent, AbilityRuntime } from "../abilities/runtime";
import type { Player } from "../core/player";

interface Fading {
  obj: THREE.Mesh;
  born: number;
  life: number;
  grow?: number;
}

const DOWN = new THREE.Vector3(0, -1, 0);

export class AbilityFx {
  private fading: Fading[] = [];
  private line: THREE.Mesh;
  private lineTo: THREE.Vector3 | null = null;
  private ring: THREE.Mesh;

  constructor(private scene: THREE.Scene) {
    this.line = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), new THREE.MeshBasicMaterial({ color: PAL.cyan, toneMapped: false }));
    this.line.visible = false;
    scene.add(this.line);
    // the ring a SLAM lands with, on the floor under you while you are up: you see where it will come down
    const r = cfg.slam.radius;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.16, r, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.ring.add(new THREE.Mesh(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide })));
    this.ring.visible = false;
    this.ring.renderOrder = 5;
    scene.add(this.ring);
  }

  show(e: AbilityEvent, now: number): void {
    switch (e.kind) {
      case "dash": {
        // a streak along the way you went, fading
        const len = e.from.distanceTo(e.to);
        if (len < 0.5) break;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.02, len, 8, 1, true), new THREE.MeshBasicMaterial({ color: PAL.cyan, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }));
        const a = e.from.clone().setY(e.from.y + 1);
        const b = e.to.clone().setY(e.to.y + 1);
        m.position.copy(a).add(b).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        this.scene.add(m);
        this.fading.push({ obj: m, born: now, life: 0.35 });
        break;
      }
      case "grapple":
        this.lineTo = e.to.clone();
        break;
      case "grappleEnd":
        this.lineTo = null;
        break;
      case "slamLand": {
        // a shockwave across the floor
        const m = new THREE.Mesh(new THREE.RingGeometry(0.6, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAL.magenta, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
        m.position.copy(e.at).setY(e.at.y + 0.05);
        this.scene.add(m);
        this.fading.push({ obj: m, born: now, life: 0.5, grow: cfg.slam.radius });
        break;
      }
      default:
        break;
    }
  }

  update(now: number, p: Player, rt: AbilityRuntime): void {
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const f = this.fading[i];
      const t = (now - f.born) / f.life;
      if (t >= 1) {
        f.obj.removeFromParent();
        f.obj.geometry.dispose();
        (f.obj.material as THREE.Material).dispose();
        this.fading.splice(i, 1);
        continue;
      }
      (f.obj.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      if (f.grow) f.obj.scale.setScalar(1 + t * f.grow);
    }
    if (this.lineTo && rt.pull) {
      const a = p.pos.clone().setY(p.pos.y + 1.3);
      const b = this.lineTo;
      this.line.visible = true;
      this.line.position.copy(a).add(b).multiplyScalar(0.5);
      this.line.scale.set(1, a.distanceTo(b), 1);
      this.line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    } else {
      this.line.visible = false;
      this.lineTo = null;
    }
    if (rt.slamming && !p.onGround) {
      const eye = p.pos.clone().setY(p.pos.y + 0.5);
      const below = solidHit(eye, DOWN, 200);
      const floor = Number.isFinite(below) ? eye.y - below : 0;
      this.ring.position.set(p.pos.x, floor + 0.04, p.pos.z);
      this.ring.visible = true;
    } else this.ring.visible = false;
  }
}
