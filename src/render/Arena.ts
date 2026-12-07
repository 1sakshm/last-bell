import * as THREE from 'three';
import type { AssetBundle } from '../assets';
import { GAME_CONFIG } from '../game/config';
import { apronTexture, crowdTexture, glowTexture, JumbotronScreen, ledTexture, ringPrintTexture } from './textures';

export const RING = GAME_CONFIG.ring.halfWidth;
export const POST = RING + 0.18;
export const FLOOR_Y = -1.15;
const ROPE_HEIGHTS = [0.5, 0.92, 1.34, 1.76];

interface CrowdMember { x: number; y: number; z: number; rotation: number; scale: number; phase: number; energy: number }

export interface ArenaQuality { crowd: number; shadows: boolean }

/**
 * Venue: ring, lighting rig, volumetric beams, crowd, LED boards and the
 * centre-hung scoreboard. Everything is procedural apart from optional textures.
 */
export class Arena {
  readonly group = new THREE.Group();
  readonly keyLight: THREE.SpotLight;
  readonly jumbotron = new JumbotronScreen();
  private readonly beams: THREE.Mesh[] = [];
  private readonly beamMaterial: THREE.ShaderMaterial;
  private readonly spots: THREE.SpotLight[] = [];
  private readonly rimLights: THREE.SpotLight[] = [];
  private readonly ropes: Array<{ mesh: THREE.Mesh; base: THREE.Vector3[]; side: number; level: number }> = [];
  private readonly ledMaterial: THREE.MeshBasicMaterial;
  private readonly ledTexture: THREE.CanvasTexture;
  private crowdMesh?: THREE.InstancedMesh;
  private crowd: CrowdMember[] = [];
  private readonly crowdDummy = new THREE.Object3D();
  private flashes!: THREE.Points;
  private flashLife!: Float32Array;
  private readonly sweepers: THREE.SpotLight[] = [];
  private time = 0;
  private excitement = 0.3;
  private ropeShake = 0;
  private ropeShakeSide = 0;
  private lightsLevel = 1;
  private lightsTarget = 1;
  private readonly glow = glowTexture();

  constructor(private readonly assets: AssetBundle, quality: ArenaQuality) {
    this.group.name = 'arena';
    const hemisphere = new THREE.HemisphereLight(0x8aa4d6, 0x0b0a0e, 0.38);
    this.group.add(hemisphere);

    // Main overhead key light: the only shadow caster.
    this.keyLight = new THREE.SpotLight(0xfff0dc, 125, 26, Math.PI / 4.6, 0.6, 1.6);
    this.keyLight.position.set(0, 11.5, 0.6);
    this.keyLight.target.position.set(0, 0, 0);
    this.keyLight.castShadow = quality.shadows;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.03;
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 20;
    this.group.add(this.keyLight, this.keyLight.target);

    // Four truss spots crossing over the ring.
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const spot = new THREE.SpotLight(0xdfe8ff, 70, 24, Math.PI / 7.5, 0.6, 1.5);
      spot.position.set(x * 5.4, 9.2, z * 5.4);
      spot.target.position.set(-x * 1.2, 0, -z * 1.2);
      this.group.add(spot, spot.target);
      this.spots.push(spot);
    }
    // Coloured rim lights from each fighter's corner.
    const blue = new THREE.SpotLight(0x3f7dff, 140, 22, Math.PI / 6, 0.7, 1.4);
    blue.position.set(7.5, 3.6, 7.5);
    blue.target.position.set(0, 1.2, 0);
    const red = new THREE.SpotLight(0xff3a48, 140, 22, Math.PI / 6, 0.7, 1.4);
    red.position.set(-7.5, 3.6, -7.5);
    red.target.position.set(0, 1.2, 0);
    this.rimLights.push(blue, red);
    this.group.add(blue, blue.target, red, red.target);
    // Sweeping crowd lights for walkouts and finishes.
    for (const color of [0xf1be4b, 0x3f8cff, 0xe8414f]) {
      const sweeper = new THREE.SpotLight(color, 0, 40, Math.PI / 14, 0.5, 1.2);
      sweeper.position.set(0, 13, 0);
      this.group.add(sweeper, sweeper.target);
      this.sweepers.push(sweeper);
    }

