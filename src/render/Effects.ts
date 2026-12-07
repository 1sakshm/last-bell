import * as THREE from 'three';
import { glowTexture } from './textures';

interface Particle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
  gravity: number;
}

/** Pooled additive particles: sweat spray, sparks, canvas dust; plus shockwave rings. */
export class Effects {
  readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly geometry = new THREE.BufferGeometry();
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sizes: Float32Array;
  private readonly rings: Array<{ mesh: THREE.Mesh; life: number; maxLife: number; scale: number }> = [];
  private readonly ringGeometry = new THREE.RingGeometry(0.7, 1, 40);
  private readonly maxParticles = 600;
  private readonly glow = glowTexture();

  constructor() {
    this.positions = new Float32Array(this.maxParticles * 3);
    this.colors = new Float32Array(this.maxParticles * 3);
    this.sizes = new Float32Array(this.maxParticles);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uMap: { value: this.glow }, uScale: { value: 420 } },
      vertexShader: `
        attribute float size; attribute vec3 color; varying vec3 vColor;
        uniform float uScale;
        void main() { vColor = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uScale * size / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        uniform sampler2D uMap; varying vec3 vColor;
        void main() { float a = texture2D(uMap, gl_PointCoord).a; gl_FragColor = vec4(vColor * a, 1.0); }`,
    });
    const points = new THREE.Points(this.geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 10;
    this.group.add(points);
  }

  private spawn(position: THREE.Vector3, velocity: THREE.Vector3, life: number, size: number, color: THREE.Color, gravity = -6): void {
    if (this.particles.length >= this.maxParticles) this.particles.shift();
    this.particles.push({ position: position.clone(), velocity, life, maxLife: life, size, color, gravity });
  }

  /** Impact burst at a strike point. `direction` is the punch travel direction. */
  impact(point: THREE.Vector3, direction: THREE.Vector3, strength: number, kind: 'hit' | 'block' | 'power' | 'parry'): void {
    const count = kind === 'power' ? 70 : kind === 'hit' ? Math.round(18 + strength * 14) : kind === 'parry' ? 26 : 12;
    const base = kind === 'block' ? new THREE.Color(0.7, 0.8, 1.2) : kind === 'parry' ? new THREE.Color(0.5, 1.4, 2) : kind === 'power' ? new THREE.Color(2.2, 1.2, 0.4) : new THREE.Color(1.6, 1.5, 1.4);
    for (let index = 0; index < count; index += 1) {
      const spread = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.4 - 0.2, (Math.random() - 0.5) * 2);
      const velocity = direction.clone().multiplyScalar(2 + Math.random() * 4 * strength).add(spread.multiplyScalar(1.2 + strength));
      const color = base.clone().multiplyScalar(0.6 + Math.random() * 0.6);
      this.spawn(point, velocity, 0.25 + Math.random() * 0.45, 0.035 + Math.random() * 0.05 * (kind === 'power' ? 2 : 1), color);
    }
    // Bright core flash.
    this.spawn(point, new THREE.Vector3(), 0.12, kind === 'power' ? 0.9 : 0.42 + strength * 0.12, base.clone().multiplyScalar(1.6), 0);
    this.shockwave(point, direction, kind === 'power' ? 1.6 : kind === 'parry' ? 1.0 : 0.6 + strength * 0.25, kind);
  }

  private shockwave(point: THREE.Vector3, direction: THREE.Vector3, scale: number, kind: string): void {
    const color = kind === 'parry' ? 0x66e0ff : kind === 'power' ? 0xffa31a : kind === 'block' ? 0x9fb8ff : 0xffffff;
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.ringGeometry, material);
    mesh.position.copy(point);
    mesh.lookAt(point.clone().add(direction));
    mesh.scale.setScalar(0.05);
    this.group.add(mesh);
    this.rings.push({ mesh, life: 0.28, maxLife: 0.28, scale });
  }

  /** Dust thrown up when a fighter hits the canvas. */
  dust(point: THREE.Vector3): void {
    for (let index = 0; index < 50; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.6 + Math.random() * 1.8;
      this.spawn(
        point.clone().add(new THREE.Vector3(Math.cos(angle) * 0.3, 0.05, Math.sin(angle) * 0.3)),
        new THREE.Vector3(Math.cos(angle) * speed, 0.4 + Math.random() * 1.2, Math.sin(angle) * speed),
        0.6 + Math.random() * 0.7, 0.08 + Math.random() * 0.1, new THREE.Color(0.35, 0.32, 0.3), -1.2,
      );
    }
    this.shockwave(point.clone().setY(0.05), new THREE.Vector3(0, 1, 0), 2.6, 'block');
  }

  /** Golden confetti for a win. */
  confetti(center: THREE.Vector3): void {
    const palette = [new THREE.Color(2, 1.5, 0.4), new THREE.Color(1.8, 1.8, 1.8), new THREE.Color(0.6, 1, 2)];
    for (let index = 0; index < 220; index += 1) {
      const position = center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 9, 7 + Math.random() * 3, (Math.random() - 0.5) * 9));
      this.spawn(position, new THREE.Vector3((Math.random() - 0.5) * 0.6, -0.6 - Math.random() * 0.8, (Math.random() - 0.5) * 0.6), 4 + Math.random() * 3, 0.05 + Math.random() * 0.04, palette[index % 3].clone(), -0.15);
    }
  }

  update(delta: number): void {
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const particle = this.particles[index];
      particle.life -= delta;
      if (particle.life <= 0) { this.particles.splice(index, 1); continue; }
      particle.velocity.y += particle.gravity * delta;
      particle.velocity.multiplyScalar(1 - delta * 1.8);
      particle.position.addScaledVector(particle.velocity, delta);
      if (particle.position.y < 0.01 && particle.gravity < -1) { particle.position.y = 0.01; particle.velocity.y *= -0.2; }
    }
    const count = this.particles.length;
    for (let index = 0; index < this.maxParticles; index += 1) {
      if (index < count) {
        const particle = this.particles[index];
        const fade = particle.life / particle.maxLife;
        this.positions.set([particle.position.x, particle.position.y, particle.position.z], index * 3);
        this.colors.set([particle.color.r * fade, particle.color.g * fade, particle.color.b * fade], index * 3);
        this.sizes[index] = particle.size * (0.5 + 0.5 * fade);
      } else if (this.sizes[index] !== 0) {
        this.sizes[index] = 0;
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    this.geometry.attributes.size.needsUpdate = true;
    this.geometry.setDrawRange(0, Math.max(count, 1));
    for (let index = this.rings.length - 1; index >= 0; index -= 1) {
      const ring = this.rings[index];
      ring.life -= delta;
      const t = 1 - ring.life / ring.maxLife;
      ring.mesh.scale.setScalar(0.05 + t * ring.scale);
      (ring.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - t);
      if (ring.life <= 0) {
        this.group.remove(ring.mesh);
        (ring.mesh.material as THREE.Material).dispose();
        this.rings.splice(index, 1);
      }
    }
  }
}
