import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { ModelAsset } from '../assets';
import type { AttackState, FightState, FighterState } from '../game/types';

const CLIPS = {
  idle: 'Unarmed_Idle', walk: 'Walking_A', run: 'Running_A', block: 'Blocking',
  jab: 'Unarmed_Melee_Attack_Punch_A', cross: 'Unarmed_Melee_Attack_Punch_B', hook: '1H_Melee_Attack_Slice_Horizontal',
  dodgeLeft: 'Dodge_Left', dodgeRight: 'Dodge_Right', hitA: 'Hit_A', hitB: 'Hit_B', downA: 'Death_A', downB: 'Death_B', cheer: 'Cheer',
} as const;

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const tmpQuat = new THREE.Quaternion();
const tmpQuat2 = new THREE.Quaternion();
const tmpVec = new THREE.Vector3();

/** Rotate a bone around a world-space axis, independent of its local frame. */
function rotateBoneWorld(bone: THREE.Object3D | undefined, axis: THREE.Vector3, angle: number): void {
  if (!bone || !bone.parent || Math.abs(angle) < 1e-5) return;
  bone.parent.getWorldQuaternion(tmpQuat);
  tmpQuat2.setFromAxisAngle(axis, angle);
  // local' = parentInv * worldRot * parent * local
  const parentInverse = tmpQuat.clone().invert();
  bone.quaternion.premultiply(parentInverse.multiply(tmpQuat2).multiply(tmpQuat));
}

interface Spring { value: number; velocity: number }
const spring = (): Spring => ({ value: 0, velocity: 0 });
function stepSpring(s: Spring, delta: number, stiffness = 140, damping = 13): void {
  const acceleration = -stiffness * s.value - damping * s.velocity;
  s.velocity += acceleration * delta;
  s.value += s.velocity * delta;
}

export interface RigOptions {
  id: 'player' | 'opponent';
  source?: ModelAsset;
  gloves?: THREE.Group;
  tint: number;
  gloveColor: number;
  scale: number;
}

export class FighterRig {
  readonly root = new THREE.Group();
  private body: THREE.Group;
  private mixer?: THREE.AnimationMixer;
  private clips = new Map<string, THREE.AnimationClip>();
  private actions = new Map<string, THREE.AnimationAction>();
  private targets = new Map<string, number>();
  private current = '';
  private lastAttack: AttackState | null = null;
  private wasDown = false;
  private risingTimer = 0;
  private bones: Record<string, THREE.Object3D | undefined> = {};
  private gloveMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly headPitch = spring();
  private readonly headYaw = spring();
  private readonly bodyLean = spring();
  private readonly bodyShift = spring();
  private readonly lastPosition = new THREE.Vector3();
  private speed = 0;
  private backward = false;
  private time = Math.random() * 10;
  private fallbackParts?: { leftArm: THREE.Group; rightArm: THREE.Group };
  readonly missingClips: string[] = [];
  private modelHeight = 2.25;

  constructor(private readonly options: RigOptions) {
    this.root.name = options.id;
    if (options.source) this.body = this.buildModel(options.source);
    else this.body = this.buildPrimitive();
    this.root.add(this.body);
    this.body.userData.baseY = this.body.position.y;
  }

