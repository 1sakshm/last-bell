import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** Film-style finishing pass: vignette, aberration on impacts, grain, hurt desaturation. */
const FinishShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uAberration: { value: 0 },
    uVignette: { value: 1.1 },
    uDesaturate: { value: 0 },
    uTint: { value: new THREE.Vector3(0, 0, 0) },
    uGrain: { value: 0.035 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uAberration; uniform float uVignette;
    uniform float uDesaturate; uniform vec3 uTint; uniform float uGrain; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 17.0) * 43758.5453); }
    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 offset = centered * uAberration * dist;
      vec3 color;
      color.r = texture2D(tDiffuse, vUv + offset).r;
      color.g = texture2D(tDiffuse, vUv).g;
      color.b = texture2D(tDiffuse, vUv - offset).b;
      float luma = dot(color, vec3(0.299, 0.587, 0.114));
      color = mix(color, vec3(luma), uDesaturate);
      color += uTint * (0.35 + dist);
      float vignette = smoothstep(0.85, 0.2, dist * uVignette);
      color *= mix(0.35, 1.0, vignette);
      color += (hash(vUv * 900.0) - 0.5) * uGrain;
      gl_FragColor = vec4(color, 1.0);
    }`,
};

export class PostFX {
  readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly finish: ShaderPass;
  private aberration = 0;
  private tint = new THREE.Vector3();
  private time = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.4, 0.93);
    this.composer.addPass(this.bloom);
    this.finish = new ShaderPass(FinishShader);
    this.composer.addPass(this.finish);
    this.composer.addPass(new OutputPass());
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  /** A punch landed: kick chromatic aberration; red tint when you are the one hurt. */
  pulse(strength: number, hurt: boolean): void {
    this.aberration = Math.max(this.aberration, 0.012 * strength);
    if (hurt) this.tint.set(0.12 * strength, 0, 0);
  }

  flash(r: number, g: number, b: number): void { this.tint.set(r, g, b); }

  render(delta: number, health: number, reducedMotion: boolean): void {
    this.time += delta;
    this.aberration = Math.max(0, this.aberration - delta * 0.06);
    this.tint.multiplyScalar(Math.exp(-delta * 5));
    const u = this.finish.uniforms;
    u.uTime.value = this.time % 100;
    u.uAberration.value = reducedMotion ? 0 : this.aberration * 2.5;
    u.uDesaturate.value = THREE.MathUtils.clamp((35 - health) / 45, 0, 0.6);
    (u.uTint.value as THREE.Vector3).copy(reducedMotion ? new THREE.Vector3() : this.tint);
    u.uVignette.value = 1.05 + THREE.MathUtils.clamp((35 - health) / 60, 0, 0.45);
    this.composer.render(delta);
  }
}
