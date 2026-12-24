import * as THREE from 'three';

export interface RevealUniforms {
  radius: { value: number };
  origin: { value: THREE.Vector2 };
  soft: { value: number };
  invert: { value: number };
  enabled: { value: number };
}

const patched = new WeakSet<THREE.Material>();

export function createRevealUniforms(invert = 0): RevealUniforms {
  return {
    radius: { value: 1e6 },
    origin: { value: new THREE.Vector2() },
    soft: { value: 56 },
    invert: { value: invert },
    enabled: { value: 0 },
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
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRevealWorld;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vRevealWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRevealWorld;
uniform float uRevealRadius;
uniform vec2 uRevealOrigin;
uniform float uRevealSoft;
uniform float uRevealInvert;
uniform float uRevealEnabled;`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if (uRevealEnabled > 0.5) {
  float revealDist = length(vRevealWorld.xz - uRevealOrigin);
  float revealEdge = smoothstep(uRevealRadius - uRevealSoft, uRevealRadius + uRevealSoft, revealDist);
  float revealKeep = mix(1.0 - revealEdge, revealEdge, uRevealInvert);
  if (revealKeep < 0.02) discard;
}`,
      );
  };
  material.customProgramCacheKey = () => `reveal-${uniforms.invert.value}`;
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
  uniforms.radius.value = radius;
  uniforms.origin.value.set(originX, originZ);
  uniforms.enabled.value = enabled ? 1 : 0;
}
