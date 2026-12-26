import * as THREE from 'three';
import { PALETTE } from './palette';

/** Only the overlay's camera sees this layer. */
export const HINT_LAYER = 1;
/** Width of the line around the shape, in page pixels. */
const LINE = 1.75;

/**
 * Draws the missing part as a see-through shape with a line around it, on top of the car.
 * The part goes to its own picture first, so the whole of it fades evenly and the line follows its outer edge.
 */
export class HintOverlay {
  private readonly picture = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly page = new THREE.Scene();
  private readonly pageCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new THREE.Vector2();
  private readonly clear = new THREE.Color();

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          picture: { value: this.picture.texture },
          texel: { value: new THREE.Vector2() },
          fill: { value: 0 },
          line: { value: new THREE.Color(PALETTE.ink) },
        },
        vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `
          varying vec2 at;
          uniform sampler2D picture;
          uniform vec2 texel;
          uniform float fill;
          uniform vec3 line;
          void main() {
            vec4 part = texture2D(picture, at);
            float near = part.a;
            for (int i = 0; i < 16; i++) {
              float turn = float(i) * 0.3926991;
              near = max(near, texture2D(picture, at + vec2(cos(turn), sin(turn)) * texel).a);
            }
            float edge = near * (1.0 - part.a);
            float inside = part.a * fill;
            float alpha = edge + inside;
            if (alpha < 0.004) discard;
            vec3 clay = part.rgb / max(part.a, 0.001);
            gl_FragColor = vec4((line * edge + clay * inside) / alpha, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.quad.frustumCulled = false;
    this.page.add(this.quad);
  }

  /** `fill` is how solid the inside of the shape is, from 0 to 1. */
  render(scene: THREE.Scene, camera: THREE.Camera, fill: number): void {
    const { renderer } = this;
    renderer.getDrawingBufferSize(this.size);
    if (this.picture.width !== this.size.x || this.picture.height !== this.size.y) this.picture.setSize(this.size.x, this.size.y);
    const uniforms = this.quad.material.uniforms;
    const reach = LINE * renderer.getPixelRatio();
    (uniforms.texel!.value as THREE.Vector2).set(reach / this.size.x, reach / this.size.y);
    uniforms.fill!.value = fill;

    const layers = camera.layers.mask;
    const { autoClear } = renderer;
    const shadows = renderer.shadowMap.autoUpdate;
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    const { background } = scene;

    scene.background = null;
    camera.layers.set(HINT_LAYER);
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.picture);
    renderer.clear();
    renderer.render(scene, camera);

    renderer.setRenderTarget(null);
    renderer.autoClear = false;
    renderer.render(this.page, this.pageCamera);

    renderer.autoClear = autoClear;
    renderer.setClearColor(this.clear, clearAlpha);
    renderer.shadowMap.autoUpdate = shadows;
    camera.layers.mask = layers;
    scene.background = background;
  }

  dispose(): void {
    this.picture.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
