// The renderer: three's WebGL renderer with filmic tone mapping, shadows from the one sun, and (where the quality
// allows) a bloom pass so the neon and the lit edges glow. Owns the canvas size and the render scale.
import * as THREE from "three";

export interface RenderQuality {
  /** the drawing buffer against the window's pixels: under 1 draws fewer pixels and scales up */
  scale: number;
  shadows: boolean;
}

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  private quality: RenderQuality = { scale: 1, shadows: true };

  constructor(
    canvas: HTMLCanvasElement,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
  ) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  setQuality(q: RenderQuality): void {
    this.quality = { ...q };
    this.gl.shadowMap.enabled = q.shadows;
    // a change of shadow setting needs the materials rebuilt with or without their shadow code
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const x of Array.isArray(m) ? m : m ? [m] : []) x.needsUpdate = true;
    });
    this.resize();
  }

  set exposure(v: number) {
    this.gl.toneMappingExposure = v;
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.gl.setPixelRatio(Math.min(2, window.devicePixelRatio) * this.quality.scale);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.gl.render(this.scene, this.camera);
  }

  /** draw calls and triangles of the last frame, for the stats line */
  get info(): { calls: number; triangles: number } {
    return { calls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles };
  }
}