  private buildModel(source: ModelAsset): THREE.Group {
    const body = cloneSkeleton(source.scene) as THREE.Group;
    const removable: THREE.Object3D[] = [];
    body.traverse((object) => {
      if (/(?:Axe|Sword|Shield|Mug|Hat|Cape|Helmet)/i.test(object.name)) removable.push(object);
    });
    for (const object of removable) object.removeFromParent();
    const tint = new THREE.Color(this.options.tint);
    body.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        object.frustumCulled = false;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        const cloned = materials.map((material) => {
          const copy = material.clone();
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.color.multiply(tint);
            copy.roughness = Math.max(copy.roughness, 0.78);
            copy.metalness = 0;
          }
          return copy;
        });
        object.material = Array.isArray(object.material) ? cloned : cloned[0];
      }
    });
    const bounds = new THREE.Box3().setFromObject(body);
    const size = bounds.getSize(new THREE.Vector3());
    const height = 2.25 * this.options.scale;
    this.modelHeight = height;
    const modelScale = height / Math.max(size.y, 0.001);
    body.scale.setScalar(modelScale);
    body.updateMatrixWorld(true);
    const scaled = new THREE.Box3().setFromObject(body);
    const center = scaled.getCenter(new THREE.Vector3());
    body.position.x -= center.x;
    body.position.z -= center.z;
    body.position.y -= scaled.min.y;
    for (const name of ['head', 'chest', 'spine', 'hips', 'hand.l', 'hand.r', 'handslot.l', 'handslot.r']) {
      this.bones[name] = body.getObjectByName(name);
    }
    this.attachGloves(modelScale);
    this.mixer = new THREE.AnimationMixer(body);
    for (const clip of source.animations) this.clips.set(clip.name, clip);
    return body;
  }

  private attachGloves(modelScale: number): void {
    const source = this.options.gloves;
    const gloveColor = new THREE.Color(this.options.gloveColor);
    for (const [side, sourceName] of [['l', 'LBoxingGloves1'], ['r', 'RBoxingGloves1']] as const) {
      const slot = this.bones[`handslot.${side}`] ?? this.bones[`hand.${side}`];
      if (!slot) continue;
      const glove = new THREE.Group();
      glove.name = `Glove.${side}`;
      const sourceNode = source?.getObjectByName(sourceName);
      if (source && sourceNode) {
        source.updateMatrixWorld(true);
        const parts: Array<{ mesh: THREE.Mesh; geometry: THREE.BufferGeometry }> = [];
        sourceNode.traverse((object) => {
          if (object instanceof THREE.Mesh) parts.push({ mesh: object, geometry: object.geometry.clone().applyMatrix4(object.matrixWorld) });
        });
        const combined = new THREE.Box3();
        for (const part of parts) { part.geometry.computeBoundingBox(); if (part.geometry.boundingBox) combined.union(part.geometry.boundingBox); }
        if (!combined.isEmpty()) {
          const center = combined.getCenter(new THREE.Vector3());
          const size = combined.getSize(new THREE.Vector3());
          const gloveScale = 0.5 * this.options.scale / modelScale / Math.max(size.x, size.y, size.z, 0.001);
          for (const part of parts) {
            part.geometry.translate(-center.x, -center.y, -center.z);
            part.geometry.scale(gloveScale, gloveScale, gloveScale);
            // Upper and lower glove pieces: lace cuff slightly darker.
            const cuff = /Lower/i.test((Array.isArray(part.mesh.material) ? part.mesh.material[0] : part.mesh.material).name);
            const material = new THREE.MeshStandardMaterial({
              color: cuff ? gloveColor.clone().multiplyScalar(0.55) : gloveColor, roughness: 0.3, metalness: 0.05,
              emissive: new THREE.Color(0x000000),
            });
            this.gloveMaterials.push(material);
            const mesh = new THREE.Mesh(part.geometry, material);
            mesh.castShadow = true;
            glove.add(mesh);
          }
          glove.rotation.set(Math.PI / 2, 0, side === 'l' ? Math.PI : 0);
          glove.position.set(0, 0.025, 0.035);
        }
      }
      if (glove.children.length === 0) {
        const material = new THREE.MeshStandardMaterial({ color: gloveColor, roughness: 0.32 });
        this.gloveMaterials.push(material);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22 / modelScale, 16, 12), material);
        ball.castShadow = true;
        glove.add(ball);
      }
      slot.add(glove);
    }
  }

  private buildPrimitive(): THREE.Group {
    const body = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xb57c58).multiply(new THREE.Color(this.options.tint)), roughness: 0.7 });
    const trunks = new THREE.MeshStandardMaterial({ color: this.options.gloveColor, roughness: 0.6 });
    const glove = new THREE.MeshStandardMaterial({ color: this.options.gloveColor, roughness: 0.35 });
    this.gloveMaterials.push(glove);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    add(new THREE.CapsuleGeometry(0.36, 0.6, 6, 12), skin, body, 0, 1.45, 0);
    add(new THREE.CylinderGeometry(0.4, 0.36, 0.4, 14), trunks, body, 0, 0.95, 0);
    const head = add(new THREE.SphereGeometry(0.3, 16, 12), skin, body, 0, 2.1, 0);
    this.bones.head = head;
    for (const x of [-0.2, 0.2]) add(new THREE.CapsuleGeometry(0.12, 0.6, 4, 8), skin, body, x, 0.42, 0);
    const leftArm = new THREE.Group(); const rightArm = new THREE.Group();
    leftArm.position.set(-0.46, 1.78, 0); rightArm.position.set(0.46, 1.78, 0);
    for (const arm of [leftArm, rightArm]) {
      add(new THREE.CapsuleGeometry(0.1, 0.45, 4, 8), skin, arm, 0, -0.28, 0);
      add(new THREE.SphereGeometry(0.2, 14, 10), glove, arm, 0, -0.62, 0);
      body.add(arm);
    }
    this.fallbackParts = { leftArm, rightArm };
    body.scale.setScalar(this.options.scale);
    return body;
  }

  get height(): number { return this.modelHeight; }

  /** World position of the head (or chest) for impact effects. */
  getStrikePoint(zone: 'head' | 'body', target = new THREE.Vector3()): THREE.Vector3 {
    const bone = zone === 'head' ? this.bones.head : this.bones.chest ?? this.bones.spine;
    if (bone) {
      bone.getWorldPosition(target);
      if (zone === 'head') target.y += 0.12 * this.options.scale;
      return target;
    }
    return target.set(this.root.position.x, zone === 'head' ? 1.95 : 1.35, this.root.position.z);
  }

  getGloveWorld(side: 'l' | 'r', target = new THREE.Vector3()): THREE.Vector3 {
    const bone = this.bones[`hand.${side}`];
    if (bone) return bone.getWorldPosition(target);
    return target.copy(this.root.position).setY(1.6);
  }

  /** Physical reaction to a landed punch. */
  impact(kind: string, zone: 'head' | 'body', strength: number): void {
    const s = Math.min(1.8, strength);
    if (zone === 'head') {
      this.headPitch.velocity -= (kind === 'uppercut' ? 16 : kind === 'hook' ? 6 : 11) * s;
      this.headYaw.velocity += (kind === 'hook' ? 18 : kind === 'cross' ? 5 : -4) * s * (Math.random() < 0.5 ? -1 : 1);
    } else {
      this.bodyLean.velocity += 6 * s;
    }
    this.bodyLean.velocity -= 3.5 * s;
    this.bodyShift.velocity -= 2.4 * s;
  }

  blockImpact(strength: number): void {
    this.bodyShift.velocity -= 1.4 * strength;
    this.bodyLean.velocity -= 1.2 * strength;
  }

  update(fighter: FighterState, state: Readonly<FightState>, delta: number): void {
    this.time += delta;
    const position = new THREE.Vector3(fighter.position.x, 0, fighter.position.z);
    if (delta > 0) {
      const velocity = position.clone().sub(this.lastPosition);
      const instant = velocity.length() / delta;
      this.speed += (instant - this.speed) * (1 - Math.exp(-delta * 12));
      const facing = new THREE.Vector3(Math.sin(fighter.facing), 0, Math.cos(fighter.facing));
      this.backward = velocity.dot(facing) < -0.001 && instant > 0.3;
    }
    this.lastPosition.copy(position);
    this.root.position.copy(position);
    // Smooth facing to avoid snapping during separations.
    const targetYaw = fighter.facing;
    let diff = targetYaw - this.root.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.root.rotation.y += diff * (1 - Math.exp(-delta * 18));

    for (const s of [this.headPitch, this.headYaw, this.bodyLean, this.bodyShift]) stepSpring(s, delta);

    if (this.mixer) this.updateAnimated(fighter, state, delta);
    else this.updatePrimitive(fighter, state);
    this.updateGlow(fighter, state);
  }

  private chooseClip(fighter: FighterState, state: Readonly<FightState>): { name: string; duration?: number; once: boolean; reverse?: boolean; guard: number; key: string } {
    const down = state.knockedDown === fighter.id;
    const downClip = fighter.id === 'player' ? CLIPS.downA : CLIPS.downB;
    if (down) return { name: downClip, duration: 1.05, once: true, guard: 0, key: 'down' };
    if (this.risingTimer > 0) return { name: downClip, duration: 1.0, once: true, reverse: true, guard: 0, key: 'rise' };
    if (state.phase === 'over' && state.result) {
      if (state.result.winner === fighter.id) return { name: CLIPS.cheer, once: false, guard: 0, key: 'cheer' };
      return { name: CLIPS.idle, once: false, guard: 0, key: 'idle-loss' };
    }
    if (fighter.stunRemaining > 0.06) {
      const clip = fighter.id === 'player' ? CLIPS.hitA : CLIPS.hitB;
      return { name: clip, duration: 0.42, once: true, guard: 0, key: `hit` };
    }
    if (fighter.attack) {
      const a = fighter.attack;
      const name = a.power ? CLIPS.hook : a.kind === 'uppercut' ? CLIPS.cross : CLIPS[a.kind];
      return { name, duration: a.startup + a.active + a.recovery, once: true, guard: 0, key: 'attack' };
    }
    if (fighter.dodgeRemaining > 0) {
      return { name: fighter.dodgeDirection < 0 ? CLIPS.dodgeLeft : CLIPS.dodgeRight, duration: 0.42, once: true, guard: 0, key: 'dodge' };
    }
    if (fighter.blocking) return { name: CLIPS.block, once: false, guard: 0, key: 'block' };
    const inFight = state.phase === 'round' || state.phase === 'intro';
    const guard = inFight ? 0.5 : 0;
    if (this.speed > 0.25) return { name: this.speed > 2.9 ? CLIPS.run : CLIPS.walk, once: false, guard: inFight ? 0.35 : 0, key: 'move' };
    return { name: CLIPS.idle, once: false, guard, key: 'idle' };
  }

  private action(name: string): THREE.AnimationAction | undefined {
    let action = this.actions.get(name);
    if (action) return action;
    let clip = this.clips.get(name);
    if (!clip) {
      if (!this.missingClips.includes(name)) this.missingClips.push(name);
      clip = this.clips.get(CLIPS.idle);
      if (!clip) return undefined;
    }
    action = this.mixer!.clipAction(clip);
    action.enabled = true;
    action.setEffectiveWeight(0);
    action.play();
    this.actions.set(name, action);
    return action;
  }

  private updateAnimated(fighter: FighterState, state: Readonly<FightState>, delta: number): void {
    const down = state.knockedDown === fighter.id;
    if (this.wasDown && !down && state.phase !== 'over') this.risingTimer = 1.0;
    this.wasDown = down;
    this.risingTimer = Math.max(0, this.risingTimer - delta);

    const choice = this.chooseClip(fighter, state);
    const retrigger = choice.key === 'attack' && fighter.attack !== this.lastAttack;
    if (choice.key === 'attack') this.lastAttack = fighter.attack;
    const signature = `${choice.key}:${choice.name}`;
    const action = this.action(choice.name);
    if (action && (signature !== this.current || retrigger)) {
      this.current = signature;
      action.reset();
      action.setLoop(choice.once ? THREE.LoopOnce : THREE.LoopRepeat, choice.once ? 1 : Infinity);
      action.clampWhenFinished = choice.once;
      const clip = action.getClip();
      const scale = choice.duration ? clip.duration / Math.max(0.05, choice.duration) : 1;
      if (choice.reverse) {
        action.timeScale = -scale;
        action.time = clip.duration;
      } else {
        action.timeScale = scale;
      }
      action.play();
      // Punches snap in instantly; everything else blends.
      if (choice.key === 'attack' || choice.key === 'hit') {
        for (const [name, other] of this.actions) if (name !== choice.name) other.setEffectiveWeight(other.getEffectiveWeight() * 0.25);
      }
    }
    if (action && choice.key === 'move') action.timeScale = (this.backward ? -1 : 1) * THREE.MathUtils.clamp(this.speed / 2.2, 0.7, 1.5);

    const guardAction = choice.guard > 0 ? this.action(CLIPS.block) : undefined;
    this.targets.clear();
    this.targets.set(choice.name, 1 - choice.guard);
    if (guardAction && choice.name !== CLIPS.block) this.targets.set(CLIPS.block, choice.guard);
    const rate = 1 - Math.exp(-delta * (choice.key === 'attack' || choice.key === 'hit' ? 40 : 14));
    for (const [name, act] of this.actions) {
      const target = this.targets.get(name) ?? 0;
      const weight = act.getEffectiveWeight();
      act.setEffectiveWeight(weight + (target - weight) * rate);
    }
    this.mixer!.update(delta);

    // ---- Procedural layer on top of the clips --------------------------------
    this.body.position.y = this.body.userData.baseY as number;
    this.body.rotation.set(0, 0, 0);
    this.body.position.x = 0;
    this.body.position.z = 0;
    const fighting = state.phase === 'round' && !down && this.risingTimer <= 0;
    if (fighting) {
      const bounce = fighter.attack || fighter.blocking ? 0.3 : 1;
      this.body.position.y += Math.abs(Math.sin(this.time * 5.2)) * 0.045 * bounce * this.options.scale;
      this.body.rotation.z = Math.sin(this.time * 2.6) * 0.03 * bounce;
    }
    this.body.rotation.x = this.bodyLean.value * 0.06;
    this.body.position.z = this.bodyShift.value * 0.05;
    if (fighter.rockedRemaining > 0 && !down) {
      this.body.rotation.z += Math.sin(this.time * 3.1) * 0.09;
      this.body.rotation.x += Math.sin(this.time * 2.3) * 0.05 + 0.06;
    }
    if (this.bones.head || this.bones.chest) {
      this.body.updateMatrixWorld(true);
      const right = tmpVec.set(Math.cos(this.root.rotation.y), 0, -Math.sin(this.root.rotation.y));
      const a = fighter.attack;
      if (a && !down) {
        const progress = a.elapsed / (a.startup + a.active + a.recovery);
        const strike = Math.sin(Math.min(1, progress) * Math.PI);
        if (a.kind === 'uppercut') {
          rotateBoneWorld(this.bones.chest, right, -strike * 0.35);
          this.body.position.y += strike * 0.08;
        } else if (a.zone === 'body') {
          rotateBoneWorld(this.bones.chest, right, strike * 0.28);
          this.body.position.y -= strike * 0.1;
        }
        if (a.power) {
          const windup = a.elapsed < a.startup ? a.elapsed / a.startup : Math.max(0, 1 - (a.elapsed - a.startup) / 0.25);
          rotateBoneWorld(this.bones.chest, WORLD_UP, (a.elapsed < a.startup ? 0.55 : -0.4) * windup);
        }
      }
      if (fighter.stamina < 20 && !a && !down) rotateBoneWorld(this.bones.chest, right, 0.12);
      rotateBoneWorld(this.bones.head, right, this.headPitch.value * 0.09);
      rotateBoneWorld(this.bones.head, WORLD_UP, this.headYaw.value * 0.05);
    }
  }

  private updatePrimitive(fighter: FighterState, state: Readonly<FightState>): void {
    const parts = this.fallbackParts;
    const down = state.knockedDown === fighter.id;
    this.root.rotation.z = down ? -1.4 : fighter.dodgeRemaining > 0 ? fighter.dodgeDirection * 0.3 : 0;
    this.body.position.y = Math.abs(Math.sin(this.time * 5)) * 0.04;
    if (!parts) return;
    const guard = fighter.blocking ? -1.35 : -0.75;
    parts.leftArm.rotation.set(guard, 0, 0);
    parts.rightArm.rotation.set(guard, 0, 0);
    const a = fighter.attack;
    if (a) {
      const strike = Math.sin(Math.PI * Math.min(1, a.elapsed / (a.startup + a.active + a.recovery)));
      const arm = a.kind === 'jab' ? parts.leftArm : parts.rightArm;
      arm.rotation.x = -0.75 - strike * 1.1;
      if (a.kind === 'hook') arm.rotation.z = -0.6 * strike;
    }
  }

  private updateGlow(fighter: FighterState, state: Readonly<FightState>): void {
    let color = 0x000000;
    let intensity = 0;
    const a = fighter.attack;
    if (fighter.id === 'opponent' && a && a.elapsed < a.startup + a.active) {
      const danger = a.power ? 1 : a.kind === 'hook' || a.kind === 'uppercut' ? 0.7 : 0.35;
      color = a.power ? 0xff2a12 : 0xff6a1a;
      intensity = danger * (0.6 + 0.8 * Math.min(1, a.elapsed / Math.max(0.01, a.startup)));
    } else if (fighter.momentum >= 100 && state.phase === 'round') {
      color = 0xffb21e;
      intensity = 0.5 + Math.sin(this.time * 9) * 0.35;
    } else if (fighter.counterWindow > 0) {
      color = 0x66e0ff;
      intensity = 0.8;
    }
    for (const material of this.gloveMaterials) {
      material.emissive.setHex(color);
      material.emissiveIntensity = intensity * 2.2;
    }
  }

  dispose(): void {
    this.mixer?.stopAllAction();
    // Geometry is shared with the source asset; only per-rig materials are owned here.
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      }
    });
  }
}

