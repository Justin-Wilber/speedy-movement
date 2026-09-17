// The look every level shares: one palette, a cached material per colour, and a world-space grid on every surface.
//
// The grid is the point of the look. A movement game is about distance and height, and a surface with a metre grid
// and a heavier line every four says how far a gap is and how tall a wall is before you jump at it, the way a
// prototype level does. Every level, the lab, the courses and the city, is drawn with it, so a number learned in one
// reads the same in the others.
import * as THREE from "three";

/** the palette: surfaces stay quiet so the lit lines and the neon carry the reading */
export const PAL = {
  floor: 0x8d939e,
  wall: 0x3a4152,
  panel: 0x262b38,
  plat: 0x6f7787,
  cover: 0x9aa3b2,
  slick: 0x2b3548,
  trim: 0xff8a3d,
  cyan: 0x2ee6ff,
  magenta: 0xff4fd8,
  amber: 0xffb020,
  green: 0x7ddc8a,
  red: 0xff3b2f,
  blue: 0x3b8bff,
  violet: 0xb06bff,
  white: 0xf1efe6,
} as const;

const flats = new Map<string, THREE.MeshStandardMaterial>();
/**
 * One cached plain material per colour. Shared: a caller that wants to change or hide one clones it first, or every
 * surface of that colour changes with it.
 */
export function flat(color: number, roughness = 0.85, metalness = 0.05): THREE.MeshStandardMaterial {
  const key = `${color}/${roughness}/${metalness}`;
  let m = flats.get(key);
  if (!m) flats.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness, metalness })));
  return m;
}

const glows = new Map<string, THREE.MeshStandardMaterial>();
/** a lit surface: neon strips, edges, pads. Its emissive is over 1 so the bloom picks it up. */
export function emissive(color: number, intensity = 2): THREE.MeshStandardMaterial {
  const key = `${color}/${intensity}`;
  let m = glows.get(key);
  if (!m) glows.set(key, (m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 1, metalness: 0 })));
  return m;
}

/**
 * The grid, added to a standard material in its shader: lines every `minor` metres in world space, a stronger one
 * every `major`, on whichever two axes a face lies across (its normal picks them). World space rather than UVs, so a
 * box of any size, scaled any way, has lines a metre apart, and two boxes side by side line up.
 */
export function addGrid(m: THREE.MeshStandardMaterial, opts: { minor?: number; major?: number; strength?: number; line?: number } = {}): THREE.MeshStandardMaterial {
  const minor = opts.minor ?? 1;
  const major = opts.major ?? 4;
  const strength = opts.strength ?? 0.22;
  const line = new THREE.Color(opts.line ?? 0xffffff);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGridMinor = { value: minor };
    shader.uniforms.uGridMajor = { value: major };
    shader.uniforms.uGridStrength = { value: strength };
    shader.uniforms.uGridLine = { value: line };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGridPos;\nvarying vec3 vGridNormal;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvec4 gridWorld = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\ngridWorld = instanceMatrix * gridWorld;\n#endif\ngridWorld = modelMatrix * gridWorld;\nvGridPos = gridWorld.xyz;\nvGridNormal = normalize( mat3( modelMatrix ) * objectNormal );",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGridPos;\nvarying vec3 vGridNormal;\nuniform float uGridMinor;\nuniform float uGridMajor;\nuniform float uGridStrength;\nuniform vec3 uGridLine;\nfloat gridLine( vec2 p, float cell, float width ) {\n  vec2 g = abs( fract( p / cell - 0.5 ) - 0.5 ) * cell;\n  vec2 w = fwidth( p ) * width;\n  vec2 a = 1.0 - smoothstep( w * 0.5, w * 1.5, g );\n  return max( a.x, a.y );\n}")
      .replace(
        "#include <map_fragment>",
        "#include <map_fragment>\nvec3 gn = abs( vGridNormal );\nvec2 gp = gn.y > 0.5 ? vGridPos.xz : ( gn.x > 0.5 ? vGridPos.zy : vGridPos.xy );\nfloat gMinor = gridLine( gp, uGridMinor, 1.0 );\nfloat gMajor = gridLine( gp, uGridMajor, 2.0 );\nfloat gAll = max( gMinor * 0.45, gMajor );\ndiffuseColor.rgb = mix( diffuseColor.rgb, uGridLine, gAll * uGridStrength );",
      );
  };
  m.customProgramCacheKey = () => `grid-${minor}-${major}-${strength}-${line.getHexString()}`;
  return m;
}

