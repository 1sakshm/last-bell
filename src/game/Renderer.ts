import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AssetBundle, ModelAsset } from '../assets';
import { cameraFov, computeCameraPose } from './camera';
import { GAME_CONFIG } from './config';
import type { FightState, FighterState, GameEvent, GameRenderer } from './types';

interface FighterRig {
  root: THREE.Group;
  body: THREE.Group;
  leftArm?: THREE.Group;
  rightArm?: THREE.Group;
  leftLeg?: THREE.Group;
  rightLeg?: THREE.Group;
  lastPosition: THREE.Vector3;
  mixer?: THREE.AnimationMixer;
  clips?: Map<string, THREE.AnimationClip>;
  currentAction?: THREE.AnimationAction;
  currentClip?: string;
  movementSpeed: number;
  missingClips: string[];
}

export interface RendererOptions {
  cameraShake: boolean;
  reducedMotion: boolean;
  quality: 'high' | 'performance';
}

export class BoxingRenderer implements GameRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 100);
  private readonly rigs: Record<'player' | 'opponent', FighterRig>;
  private visualTime = 0;
  private cameraShake = 0;
  private readonly cameraTarget = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private options: RendererOptions = { cameraShake: true, reducedMotion: false, quality: 'high' };

  constructor(container: HTMLElement, private readonly assets: AssetBundle) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.domElement.setAttribute('aria-label', '3D boxing ring');
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x070a10);
    this.scene.fog = new THREE.Fog(0x070a10, 15, 42);
    this.addArena();
    this.rigs = {
      player: this.createFighter('player', 0x1f70c1, assets.modelAssets.boxer),
      opponent: this.createFighter('opponent', 0xb82935, assets.modelAssets.opponent ?? assets.modelAssets.boxer),
    };
    this.resize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.camera.position.set(1.5, 3.4, 7);
  }

  private addArena(): void {
    const hemisphere = new THREE.HemisphereLight(0xb9d5ff, 0x111018, 1.6);
    this.scene.add(hemisphere);
    const key = new THREE.DirectionalLight(0xfff1d6, 3.2);
    key.position.set(-3, 10, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = key.shadow.camera.bottom = -8;
    key.shadow.camera.right = key.shadow.camera.top = 8;
    this.scene.add(key);
    for (const x of [-7, 7]) {
      const spot = new THREE.SpotLight(0x9ebcff, 90, 30, Math.PI / 5, 0.55, 1.4);
      spot.position.set(x, 9, -4);
      spot.target.position.set(0, 0, 0);
      this.scene.add(spot, spot.target);
    }
    if (this.assets.models.ring) this.addLoadedRing(this.assets.models.ring);
    else this.addPrimitiveRing();
    const arenaFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshStandardMaterial({ color: this.assets.textures.venueFloor ? 0x626872 : 0x0c1018, map: this.assets.textures.venueFloor, roughness: 1 }),
    );
    arenaFloor.rotation.x = -Math.PI / 2;
    if (this.assets.textures.venueFloor) this.assets.textures.venueFloor.repeat.set(18, 18);
    arenaFloor.position.y = this.assets.models.ring ? -1.5 : -0.55;
    arenaFloor.receiveShadow = true;
    this.scene.add(arenaFloor);
    this.addCrowd(arenaFloor.position.y);
    this.addVenueProp('punchingBag', 1.8, new THREE.Vector3(-7.2, arenaFloor.position.y, -2.5));
    this.addVenueProp('speedBag', 0.55, new THREE.Vector3(7.1, arenaFloor.position.y + 1.5, -2.8));
    this.addVenueProp('fighterStatic', 1.8, new THREE.Vector3(7.4, arenaFloor.position.y, 3.4));
  }

  /**
   * Stepped bleachers with an instanced crowd, so the audience reads as seated
   * people on stands instead of dark spheres floating at rope height.
   */
  private addCrowd(floorY: number): void {
    const stands = new THREE.Group();
    const stepMaterial = new THREE.MeshStandardMaterial({ color: 0x1a2030, roughness: 0.95 });
    const rowDepth = 1.5;
    const rowRise = 0.58;
    const innerX = 9.4;
    const innerZ = 8.2;
    const rows = 5;
    const seats: Array<{ x: number; y: number; z: number; color: number; scale: number }> = [];
    const palette = [0x232936, 0x2e3444, 0x38302b, 0x3f363a, 0x212d2d, 0x453930, 0x2b323d, 0x342c34];
    for (let row = 0; row < rows; row += 1) {
      const base = floorY + rowRise * row;
      const top = base + rowRise;
      const halfX = innerX + row * rowDepth;
      const halfZ = innerZ + row * rowDepth;
      const blocks: Array<[number, number, number, number]> = [
        [0, -(halfZ + rowDepth / 2), (halfX + rowDepth) * 2, rowDepth],
        [0, halfZ + rowDepth / 2, (halfX + rowDepth) * 2, rowDepth],
        [-(halfX + rowDepth / 2), 0, rowDepth, (halfZ + rowDepth) * 2],
        [halfX + rowDepth / 2, 0, rowDepth, (halfZ + rowDepth) * 2],
      ];
      for (const [cx, cz, sizeX, sizeZ] of blocks) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(sizeX, rowRise + 0.02, sizeZ), stepMaterial);
        step.position.set(cx, base + rowRise / 2, cz);
        step.receiveShadow = true;
        stands.add(step);
      }
      const seatY = top + 0.44;
      const spanX = halfX - 1.1;
      const spanZ = halfZ - 1.1;
      const along = Math.max(6, Math.round((spanX * 2) / 0.8));
      for (let line = 0; line < 2; line += 1) {
        const inset = 0.55 + line * 0.62;
        const depthX = halfX + inset;
        const depthZ = halfZ + inset;
        for (let index = 0; index < along; index += 1) {
          const t = along === 1 ? 0 : (index / (along - 1)) * 2 - 1;
          const x = t * spanX;
          const z = t * spanZ;
          const shade = 0.86 + ((index * 37 + line * 11 + row * 7) % 5) * 0.06;
          seats.push({ x, y: seatY, z: -depthZ, color: palette[(index + row * 3 + line) % palette.length], scale: shade });
          seats.push({ x, y: seatY, z: depthZ, color: palette[(index + row * 3 + line + 2) % palette.length], scale: shade });
          seats.push({ x: -depthX, y: seatY, z, color: palette[(index + row * 5 + line + 1) % palette.length], scale: shade });
          seats.push({ x: depthX, y: seatY, z, color: palette[(index + row * 5 + line + 3) % palette.length], scale: shade });
        }
      }
    }
    const count = seats.length;
    const bodies = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.17, 0.46, 3, 6),
      new THREE.MeshStandardMaterial({ roughness: 1 }),
      count,
    );
    const heads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.125, 8, 6),
      new THREE.MeshStandardMaterial({ roughness: 1 }),
      count,
    );
    const transform = new THREE.Object3D();
    const color = new THREE.Color();
    for (let index = 0; index < count; index += 1) {
      const seat = seats[index];
      transform.position.set(seat.x, seat.y + 0.4 * seat.scale, seat.z);
      transform.updateMatrix();
      bodies.setMatrixAt(index, transform.matrix);
      bodies.setColorAt(index, color.setHex(seat.color));
      transform.position.y = seat.y + 0.76 * seat.scale;
      transform.updateMatrix();
      heads.setMatrixAt(index, transform.matrix);
      heads.setColorAt(index, color.setHex(seat.color).multiplyScalar(1.35));
    }
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    stands.add(bodies, heads);
    this.scene.add(stands);
  }

  private addVenueProp(key: string, height: number, position: THREE.Vector3): void {
    const source = this.assets.models[key];
    if (!source) return;
    const prop = source.clone(true);
    const bounds = new THREE.Box3().setFromObject(prop);
    const size = bounds.getSize(new THREE.Vector3());
    prop.scale.setScalar(height / Math.max(size.y, 0.001));
    prop.updateMatrixWorld(true);
    const scaled = new THREE.Box3().setFromObject(prop);
    const center = scaled.getCenter(new THREE.Vector3());
    prop.position.sub(new THREE.Vector3(center.x, scaled.min.y, center.z)).add(position);
    prop.traverse((object) => { if (object instanceof THREE.Mesh) { object.castShadow = true; object.receiveShadow = true; } });
    this.scene.add(prop);
  }

  private addLoadedRing(source: THREE.Group): void {
    const ring = cloneSkeleton(source) as THREE.Group;
    const bounds = new THREE.Box3().setFromObject(ring);
    const size = bounds.getSize(new THREE.Vector3());
    // Source ring measurements: canvas y=.72, post tops y=2.083. Keep the
    // engine's feet at y=0 while fitting the physical ring to the play bounds.
    const sourceCanvasY = 0.72;
    const yScale = 2.6 / Math.max(2.083 - sourceCanvasY, 0.001);
    ring.scale.set((GAME_CONFIG.ring.halfWidth * 2 + 0.7) / Math.max(size.x, 0.001), yScale, (GAME_CONFIG.ring.halfDepth * 2 + 0.7) / Math.max(size.z, 0.001));
    ring.updateMatrixWorld(true);
    const scaledBounds = new THREE.Box3().setFromObject(ring);
    const center = scaledBounds.getCenter(new THREE.Vector3());
    ring.position.x -= center.x;
    ring.position.z -= center.z;
    ring.position.y += -scaledBounds.min.y - sourceCanvasY * yScale;
    ring.traverse((object) => { if (object instanceof THREE.Mesh) { object.castShadow = true; object.receiveShadow = true; } });
    this.scene.add(ring);
    const diffuse = this.assets.textures.ringFloor ?? this.assets.textures.canvas;
    const normal = this.assets.textures.ringFloorNormal ?? this.assets.textures.canvasNormal;
    if (diffuse) diffuse.repeat.set(3, 3);
    if (normal) normal.repeat.set(3, 3);
    const canvas = new THREE.Mesh(
      new THREE.PlaneGeometry(GAME_CONFIG.ring.halfWidth * 2 - 0.25, GAME_CONFIG.ring.halfDepth * 2 - 0.25),
      new THREE.MeshStandardMaterial({ color: diffuse ? 0xe6e2d8 : 0xb9c0c5, map: diffuse, normalMap: normal, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.92 }),
    );
    canvas.rotation.x = -Math.PI / 2;
    canvas.position.y = 0.015;
    canvas.receiveShadow = true;
    this.scene.add(canvas);
  }

  private addPrimitiveRing(): void {
    const floorTexture = this.assets.textures.ringFloor ?? this.assets.textures.canvas;
    if (floorTexture) floorTexture.repeat.set(2, 2);
    const canvas = new THREE.Mesh(
      new THREE.BoxGeometry(11.4, 0.3, 9.4),
      new THREE.MeshStandardMaterial({ color: floorTexture ? 0xffffff : 0xb9c0c5, map: floorTexture, roughness: 0.88 }),
    );
    canvas.position.y = -0.15;
    canvas.receiveShadow = true;
    this.scene.add(canvas);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.55, 9.8), new THREE.MeshStandardMaterial({ color: 0x141c2b, roughness: 0.8 }));
    apron.position.y = -0.42;
    this.scene.add(apron);
    const postMaterial = new THREE.MeshStandardMaterial({ color: 0xd7dce3, metalness: 0.7, roughness: 0.25 });
    const ropeMaterials = [0xc62e3d, 0xe5e7e9, 0x285c9d].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.45 }));
    for (const x of [-5.55, 5.55]) {
      for (const z of [-4.55, 4.55]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.15, 12), postMaterial);
        post.position.set(x, 0.9, z);
        post.castShadow = true;
        this.scene.add(post);
      }
    }
    const corners = [new THREE.Vector3(-5.55, 0, -4.55), new THREE.Vector3(5.55, 0, -4.55), new THREE.Vector3(5.55, 0, 4.55), new THREE.Vector3(-5.55, 0, 4.55)];
    for (let side = 0; side < 4; side += 1) {
      for (let level = 0; level < 3; level += 1) {
        const start = corners[side].clone();
        const end = corners[(side + 1) % 4].clone();
        start.y = end.y = 0.65 + level * 0.47;
        this.addRope(start, end, ropeMaterials[level]);
      }
    }
  }

  private addRope(start: THREE.Vector3, end: THREE.Vector3, material: THREE.Material): void {
    const direction = end.clone().sub(start);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, direction.length(), 8), material);
    rope.position.copy(start).add(end).multiplyScalar(0.5);
    rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    this.scene.add(rope);
  }

  private createFighter(id: 'player' | 'opponent', color: number, source?: ModelAsset): FighterRig {
    const root = new THREE.Group();
    root.name = id;
    let body: THREE.Group;
    let leftArm: THREE.Group | undefined;
    let rightArm: THREE.Group | undefined;
    let leftLeg: THREE.Group | undefined;
    let rightLeg: THREE.Group | undefined;
    let mixer: THREE.AnimationMixer | undefined;
    let clips: Map<string, THREE.AnimationClip> | undefined;
    if (source) {
      body = cloneSkeleton(source.scene) as THREE.Group;
      const removable: THREE.Object3D[] = [];
      body.traverse((object) => {
        if (/(?:Axe|Sword|Shield|Mug|Hat|Cape|Helmet)/i.test(object.name)) removable.push(object);
      });
      for (const object of removable) object.removeFromParent();
      const bounds = new THREE.Box3().setFromObject(body);
      const size = bounds.getSize(new THREE.Vector3());
      const modelScale = 2.25 / Math.max(size.y, 0.001);
      body.scale.setScalar(modelScale);
      body.updateMatrixWorld(true);
      const scaled = new THREE.Box3().setFromObject(body);
      const center = scaled.getCenter(new THREE.Vector3());
      body.position.x -= center.x;
      body.position.z -= center.z;
      body.position.y -= scaled.min.y;
      root.add(body);
      body.traverse((object) => {
        if (object instanceof THREE.Mesh) { object.castShadow = true; object.receiveShadow = true; object.frustumCulled = false; }
      });
      this.attachGloves(body, modelScale, id);
      mixer = new THREE.AnimationMixer(body);
      clips = new Map(source.animations.map((clip) => [clip.name, clip]));
    } else {
      body = new THREE.Group();
      const skin = new THREE.MeshStandardMaterial({ color: id === 'player' ? 0xa96f4d : 0x70462f, roughness: 0.75 });
      const fabric = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.75 });
      const glove = new THREE.MeshStandardMaterial({ color: id === 'player' ? 0x227bd0 : 0xce2939, roughness: 0.42 });
      const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) => {
        const part = new THREE.Mesh(geometry, material);
        part.position.set(x, y, z);
        part.castShadow = true;
        part.receiveShadow = true;
        parent.add(part);
        return part;
      };
      mesh(new THREE.CylinderGeometry(0.35, 0.43, 0.85, 12), skin, body, 0, 1.48, 0);
      mesh(new THREE.CylinderGeometry(0.39, 0.36, 0.38, 12), fabric, body, 0, 0.96, 0);
      mesh(new THREE.SphereGeometry(0.27, 16, 12), skin, body, 0, 2.16, 0);
      mesh(new THREE.SphereGeometry(0.275, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, body, 0, 2.22, 0);
      leftLeg = new THREE.Group(); rightLeg = new THREE.Group();
      leftLeg.position.set(-0.2, 0.88, 0); rightLeg.position.set(0.2, 0.88, 0);
      body.add(leftLeg, rightLeg);
      for (const leg of [leftLeg, rightLeg]) {
        mesh(new THREE.CylinderGeometry(0.12, 0.105, 0.68, 10), skin, leg, 0, -0.32, 0);
        mesh(new THREE.BoxGeometry(0.25, 0.25, 0.4), dark, leg, 0, -0.7, 0.08);
      }
      leftArm = new THREE.Group(); rightArm = new THREE.Group();
      leftArm.position.set(-0.45, 1.8, 0); rightArm.position.set(0.45, 1.8, 0);
      body.add(leftArm, rightArm);
      for (const arm of [leftArm, rightArm]) {
        mesh(new THREE.CylinderGeometry(0.105, 0.12, 0.58, 10), skin, arm, 0, -0.28, 0);
        mesh(new THREE.SphereGeometry(0.19, 12, 10), glove, arm, 0, -0.64, 0);
      }
      leftArm.rotation.x = rightArm.rotation.x = -0.65;
      root.add(body);
    }
    body.userData.baseY = body.position.y;
    this.scene.add(root);
    return { root, body, leftArm, rightArm, leftLeg, rightLeg, lastPosition: new THREE.Vector3(), mixer, clips, movementSpeed: 0, missingClips: [] };
  }

  private attachGloves(body: THREE.Group, modelScale: number, id: 'player' | 'opponent'): void {
    const source = this.assets.models.gloves;
    if (!source) return;
    source.updateMatrixWorld(true);
    for (const [side, sourceName, slotName] of [['l', 'LBoxingGloves1', 'handslot.l'], ['r', 'RBoxingGloves1', 'handslot.r']] as const) {
      const sourceNode = source.getObjectByName(sourceName);
      const slot = body.getObjectByName(slotName) ?? body.getObjectByName(`handslot${side}`)
        ?? body.getObjectByName(`hand.${side}`) ?? body.getObjectByName(`hand${side}`);
      if (!sourceNode || !slot) continue;
      const sourceMeshes: THREE.Mesh[] = [];
      sourceNode.traverse((object) => { if (object instanceof THREE.Mesh) sourceMeshes.push(object); });
      const baked = sourceMeshes.map((mesh) => ({ mesh, geometry: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld) }));
      const combined = new THREE.Box3();
      for (const part of baked) { part.geometry.computeBoundingBox(); if (part.geometry.boundingBox) combined.union(part.geometry.boundingBox); }
      if (combined.isEmpty()) continue;
      const center = combined.getCenter(new THREE.Vector3());
      const size = combined.getSize(new THREE.Vector3());
      const gloveScale = 0.48 / modelScale / Math.max(size.x, size.y, size.z, 0.001);
      const glove = new THREE.Group();
      glove.name = `LicensedGlove.${side}`;
      for (const part of baked) {
        part.geometry.translate(-center.x, -center.y, -center.z);
        part.geometry.scale(gloveScale, gloveScale, gloveScale);
        const material = (Array.isArray(part.mesh.material) ? part.mesh.material[0] : part.mesh.material).clone();
        if ('color' in material && material.color instanceof THREE.Color) material.color.lerp(new THREE.Color(id === 'player' ? 0x287fd0 : 0xc62f3d), 0.38);
        const mesh = new THREE.Mesh(part.geometry, material);
        mesh.castShadow = true;
        glove.add(mesh);
      }
      glove.rotation.set(Math.PI / 2, 0, side === 'l' ? Math.PI : 0);
      glove.position.set(0, 0.025, 0.035);
      slot.add(glove);
    }
  }

  private updateFighter(rig: FighterRig, fighter: FighterState, state: Readonly<FightState>, delta: number): void {
    const movement = delta > 0 ? rig.lastPosition.distanceTo(new THREE.Vector3(fighter.position.x, 0, fighter.position.z)) / delta : 0;
    const walk = Math.min(1, movement / 2.5);
    rig.root.position.set(fighter.position.x, 0, fighter.position.z);
    rig.root.rotation.y = fighter.facing;
    rig.lastPosition.set(fighter.position.x, 0, fighter.position.z);
    rig.movementSpeed = movement;
    if (rig.mixer) {
      rig.root.rotation.z = THREE.MathUtils.lerp(rig.root.rotation.z, 0, 1 - Math.exp(-delta * 12));
      rig.body.position.y = rig.body.userData.baseY as number;
      this.updateAnimation(rig, fighter, state);
      rig.mixer.update(delta);
      return;
    }
    const down = state.knockedDown === fighter.id;
    const weave = fighter.dodgeRemaining > 0 ? fighter.dodgeDirection * 0.28 : 0;
    rig.root.rotation.z = THREE.MathUtils.lerp(rig.root.rotation.z, down ? -1.42 : weave, 1 - Math.exp(-delta * 10));
    const bob = Math.sin(this.visualTime * 10) * 0.035 * walk + Math.sin(this.visualTime * 2.7) * 0.012;
    rig.body.position.y = (rig.body.userData.baseY as number) + bob;
    rig.body.rotation.x = fighter.stunRemaining > 0 ? Math.sin(this.visualTime * 32) * 0.055 : 0;
    rig.body.rotation.y = 0;
    if (rig.leftLeg && rig.rightLeg) {
      rig.leftLeg.rotation.x = Math.sin(this.visualTime * 10) * 0.48 * walk;
      rig.rightLeg.rotation.x = -rig.leftLeg.rotation.x;
    }
    if (!rig.leftArm || !rig.rightArm) {
      if (fighter.attack) rig.body.rotation.y = Math.sin(Math.min(1, fighter.attack.elapsed / 0.35) * Math.PI) * (fighter.attack.kind === 'jab' ? -0.35 : 0.45);
      return;
    }
    const guard = fighter.blocking ? -1.28 : -0.65;
    rig.leftArm.rotation.set(guard + Math.sin(this.visualTime * 2.5) * 0.025, 0, fighter.blocking ? -0.2 : 0);
    rig.rightArm.rotation.set(guard - Math.sin(this.visualTime * 2.5) * 0.025, 0, fighter.blocking ? 0.2 : 0);
    const attack = fighter.attack;
    if (!attack) return;
    const tuning = GAME_CONFIG.attacks[attack.kind];
    const duration = tuning.startup + tuning.active + tuning.recovery;
    const strike = Math.sin(Math.PI * Math.min(1, attack.elapsed / duration));
    const arm = attack.kind === 'jab' ? rig.leftArm : rig.rightArm;
    arm.rotation.x = -0.65 - strike * 1.15;
    if (attack.kind === 'hook') {
      arm.rotation.z = attack.zone === 'body' ? 0.8 : -0.55 * strike;
      rig.body.rotation.y = -strike * 0.58;
    } else {
      rig.body.rotation.y = (attack.kind === 'jab' ? -1 : 1) * strike * 0.25;
    }
    if (attack.zone === 'body') arm.rotation.x += 0.25;
  }

  private updateAnimation(rig: FighterRig, fighter: FighterState, state: Readonly<FightState>): void {
    let clip = 'Unarmed_Idle';
    let duration: number | undefined;
    let once = false;
    if (state.knockedDown === fighter.id) {
      clip = fighter.id === 'player' ? 'Death_A' : 'Death_B';
      duration = 0.9;
      once = true;
    } else if (state.phase === 'over' && state.result?.winner === fighter.id) {
      clip = 'Cheer';
    } else if (fighter.stunRemaining > 0) {
      clip = fighter.id === 'player' ? 'Hit_A' : 'Hit_B';
      duration = 0.38;
      once = true;
    } else if (fighter.attack) {
      clip = fighter.attack.kind === 'jab' ? 'Unarmed_Melee_Attack_Punch_A'
        : fighter.attack.kind === 'cross' ? 'Unarmed_Melee_Attack_Punch_B'
          : '1H_Melee_Attack_Slice_Horizontal';
      const tuning = GAME_CONFIG.attacks[fighter.attack.kind];
      duration = tuning.startup + tuning.active + tuning.recovery;
      once = true;
    } else if (fighter.dodgeRemaining > 0) {
      clip = fighter.dodgeDirection < 0 ? 'Dodge_Left' : 'Dodge_Right';
      duration = 0.4;
      once = true;
    } else if (fighter.blocking) {
      clip = 'Blocking';
    } else if (rig.movementSpeed > 0.08) {
      clip = rig.movementSpeed > 2.35 ? 'Running_A' : 'Walking_A';
    }
    this.playAnimation(rig, clip, duration, once);
  }

  private playAnimation(rig: FighterRig, name: string, duration?: number, once = false): void {
    if (!rig.mixer || !rig.clips || rig.currentClip === name) return;
    let clip = rig.clips.get(name);
    if (!clip) {
      if (!rig.missingClips.includes(name)) rig.missingClips.push(name);
      clip = rig.clips.get('Unarmed_Idle') ?? rig.clips.get('Idle');
      if (!clip) return;
    }
    const next = rig.mixer.clipAction(clip);
    next.reset();
    next.enabled = true;
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.timeScale = duration ? clip.duration / Math.max(0.01, duration) : 1;
    next.play();
    if (rig.currentAction && rig.currentAction !== next) rig.currentAction.crossFadeTo(next, 0.075, false);
    rig.currentAction = next;
    rig.currentClip = name;
  }

  getAnimationDiagnostics(): Record<string, { current?: string; available: number; missing: string[] }> {
    return Object.fromEntries(Object.entries(this.rigs).map(([id, rig]) => [id, {
      current: rig.currentClip, available: rig.clips?.size ?? 0, missing: [...rig.missingClips],
    }]));
  }

  setOptions(options: RendererOptions): void {
    this.options = { ...options };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, options.quality === 'high' ? 2 : 1));
    this.renderer.shadowMap.enabled = options.quality === 'high';
    if (options.reducedMotion) this.cameraShake = 0;
  }

  render(state: Readonly<FightState>, delta: number): void {
    const frameDelta = state.paused ? 0 : delta;
    this.visualTime += frameDelta;
    this.updateFighter(this.rigs.player, state.player, state, frameDelta);
    this.updateFighter(this.rigs.opponent, state.opponent, state, frameDelta);
    const pose = computeCameraPose(state.player.position, state.opponent.position, this.camera.aspect, state.knockedDown ? 0.9 : undefined);
    const desired = new THREE.Vector3(pose.position.x, pose.position.y, pose.position.z);
    const desiredLook = new THREE.Vector3(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
    const smoothing = 1 - Math.exp(-delta * 6);
    this.cameraTarget.lerp(desired, smoothing);
    this.lookTarget.lerp(desiredLook, smoothing);
    if (this.cameraTarget.lengthSq() < 0.01) this.cameraTarget.copy(desired);
    this.cameraShake = Math.max(0, this.cameraShake - delta * 1.8);
    const shake = this.options.cameraShake && !this.options.reducedMotion ? this.cameraShake : 0;
    this.camera.position.copy(this.cameraTarget);
    this.camera.position.x += Math.sin(this.visualTime * 79) * shake;
    this.camera.position.y += Math.cos(this.visualTime * 97) * shake * 0.65;
    this.camera.position.z += Math.sin(this.visualTime * 67) * shake;
    this.camera.lookAt(this.lookTarget);
    this.renderer.render(this.scene, this.camera);
  }

  handleEvent(event: GameEvent): void {
    if (!this.options.cameraShake || this.options.reducedMotion) return;
    if (event.type === 'hit') this.cameraShake = Math.max(this.cameraShake, event.kind === 'hook' ? 0.22 : 0.12);
    if (event.type === 'blocked') this.cameraShake = Math.max(this.cameraShake, 0.055);
    if (event.type === 'knockdown') this.cameraShake = 0.42;
  }

  get domElement(): HTMLCanvasElement { return this.renderer.domElement; }

  resize(width: number, height: number): void {
    const safeHeight = Math.max(1, height);
    this.camera.aspect = Math.max(1, width) / safeHeight;
    this.camera.fov = cameraFov(this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(Math.max(1, width), safeHeight, false);
  }

  dispose(): void {
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
