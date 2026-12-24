import * as THREE from 'three';

export interface RevealUniforms {
  radius: { value: number };
  origin: { value: THREE.Vector2 };
  soft: { value: number };
  invert: { value: number };
  enabled: { value: number };
  mode: { value: number };
  carS: { value: number };
  along: { value: number };
  halfWidth: { value: number };
  roadLength: { value: number };
}

const patched = new WeakSet<THREE.Material>();

export function createRevealUniforms(invert = 0): RevealUniforms {
  return {
    radius: { value: 1e6 },
    origin: { value: new THREE.Vector2() },
    soft: { value: 56 },
    invert: { value: invert },
    enabled: { value: 0 },
    mode: { value: 0 },
    carS: { value: 0 },
    along: { value: 1e6 },
    halfWidth: { value: 1e6 },
    roadLength: { value: 1 },
  };
}

export function patchRevealMaterial(material: THREE.Material, uniforms: RevealUniforms): void {
  if (patched.has(material)) return;
  patched.add(material);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRevealRadius = uniforms.radius;
    shader.uniforms.uRevealOrigin = uniforms.origin;
    shader.uniforms.uRevealSoft = uniforms.soft;
    shader.uniforms.uRevealInvert = uniforms.invert;
    shader.uniforms.uRevealEnabled = uniforms.enabled;
    shader.uniforms.uRevealMode = uniforms.mode;
    shader.uniforms.uRevealCarS = uniforms.carS;
    shader.uniforms.uRevealAlong = uniforms.along;
    shader.uniforms.uRevealHalfWidth = uniforms.halfWidth;
    shader.uniforms.uRevealRoadLength = uniforms.roadLength;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float roadS;
attribute float roadLat;
varying vec3 vRevealWorld;
varying float vRoadS;
varying float vRoadLat;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vRevealWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vRoadS = roadS;
vRoadLat = roadLat;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRevealWorld;
varying float vRoadS;
varying float vRoadLat;
uniform float uRevealRadius;
uniform vec2 uRevealOrigin;
uniform float uRevealSoft;
uniform float uRevealInvert;
uniform float uRevealEnabled;
uniform float uRevealMode;
uniform float uRevealCarS;
uniform float uRevealAlong;
uniform float uRevealHalfWidth;
uniform float uRevealRoadLength;`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if (uRevealEnabled > 0.5) {
  if (uRevealMode > 0.5) {
    float along = abs(vRoadS - uRevealCarS);
    along = min(along, max(0.0, uRevealRoadLength - along));
    float alongKeep = 1.0 - smoothstep(uRevealAlong - 10.0, uRevealAlong + 10.0, along);
    float latKeep = 1.0 - smoothstep(uRevealHalfWidth - 4.0, uRevealHalfWidth + 4.0, abs(vRoadLat));
    if (alongKeep < 0.02 || latKeep < 0.02) discard;
  } else {
    float revealDist = length(vRevealWorld.xz - uRevealOrigin);
    float revealEdge = smoothstep(uRevealRadius - uRevealSoft, uRevealRadius + uRevealSoft, revealDist);
    float revealKeep = mix(1.0 - revealEdge, revealEdge, uRevealInvert);
    if (revealKeep < 0.02) discard;
  }
}`,
      );
  };
  material.customProgramCacheKey = () => `reveal-${uniforms.invert.value}-${uniforms.mode.value}`;
  material.needsUpdate = true;
}

export function patchRevealTree(root: THREE.Object3D, uniforms: RevealUniforms): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh && !(node as THREE.Line).isLine) return;
    const raw = (mesh as THREE.Mesh).material;
    if (!raw) return;
    const mats = Array.isArray(raw) ? raw : [raw];
    for (const mat of mats) patchRevealMaterial(mat, uniforms);
  });
}

export function setReveal(
  uniforms: RevealUniforms,
  radius: number,
  originX: number,
  originZ: number,
  enabled: boolean,
): void {
  uniforms.mode.value = 0;
  uniforms.radius.value = radius;
  uniforms.origin.value.set(originX, originZ);
  uniforms.enabled.value = enabled ? 1 : 0;
}

export function setStripReveal(
  uniforms: RevealUniforms,
  carS: number,
  along: number,
  halfWidth: number,
  roadLength: number,
  enabled: boolean,
): void {
  uniforms.mode.value = 1;
  uniforms.carS.value = carS;
  uniforms.along.value = along;
  uniforms.halfWidth.value = halfWidth;
  uniforms.roadLength.value = Math.max(1, roadLength);
  uniforms.enabled.value = enabled ? 1 : 0;
}

export function ensureRoadRevealAttributes(geometry: THREE.BufferGeometry, roadS: number, roadLat: number): void {
  const count = geometry.getAttribute('position')?.count ?? 0;
  if (!count) return;
  if (!geometry.getAttribute('roadS')) {
    geometry.setAttribute('roadS', new THREE.Float32BufferAttribute(new Float32Array(count).fill(roadS), 1));
  }
  if (!geometry.getAttribute('roadLat')) {
    geometry.setAttribute('roadLat', new THREE.Float32BufferAttribute(new Float32Array(count).fill(roadLat), 1));
  }
}