const grids = new Map<string, THREE.MeshStandardMaterial>();
/** a cached gridded material in a colour */
export function gridded(color: number, roughness = 0.85, strength = 0.22): THREE.MeshStandardMaterial {
  const key = `${color}/${roughness}/${strength}`;
  let m = grids.get(key);
  if (!m) grids.set(key, (m = addGrid(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 }), { strength })));
  return m;
}

const unitBox = new THREE.BoxGeometry(1, 1, 1);
/** a box mesh w x h x d whose BASE (not middle) is at y, centred on (x, z) */
export function boxMesh(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(unitBox, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * A sign: lines of text on a dark plate, the first line as its title. Drawn once onto a canvas at a resolution set by
 * the plate's size, so a 4 m sign is as sharp as a 1 m one.
 */
export function textPanel(text: string, w: number, h: number, opts: { color?: string; back?: string; title?: string } = {}): THREE.Mesh {
  const px = 256;
  const cv = document.createElement("canvas");
  cv.width = Math.round(w * px);
  cv.height = Math.round(h * px);
  const g = cv.getContext("2d")!;
  g.fillStyle = opts.back ?? "rgba(12,14,20,0.92)";
  g.fillRect(0, 0, cv.width, cv.height);
  g.strokeStyle = opts.color ?? "#2ee6ff";
  g.lineWidth = Math.max(4, px * 0.03);
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, cv.width - g.lineWidth, cv.height - g.lineWidth);
  const [title, ...rest] = text.split("\n");
  const pad = px * 0.18;
  const titleSize = Math.min(px * 0.42, cv.height * 0.22);
  g.fillStyle = opts.title ?? opts.color ?? "#2ee6ff";
  g.font = `700 ${titleSize}px Rajdhani, Impact, sans-serif`;
  g.textBaseline = "top";
  g.fillText(title, pad, pad);
  const bodySize = titleSize * 0.46;
  g.font = `500 ${bodySize}px Inter, "Segoe UI", sans-serif`;
  g.fillStyle = "#e8edf5";
  let y = pad + titleSize * 1.25;
  // word-wrapped body, paragraph by paragraph
  for (const para of rest.join("\n").split("\n")) {
    if (!para.trim()) {
      y += bodySize * 0.6;
      continue;
    }
    let lineText = "";
    for (const word of para.split(" ")) {
      const next = lineText ? `${lineText} ${word}` : word;
      if (g.measureText(next).width > cv.width - pad * 2 && lineText) {
        g.fillText(lineText, pad, y);
        y += bodySize * 1.3;
        lineText = word;
      } else lineText = next;
    }
    if (lineText) {
      g.fillText(lineText, pad, y);
      y += bodySize * 1.3;
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true }));
  mesh.name = "sign";
  return mesh;
}

/** neon letters on nothing: a district's name over a street (no plate, the glow is the sign) */
export function neonText(text: string, h: number, color: string): THREE.Mesh {
  const px = 128;
  const cv = document.createElement("canvas");
  const g = cv.getContext("2d")!;
  const font = `700 ${px}px Rajdhani, Impact, sans-serif`;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width + px * 0.6);
  cv.width = w;
  cv.height = Math.round(px * 1.5);
  g.font = font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = color;
  g.shadowBlur = px * 0.25;
  g.fillStyle = color;
  g.fillText(text, w / 2, cv.height / 2);
  g.shadowBlur = 0;
  g.fillStyle = "#ffffff";
  g.globalAlpha = 0.55;
  g.fillText(text, w / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  mat.color.setScalar(2.2);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry((h * w) / cv.height, h), mat);
  mesh.name = "neon";
  return mesh;
}

/** diagonal hazard stripes, for the floors of pits */
export function stripeTexture(a = "#ffb020", b = "#1b1f27", stripes = 6): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const g = cv.getContext("2d")!;
  g.fillStyle = b;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = a;
  const s = 128 / stripes;
  for (let i = -stripes; i < stripes * 2; i += 2) {
    g.beginPath();
    g.moveTo(i * s, 0);
    g.lineTo((i + 1) * s, 0);
    g.lineTo((i + 1) * s - 128, 128);
    g.lineTo(i * s - 128, 128);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