    this.beamMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0xfff1d8) }, uIntensity: { value: 0.16 } },
      vertexShader: `
        varying float vHeight; varying vec3 vNormalV; varying vec3 vViewDir; varying float vDepth;
        void main() {
          vHeight = uv.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDepth = -mv.z;
          vNormalV = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uIntensity;
        varying float vHeight; varying vec3 vNormalV; varying vec3 vViewDir; varying float vDepth;
        void main() {
          float edge = pow(abs(dot(vNormalV, vViewDir)), 2.2);
          float fade = smoothstep(0.0, 0.6, vHeight) * (0.25 + 0.75 * vHeight);
          float near = smoothstep(3.0, 9.0, vDepth);
          gl_FragColor = vec4(uColor * edge * fade * near * uIntensity, 1.0);
        }`,
    });

    this.buildRing();
    this.buildTruss();
    this.buildFloorAndBarrier();
    this.buildCrowd(quality.crowd);
    this.buildFlashes();
    this.ledTexture = ledTexture();
    this.ledMaterial = new THREE.MeshBasicMaterial({ map: this.ledTexture, toneMapped: false });
    this.buildLedBoards();
    this.buildJumbotron();
    this.addProp('punchingBag', 2.1, new THREE.Vector3(-6.7, FLOOR_Y, 6.7));
    this.addProp('speedBag', 0.7, new THREE.Vector3(6.9, FLOOR_Y + 1.3, -6.9));
  }

  /** Gym props in the far corners, normalised from their source bounds. */
  private addProp(key: string, height: number, position: THREE.Vector3): void {
    const source = this.assets.models[key];
    if (!source) return;
    const prop = source.clone(true);
    const size = new THREE.Box3().setFromObject(prop).getSize(new THREE.Vector3());
    prop.scale.setScalar(height / Math.max(size.y, 0.001));
    prop.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(prop);
    const center = bounds.getCenter(new THREE.Vector3());
    prop.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z)).add(position);
    this.group.add(this.shadow(prop));
  }

  private shadow<T extends THREE.Object3D>(object: T, cast = true, receive = true): T {
    object.traverse((child) => { if (child instanceof THREE.Mesh) { child.castShadow = cast; child.receiveShadow = receive; } });
    return object;
  }

  private buildRing(): void {
    const size = RING * 2;
    // Canvas with fabric texture + printed emblem.
    const fabric = this.assets.textures.ringFloor ?? this.assets.textures.canvas;
    const fabricNormal = this.assets.textures.ringFloorNormal ?? this.assets.textures.canvasNormal;
    if (fabric) fabric.repeat.set(4, 4);
    if (fabricNormal) fabricNormal.repeat.set(4, 4);
    const canvas = new THREE.Mesh(
      new THREE.BoxGeometry(size + 0.7, 0.22, size + 0.7),
      new THREE.MeshStandardMaterial({ color: fabric ? 0x8f9cad : 0x4a5568, map: fabric, normalMap: fabricNormal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.92 }),
    );
    canvas.position.y = -0.11;
    canvas.receiveShadow = true;
    this.group.add(canvas);
    const print = new THREE.Mesh(
      new THREE.PlaneGeometry(size + 0.7, size + 0.7),
      new THREE.MeshStandardMaterial({ map: ringPrintTexture(), transparent: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    print.rotation.x = -Math.PI / 2;
    print.position.y = 0.003;
    print.receiveShadow = true;
    this.group.add(print);

    // Apron skirt.
    const apronMap = apronTexture();
    apronMap.repeat.set(2, 1);
    const apronMaterial = new THREE.MeshStandardMaterial({ map: apronMap, roughness: 0.75, metalness: 0.05 });
    const apronHeight = -FLOOR_Y - 0.22;
    for (let side = 0; side < 4; side += 1) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(size + 0.7, apronHeight), apronMaterial);
      const angle = side * Math.PI / 2;
      panel.position.set(Math.sin(angle) * (RING + 0.351), -0.22 - apronHeight / 2, Math.cos(angle) * (RING + 0.351));
      panel.rotation.y = angle;
      panel.receiveShadow = true;
      this.group.add(panel);
    }

    // Posts and turnbuckle pads: blue (player), red (opponent), white neutrals.
    const postMaterial = new THREE.MeshStandardMaterial({ color: 0xc9ced8, metalness: 0.85, roughness: 0.28 });
    const pads: Array<[number, number, number]> = [[1, 1, 0x1f5fd6], [-1, -1, 0xc81e2c], [1, -1, 0xeeeeee], [-1, 1, 0xeeeeee]];
    for (const [sx, sz, color] of pads) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 2.3, 14), postMaterial);
      post.position.set(sx * POST, 0.98, sz * POST);
      this.group.add(this.shadow(post));
      const padMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: color, emissiveIntensity: color === 0xeeeeee ? 0.02 : 0.12 });
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.55, 0.26), padMaterial);
      pad.position.set(sx * (POST - 0.12), 1.13, sz * (POST - 0.12));
      pad.rotation.y = Math.PI / 4;
      this.group.add(this.shadow(pad));
    }
    // Corner stools for the breaks.
    for (const [sx, sz] of [[1, 1], [-1, -1]] as const) {
      const stool = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.6 });
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.07, 18), wood);
      seat.position.y = 0.62;
      stool.add(seat);
      for (let leg = 0; leg < 3; leg += 1) {
        const angle = leg / 3 * Math.PI * 2;
        const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.62, 6), postMaterial);
        legMesh.position.set(Math.cos(angle) * 0.18, 0.31, Math.sin(angle) * 0.18);
        stool.add(legMesh);
      }
      stool.position.set(sx * (POST + 0.65), 0, sz * (POST + 0.65));
      stool.position.y = FLOOR_Y;
      stool.visible = true;
      this.group.add(this.shadow(stool));
    }

    // Ropes: slightly sagging tubes, rebuilt every frame when shaken.
    const ropeMaterials = [0xf2f2f4, 0xc81e2c, 0xf2f2f4, 0x1f5fd6].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.05 }));
    const corners = [[POST, POST], [POST, -POST], [-POST, -POST], [-POST, POST]];
    for (let side = 0; side < 4; side += 1) {
      const [ax, az] = corners[side];
      const [bx, bz] = corners[(side + 1) % 4];
      ROPE_HEIGHTS.forEach((height, level) => {
        const base: THREE.Vector3[] = [];
        for (let index = 0; index <= 12; index += 1) {
          const t = index / 12;
          const sag = Math.sin(t * Math.PI) * 0.06;
          base.push(new THREE.Vector3(ax + (bx - ax) * t, height - sag, az + (bz - az) * t));
        }
        const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(base), 24, 0.032, 8, false), ropeMaterials[level]);
        mesh.castShadow = true;
        this.group.add(mesh);
        this.ropes.push({ mesh, base, side, level });
      });
    }
    // Steps up to the blue corner.
    const steps = new THREE.Group();
    for (let index = 0; index < 4; index += 1) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.42), new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.7, metalness: 0.2 }));
      step.position.set(0, FLOOR_Y + 0.14 + index * 0.28, (3 - index) * 0.4);
      steps.add(step);
    }
    steps.position.set(POST + 0.95, 0, POST - 1.6);
    steps.rotation.y = Math.PI / 2;
    this.group.add(this.shadow(steps));
  }

  private buildTruss(): void {
    const truss = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x1b1d24, metalness: 0.8, roughness: 0.4 });
    const span = 6.2;
    const height = 9.6;
    for (let side = 0; side < 4; side += 1) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 0.4, 0.32, 0.32), metal);
      const angle = side * Math.PI / 2;
      beam.position.set(Math.sin(angle) * span, height, Math.cos(angle) * span);
      beam.rotation.y = angle + Math.PI / 2;
      truss.add(beam);
    }
    // Emissive light panels underneath (picked up by bloom).
    const panelMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3dc).multiplyScalar(2.2), toneMapped: false });
    const housing = new THREE.MeshStandardMaterial({ color: 0x0c0d11, metalness: 0.6, roughness: 0.5 });
    for (let index = 0; index < 16; index += 1) {
      const side = Math.floor(index / 4);
      const along = (index % 4 - 1.5) * 2.6;
      const angle = side * Math.PI / 2;
      const x = Math.sin(angle) * span + Math.cos(angle) * along;
      const z = Math.cos(angle) * span - Math.sin(angle) * along;
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.45, 14), housing);
      can.position.set(x, height - 0.38, z);
      truss.add(can);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.2, 18), panelMaterial);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(x, height - 0.61, z);
      truss.add(lens);
      // Volumetric beam toward the ring.
      if (index % 2 === 0) {
        const target = new THREE.Vector3(x * 0.25, 0, z * 0.25);
        const start = new THREE.Vector3(x, height - 0.6, z);
        const length = start.distanceTo(target);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 1.1, length, 24, 1, true), this.beamMaterial);
        beam.position.copy(start).add(target).multiplyScalar(0.5);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), target.clone().sub(start).normalize());
        beam.renderOrder = 5;
        this.beams.push(beam);
        truss.add(beam);
      }
    }
    // Cables up into the dark.
    for (const [x, z] of [[-span, -span], [span, -span], [span, span], [-span, span]]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 14, 4), metal);
      cable.position.set(x, height + 7, z);
      truss.add(cable);
    }
    this.group.add(truss);
  }

  private buildFloorAndBarrier(): void {
    const venue = this.assets.textures.venueFloor;
    if (venue) venue.repeat.set(14, 14);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(42, 64),
      new THREE.MeshStandardMaterial({ color: venue ? 0x3a3f48 : 0x121419, map: venue, roughness: 0.55, metalness: 0.15 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y;
    floor.receiveShadow = true;
    this.group.add(floor);
    // Glossy ringside carpet.
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(17, 17), new THREE.MeshStandardMaterial({ color: 0x0c0d12, roughness: 0.35, metalness: 0.2 }));
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.y = FLOOR_Y + 0.005;
    carpet.receiveShadow = true;
    this.group.add(carpet);
    // Press tables.
    const tableMaterial = new THREE.MeshStandardMaterial({ color: 0x14151b, roughness: 0.5 });
    const screenMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x6fa8ff).multiplyScalar(1.4), toneMapped: false });
    for (let index = 0; index < 6; index += 1) {
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.75, 0.6), tableMaterial);
      const x = (index - 2.5) * 1.8;
      table.position.set(x, FLOOR_Y + 0.375, -(RING + 1.7));
      this.group.add(this.shadow(table));
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), screenMaterial);
      screen.position.set(x - 0.3, FLOOR_Y + 0.9, -(RING + 1.62));
      screen.rotation.x = -0.25;
      screen.rotation.y = Math.PI;
      this.group.add(screen);
    }
  }

  private buildLedBoards(): void {
    const distance = 8.4;
    for (let side = 0; side < 4; side += 1) {
      const angle = side * Math.PI / 2;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(17, 0.9, 0.25), new THREE.MeshStandardMaterial({ color: 0x08080b, roughness: 0.6 }));
      frame.position.set(Math.sin(angle) * distance, FLOOR_Y + 0.45, Math.cos(angle) * distance);
      frame.rotation.y = angle;
      this.group.add(frame);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(16.6, 0.6), this.ledMaterial);
      board.position.set(Math.sin(angle) * (distance - 0.13), FLOOR_Y + 0.47, Math.cos(angle) * (distance - 0.13));
      board.rotation.y = angle + Math.PI;
      this.group.add(board);
    }
    this.ledTexture.repeat.set(2.5, 1);
  }

  private buildCrowd(count: number): void {
    // Tiered stands.
    const standMaterial = new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.9 });
    for (let side = 0; side < 4; side += 1) {
      const angle = side * Math.PI / 2;
      for (let tier = 0; tier < 9; tier += 1) {
        const distance = 9.6 + tier * 1.05;
        const width = 19 + tier * 2.1;
        const step = new THREE.Mesh(new THREE.BoxGeometry(width, 0.5 + tier * 0.55, 1.05), standMaterial);
        step.position.set(Math.sin(angle) * distance, FLOOR_Y + (0.5 + tier * 0.55) / 2, Math.cos(angle) * distance);
        step.rotation.y = angle;
        step.receiveShadow = true;
        this.group.add(step);
      }
    }
    const material = new THREE.MeshStandardMaterial({ map: crowdTexture(), transparent: true, alphaTest: 0.35, roughness: 0.95, side: THREE.DoubleSide });
    const geometry = new THREE.PlaneGeometry(0.72, 0.9);
    geometry.translate(0, 0.45, 0);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const palette = [0x2b2f3a, 0x3a2f2f, 0x23303b, 0x3b3424, 0x2f2a3a, 0x1f2430, 0x463a35, 0x5a2a2e, 0x24384f];
    const color = new THREE.Color();
    let index = 0;
    let seed = 1337;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    while (index < count) {
      const side = index % 4;
      const tier = Math.floor(rnd() * 9);
      const angle = side * Math.PI / 2;
      const width = 19 + tier * 2.1;
      const along = (rnd() - 0.5) * (width - 1.2);
      const distance = 9.6 + tier * 1.05 + (rnd() - 0.5) * 0.3;
      const x = Math.sin(angle) * distance + Math.cos(angle) * along;
      const z = Math.cos(angle) * distance - Math.sin(angle) * along;
      const y = FLOOR_Y + 0.5 + tier * 0.55;
      this.crowd.push({ x, y, z, rotation: Math.atan2(-x, -z), scale: 0.85 + rnd() * 0.35, phase: rnd() * Math.PI * 2, energy: 0.6 + rnd() * 0.8 });
      color.setHex(palette[Math.floor(rnd() * palette.length)]).multiplyScalar(0.8 + rnd() * 0.6);
      mesh.setColorAt(index, color);
      index += 1;
    }
    this.crowdMesh = mesh;
    this.group.add(mesh);
    this.updateCrowd(0);
  }

  private buildFlashes(): void {
    const count = 60;
    const positions = new Float32Array(count * 3);
    this.flashLife = new Float32Array(count);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(count), 1));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uMap: { value: this.glow }, uScale: { value: 260 } },
      vertexShader: `
        attribute float alpha; varying float vAlpha; uniform float uScale;
        void main() { vAlpha = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uScale * alpha / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        uniform sampler2D uMap; varying float vAlpha;
        void main() { vec4 c = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vec3(3.0, 3.0, 3.2) * c.a * vAlpha, 1.0); }`,
    });
    this.flashes = new THREE.Points(geometry, material);
    this.flashes.frustumCulled = false;
    this.group.add(this.flashes);
  }

  private buildJumbotron(): void {
    const board = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.9, 3.4), new THREE.MeshStandardMaterial({ color: 0x0b0c10, metalness: 0.7, roughness: 0.35 }));
    board.add(shell);
    const screen = new THREE.MeshBasicMaterial({ map: this.jumbotron.texture, toneMapped: false, color: new THREE.Color(1.25, 1.25, 1.25) });
    for (let side = 0; side < 4; side += 1) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), screen);
      const angle = side * Math.PI / 2;
      face.position.set(Math.sin(angle) * 1.71, 0, Math.cos(angle) * 1.71);
      face.rotation.y = angle;
      board.add(face);
    }
    const ringLight = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.05, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf1be4b).multiplyScalar(2), toneMapped: false }));
    ringLight.rotation.x = Math.PI / 2;
    ringLight.position.y = -1.0;
    board.add(ringLight);
    board.position.set(0, 12.2, 0);
    this.group.add(board);
  }

  /** Crowd energy 0–1; spikes on big moments and decays. */
  excite(amount: number): void { this.excitement = Math.min(1.4, this.excitement + amount); }

  /** Dim the house for walkouts, slam the lights on for the bell. */
  setLights(level: number, immediate = false): void {
    this.lightsTarget = level;
    if (immediate) this.lightsLevel = level;
  }

  shakeRopes(x: number, z: number, amount: number): void {
    const side = Math.abs(x) > Math.abs(z) ? (x > 0 ? 0 : 2) : (z > 0 ? 3 : 1);
    this.ropeShakeSide = side;
    this.ropeShake = Math.max(this.ropeShake, amount);
  }

  flashBurst(count: number): void {
    for (let index = 0; index < count; index += 1) this.spawnFlash();
  }

  private spawnFlash(): void {
    const slot = Math.floor(Math.random() * this.flashLife.length);
    const member = this.crowd[Math.floor(Math.random() * this.crowd.length)];
    if (!member) return;
    const positions = this.flashes.geometry.getAttribute('position') as THREE.BufferAttribute;
    positions.setXYZ(slot, member.x, member.y + 0.75, member.z);
    positions.needsUpdate = true;
    this.flashLife[slot] = 1;
  }

  update(delta: number, mode: 'menu' | 'intro' | 'fight' | 'break' | 'finish'): void {
    this.time += delta;
    this.excitement = Math.max(mode === 'finish' ? 0.9 : 0.25, this.excitement - delta * 0.16);
    this.lightsLevel += (this.lightsTarget - this.lightsLevel) * (1 - Math.exp(-delta * (this.lightsTarget > this.lightsLevel ? 9 : 2.2)));
    const level = this.lightsLevel;
    this.keyLight.intensity = 125 * level;
    for (const spot of this.spots) spot.intensity = 70 * (0.35 + 0.65 * level);
    this.beamMaterial.uniforms.uIntensity.value = 0.05 + 0.08 * level;
    const sweeping = mode === 'menu' || mode === 'intro' || mode === 'finish';
    this.sweepers.forEach((sweeper, index) => {
      const target = sweeping ? 240 : 0;
      sweeper.intensity += (target - sweeper.intensity) * (1 - Math.exp(-delta * 3));
      const a = this.time * (0.35 + index * 0.12) + index * 2.1;
      sweeper.target.position.set(Math.cos(a) * 13, FLOOR_Y + 2, Math.sin(a * 1.3) * 13);
    });
    this.ledTexture.offset.x = (this.ledTexture.offset.x + delta * 0.035) % 1;
    this.updateCrowd(delta);
    this.updateFlashes(delta);
    this.updateRopes(delta);
  }

  private updateCrowd(_delta: number): void {
    const mesh = this.crowdMesh;
    if (!mesh) return;
    const dummy = this.crowdDummy;
    const excitement = this.excitement;
    for (let index = 0; index < this.crowd.length; index += 1) {
      const member = this.crowd[index];
      const energy = member.energy * excitement;
      const bounce = Math.max(0, Math.sin(this.time * (3 + member.energy * 3) + member.phase)) * 0.16 * energy;
      const standing = excitement > 0.75 ? 0.18 * Math.min(1, (excitement - 0.75) * 3) * member.energy : 0;
      dummy.position.set(member.x, member.y + bounce + standing, member.z);
      dummy.rotation.set(0, member.rotation + Math.sin(this.time * 0.7 + member.phase) * 0.08, Math.sin(this.time * 2 + member.phase) * 0.04 * energy);
      dummy.scale.setScalar(member.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private updateFlashes(delta: number): void {
    if (Math.random() < delta * (0.6 + this.excitement * 5)) this.spawnFlash();
    const alpha = this.flashes.geometry.getAttribute('alpha') as THREE.BufferAttribute;
    for (let index = 0; index < this.flashLife.length; index += 1) {
      this.flashLife[index] = Math.max(0, this.flashLife[index] - delta * 7);
      alpha.setX(index, this.flashLife[index] * this.flashLife[index]);
    }
    alpha.needsUpdate = true;
  }

  private updateRopes(delta: number): void {
    if (this.ropeShake <= 0.001) return;
    this.ropeShake = Math.max(0, this.ropeShake - delta * 1.6);
    for (const rope of this.ropes) {
      if (rope.side !== this.ropeShakeSide) continue;
      const amplitude = this.ropeShake * (0.5 + rope.level * 0.2);
      const points = rope.base.map((point, index) => {
        const t = index / (rope.base.length - 1);
        const wobble = Math.sin(t * Math.PI) * Math.sin(this.time * 26 + rope.level) * amplitude * 0.12;
        const outward = new THREE.Vector3(point.x, 0, point.z).normalize().multiplyScalar(Math.abs(wobble) * 0.6);
        return new THREE.Vector3(point.x + outward.x, point.y + wobble, point.z + outward.z);
      });
      rope.mesh.geometry.dispose();
      rope.mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.032, 8, false);
    }
  }

  setShadows(enabled: boolean): void { this.keyLight.castShadow = enabled; }
}