/** The third man in the ring. Uses the Kenney rig if present. */
export class RefereeRig {
  readonly root = new THREE.Group();
  private mixer?: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current = '';
  private readonly target = new THREE.Vector3(0, 0, 3);
  private gestureTimer = 0;
  private time = 0;

  constructor(source?: ModelAsset) {
    if (source) {
      const body = cloneSkeleton(source.scene) as THREE.Group;
      body.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = true;
          object.frustumCulled = false;
          const material = (Array.isArray(object.material) ? object.material[0] : object.material).clone();
          if (material instanceof THREE.MeshStandardMaterial) material.roughness = 0.7;
          object.material = material;
        }
      });
      const bounds = new THREE.Box3().setFromObject(body);
      const size = bounds.getSize(new THREE.Vector3());
      body.scale.setScalar(2.05 / Math.max(size.y, 0.001));
      body.updateMatrixWorld(true);
      const scaled = new THREE.Box3().setFromObject(body);
      body.position.y -= scaled.min.y;
      this.root.add(body);
      this.mixer = new THREE.AnimationMixer(body);
      for (const clip of source.animations) {
        const action = this.mixer.clipAction(clip);
        this.actions.set(clip.name, action);
      }
      this.play('Idle');
    } else {
      const shirt = new THREE.MeshStandardMaterial({ color: 0xe8e8ec, roughness: 0.7 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.7 });
      const skin = new THREE.MeshStandardMaterial({ color: 0xc89070, roughness: 0.7 });
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.55, 6, 12), shirt);
      torso.position.y = 1.35;
      const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.6, 6, 12), dark);
      legs.position.y = 0.55;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), skin);
      head.position.y = 1.95;
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.05), dark);
      tie.position.set(0, 1.72, 0.29);
      for (const mesh of [torso, legs, head, tie]) { mesh.castShadow = true; this.root.add(mesh); }
    }
    this.root.position.copy(this.target);
  }

  private play(name: string, once = false): void {
    const action = this.actions.get(name);
    if (!action || this.current === name) return;
    action.reset();
    action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    action.clampWhenFinished = once;
    action.play();
    const previous = this.actions.get(this.current);
    if (previous && previous !== action) previous.crossFadeTo(action, 0.2, false);
    this.current = name;
  }

  gesture(): void {
    this.gestureTimer = 0.55;
    this.current = '';
    this.play('Punch', true);
  }

  update(state: Readonly<FightState>, delta: number, camera?: THREE.Vector3): void {
    this.time += delta;
    const p = state.player.position;
    const o = state.opponent.position;
    if (state.knockedDown) {
      const downed = state[state.knockedDown].position;
      const standing = state.knockedDown === 'player' ? o : p;
      const dx = standing.x - downed.x;
      const dz = standing.z - downed.z;
      const d = Math.hypot(dx, dz) || 1;
      this.target.set(downed.x + dx / d * 1.25 + dz / d * 0.6, 0, downed.z + dz / d * 1.25 - dx / d * 0.6);
    } else if (state.phase === 'break' || state.phase === 'ready') {
      this.target.set(-3.2, 0, 3.2);
    } else {
      const mx = (p.x + o.x) / 2;
      const mz = (p.z + o.z) / 2;
      const dx = o.x - p.x;
      const dz = o.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      let px = -dz / d;
      let pz = dx / d;
      // Stand on the far side of the action so the camera always has a clear view.
      const awayFromCamera = camera ? (camera.x - mx) * px + (camera.z - mz) * pz > 0 : (this.root.position.x - mx) * px + (this.root.position.z - mz) * pz < 0;
      if (awayFromCamera) { px = -px; pz = -pz; }
      this.target.set(mx + px * 2.6, 0, mz + pz * 2.6);
    }
    const limit = 4.05;
    this.target.x = THREE.MathUtils.clamp(this.target.x, -limit, limit);
    this.target.z = THREE.MathUtils.clamp(this.target.z, -limit, limit);
    const toTarget = this.target.clone().sub(this.root.position);
    const distance = toTarget.length();
    const moving = distance > 0.35;
    if (moving) {
      const step = Math.min(distance, delta * 2.2);
      this.root.position.addScaledVector(toTarget.normalize(), step);
    }
    // Face the action.
    const focus = state.knockedDown ? state[state.knockedDown].position : { x: (p.x + o.x) / 2, z: (p.z + o.z) / 2 };
    const yaw = Math.atan2(focus.x - this.root.position.x, focus.z - this.root.position.z);
    let diff = yaw - this.root.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.root.rotation.y += diff * (1 - Math.exp(-delta * 6));
    this.gestureTimer = Math.max(0, this.gestureTimer - delta);
    if (this.gestureTimer <= 0) this.play(moving ? 'Walk' : 'Idle');
    this.mixer?.update(delta);
  }
}
