// The sky: an authored gradient dome with a sun (or a moon) in it, not an image. One shader with a few colour
// uniforms, so a level changes the hour by writing four colours rather than loading anything, and the fog takes its
// colour from the dome's horizon so the ground meets the sky without a seam.
import * as THREE from "three";

const vert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize( ( modelMatrix * vec4( position, 1.0 ) ).xyz - cameraPosition );
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const frag = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uSunSize;
uniform float uStars;
varying vec3 vDir;

float hash( vec3 p ) {
  p = fract( p * 0.3183099 + 0.1 );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}

void main() {
  vec3 d = normalize( vDir );
  float h = d.y;
  // the horizon band is wide and the zenith comes in late, as a real sky's does
  vec3 sky = mix( uHorizon, uZenith, pow( clamp( h, 0.0, 1.0 ), 0.55 ) );
  vec3 c = mix( sky, uGround, smoothstep( 0.0, -0.40, h ) * 0.65 );
  float cosA = dot( d, normalize( uSunDir ) );
  float disk = smoothstep( 1.0 - uSunSize * 1.5, 1.0 - uSunSize * 0.2, cosA );
  float glow = pow( max( cosA, 0.0 ), 18.0 ) * 0.22;
  float corona = pow( max( cosA, 0.0 ), 600.0 ) * 0.8;
  c += uSunColor * ( disk * 6.0 + corona + glow );
  // a few stars at night, over the horizon only
  if ( uStars > 0.0 && h > 0.05 ) {
    vec3 cell = floor( d * 260.0 );
    float s = step( 0.9965, hash( cell ) );
    c += vec3( s * uStars * smoothstep( 0.05, 0.4, h ) );
  }
  gl_FragColor = vec4( c, 1.0 );
}
`;

/** a time of day: the dome's colours, and the light it casts */
export interface Look {
  zenith: number;
  horizon: number;
  ground: number;
  sun: number;
  /** where the light comes from */
  sunDir: [number, number, number];
  /** the directional light's colour and strength */
  light: number;
  intensity: number;
  /** the hemisphere fill's sky and ground colours and strength */
  fillSky: number;
  fillGround: number;
  fill: number;
  stars: number;
  /** fog near and far, metres */
  fog: [number, number];
  exposure: number;
}

export const LOOKS: Record<"dusk" | "night", Look> = {
  // the lab: a low warm sun across a cool sky, long readable shadows
  dusk: { zenith: 0x2c4f86, horizon: 0xf0b48a, ground: 0x6d6570, sun: 0xffd6a8, sunDir: [0.72, 0.5, -0.3], light: 0xffe2c4, intensity: 2.6, fillSky: 0x9ab8e8, fillGround: 0x8a6f62, fill: 1.25, stars: 0, fog: [80, 340], exposure: 1.0 },
  // the city: a violet night, a pale moon, the neon doing the lighting
  night: { zenith: 0x05060f, horizon: 0x2a1840, ground: 0x0b0a12, sun: 0xb9c8ff, sunDir: [-0.35, 0.55, -0.6], light: 0x8ea2ff, intensity: 0.55, fillSky: 0x3a3f7a, fillGround: 0x1a1022, fill: 0.9, stars: 0.9, fog: [60, 420], exposure: 1.15 },
};

export interface Sky {
  mesh: THREE.Mesh;
  fogColor: THREE.Color;
  /** keep the dome centred on the camera */
  follow(camera: THREE.Camera): void;
  setLook(l: Look): void;
}

export function makeSky(look: Look): Sky {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() },
      uSunSize: { value: 0.0012 },
      uStars: { value: 0 },
    },
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
  mesh.scale.setScalar(400);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = "sky";
  const fogColor = new THREE.Color();
  const u = mat.uniforms;
  const sky: Sky = {
    mesh,
    fogColor,
    follow(camera) {
      mesh.position.copy(camera.position);
    },
    setLook(l) {
      (u.uZenith.value as THREE.Color).setHex(l.zenith);
      (u.uHorizon.value as THREE.Color).setHex(l.horizon);
      (u.uGround.value as THREE.Color).setHex(l.ground);
      (u.uSunColor.value as THREE.Color).setHex(l.sun);
      (u.uSunDir.value as THREE.Vector3).set(...l.sunDir).normalize();
      u.uStars.value = l.stars;
      fogColor.setHex(l.horizon).lerp(new THREE.Color(l.ground), 0.35);
    },
  };
  sky.setLook(look);
  return sky;
}
