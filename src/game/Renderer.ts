import * as THREE from 'three';
import type { AssetBundle } from '../assets';
import { Arena } from '../render/Arena';
import { Effects } from '../render/Effects';
import { FighterRig, RefereeRig } from '../render/FighterRig';
import { PostFX } from '../render/PostFX';
import { formatClock } from './format';
import { getOpponent, type OpponentProfile } from './roster';
import type { FightState, FighterId, GameEvent, GameRenderer, OpponentId } from './types';

export interface RendererOptions {
  cameraShake: boolean;
  reducedMotion: boolean;
  quality: 'high' | 'performance';
}

type CameraMode = 'menu' | 'intro' | 'fight' | 'knockdown' | 'break' | 'finish';

const smooth = (edge0: number, edge1: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export class BoxingRenderer implements GameRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 140);
  private readonly arena: Arena;
  private readonly effects = new Effects();
  private readonly post: PostFX;
  private readonly referee: RefereeRig;
  private rigs: Record<FighterId, FighterRig>;
  private opponentId: OpponentId = 'kid';
  private options: RendererOptions = { cameraShake: true, reducedMotion: false, quality: 'high' };
  private readonly cameraPosition = new THREE.Vector3(8, 4, 8);
  private readonly cameraLook = new THREE.Vector3(0, 1.2, 0);
  private shake = 0;
  private fovKick = 0;
  private time = 0;
  private modeTime = 0;
  private mode: CameraMode = 'menu';
  private orbitBase = 0;
  private lastPhase = '';
  private pending: Array<{ at: number; run: () => void }> = [];
  private readonly resizeObserver: ResizeObserver;
  private width = 1;
  private height = 1;
  private finishFocus: FighterId | 'center' = 'center';

  constructor(container: HTMLElement, private readonly assets: AssetBundle) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.domElement.setAttribute('aria-label', '3D boxing ring');
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x040508);
    this.scene.fog = new THREE.FogExp2(0x05060a, 0.028);
    this.arena = new Arena(assets, { crowd: 900, shadows: true });
    this.scene.add(this.arena.group, this.effects.group);
    this.rigs = {
      player: this.createRig('player'),
      opponent: this.createRig('opponent', getOpponent('kid')),
    };
    this.referee = new RefereeRig(assets.modelAssets.boxerKenney ?? assets.modelAssets.opponentKenney);
    this.scene.add(this.referee.root);
    this.post = new PostFX(this.renderer, this.scene, this.camera);
    this.resizeObserver = new ResizeObserver(() => this.resize(container.clientWidth, container.clientHeight));
    this.resizeObserver.observe(container);
    this.resize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  }

  private createRig(id: FighterId, profile?: OpponentProfile): FighterRig {
    const source = id === 'player' ? this.assets.modelAssets.boxer : this.assets.modelAssets.opponent ?? this.assets.modelAssets.boxer;
    const rig = new FighterRig({
      id, source, gloves: this.assets.models.gloves,
      tint: id === 'player' ? 0xd9c7b8 : profile?.tint ?? 0xffffff,
      gloveColor: id === 'player' ? 0x1f5fd6 : profile?.trunks ?? 0xc81e2c,
      scale: id === 'player' ? 1 : profile?.scale ?? 1,
    });
    this.scene.add(rig.root);
    return rig;
  }

  /** Swap the opponent's look (tint, size, glove colour) to match a profile. */
  setOpponent(id: OpponentId): void {
    if (id === this.opponentId) return;
    this.opponentId = id;
    const old = this.rigs.opponent;
    this.scene.remove(old.root);
    old.dispose();
    this.rigs.opponent = this.createRig('opponent', getOpponent(id));
  }

  setOptions(options: RendererOptions): void {
    this.options = { ...options };
    const high = options.quality === 'high';
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, high ? 2 : 1));
    this.renderer.shadowMap.enabled = high;
    this.arena.setShadows(high);
    this.resize(this.width, this.height);
    if (options.reducedMotion) this.shake = 0;
  }

  private cameraModeFor(state: Readonly<FightState>): CameraMode {
    switch (state.phase) {
      case 'ready': return 'menu';
      case 'intro': return 'intro';
      case 'knockdown': return 'knockdown';
      case 'break': return 'break';
      case 'over': return 'finish';
      default: return 'fight';
    }
  }

  render(state: Readonly<FightState>, delta: number): void {
    const frameDelta = state.paused ? 0 : delta;
    const simDelta = frameDelta * (state.phase === 'knockdown' || state.timeScale < 1 ? Math.max(0.25, state.timeScale) : 1);
    this.time += frameDelta;
    if (state.opponentId !== this.opponentId && state.phase !== 'ready') this.setOpponent(state.opponentId);
    const mode = this.cameraModeFor(state);
    if (mode !== this.mode || state.phase + state.round !== this.lastPhase) {
      if (mode !== this.mode) this.modeTime = 0;
      this.onModeChange(mode, state);
      this.mode = mode;
      this.lastPhase = state.phase + state.round;
    }
    this.modeTime += frameDelta;

    this.rigs.player.update(state.player, state, simDelta);
    this.rigs.opponent.update(state.opponent, state, simDelta);
    if (state.phase === 'ready') {
      this.rigs.player.root.position.set(0, 0, 2.2);
      this.rigs.opponent.root.position.set(0, 0, -2.2);
    }
    this.referee.update(state, simDelta, this.cameraPosition);
    this.arena.update(frameDelta, mode === 'fight' || mode === 'knockdown' ? 'fight' : mode === 'break' ? 'break' : mode === 'finish' ? 'finish' : mode === 'intro' ? 'intro' : 'menu');
    this.effects.update(simDelta);
    this.updateJumbotron(state);
    this.runPending();
    this.updateCamera(state, frameDelta);

    if (this.options.quality === 'high') this.post.render(frameDelta, state.phase === 'ready' ? 100 : state.player.health, this.options.reducedMotion);
    else this.renderer.render(this.scene, this.camera);
  }

  private onModeChange(mode: CameraMode, state: Readonly<FightState>): void {
    if (mode === 'intro') {
      this.arena.setLights(0.3, state.round === 1);
      this.arena.excite(0.5);
    }
    if (mode === 'fight') this.arena.setLights(1);
    if (mode === 'break') this.arena.setLights(0.75);
    if (mode === 'knockdown') {
      const downedId = state.knockedDown ?? 'opponent';
      const downed = this.rigs[downedId].root.position;
      const standing = this.rigs[downedId === 'player' ? 'opponent' : 'player'].root.position;
      // Look across the downed fighter, away from whoever is standing.
      this.orbitBase = Math.atan2(downed.x - standing.x, downed.z - standing.z) + 1.2;
    }
    if (mode === 'finish') {
      this.finishFocus = state.result?.winner ?? 'center';
      this.arena.setLights(0.85);
      if (state.result?.winner === 'player') this.effects.confetti(new THREE.Vector3(0, 0, 0));
    }
    if (mode === 'menu') this.arena.setLights(0.8, true);
  }

  private updateCamera(state: Readonly<FightState>, delta: number): void {
    const player = this.rigs.player.root.position;
    const opponent = this.rigs.opponent.root.position;
    const toOpponent = new THREE.Vector3().subVectors(opponent, player);
    const separation = Math.max(0.5, toOpponent.length());
    toOpponent.divideScalar(separation);
    const side = new THREE.Vector3(toOpponent.z, 0, -toOpponent.x);
    const portrait = this.camera.aspect < 1;
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();
    let rate = 7;
    let fov = portrait ? 64 : 50;

    const chase = () => {
      // Three-quarter broadcast angle: behind the player's shoulder and well to the side,
      // so both fighters stay readable at every distance.
      const mid = player.clone().lerp(opponent, 0.5);
      const back = (portrait ? 3.9 : 2.7) + separation * 0.5;
      const lateral = portrait ? 2.2 : 3.3 + Math.max(0, separation - 1.5) * 0.6;
      desired.copy(mid).addScaledVector(toOpponent, -back).addScaledVector(side, lateral);
      desired.y = portrait ? 3.4 : 2.75;
      // Lift over the ropes when the camera ends up outside the ring.
      const out = Math.max(Math.abs(desired.x), Math.abs(desired.z)) - 4.5;
      if (out > 0) desired.y += out * 0.5;
      look.copy(mid).addScaledVector(toOpponent, 0.15);
      look.y = 1.25;
    };

    switch (this.mode) {
      case 'menu': {
        const angle = this.time * 0.07 + 0.6;
        desired.set(Math.sin(angle) * 10.5, 3.3 + Math.sin(this.time * 0.21) * 0.5, Math.cos(angle) * 10.5);
        look.set(0, 1.3, 0);
        rate = 2.5;
        fov = portrait ? 70 : 46;
        break;
      }
      case 'intro': {
        chase();
        const chaseCam = desired.clone();
        const chaseLook = look.clone();
        const t = this.modeTime;
        if (state.round === 1 && state.mode !== 'training') {
          // Close-up on the opponent, then swing behind the player.
          const face = new THREE.Vector3(Math.sin(state.opponent.facing), 0, Math.cos(state.opponent.facing));
          const close = opponent.clone().addScaledVector(face, 3.9 - t * 0.18).add(new THREE.Vector3(0, 1.75, 0)).addScaledVector(side, 0.9);
          const closeLook = opponent.clone().setY(1.45 * this.rigs.opponent.height / 2.25).addScaledVector(side, 0.55);
          const blend = smooth(1.8, 3.6, t);
          desired.copy(close).lerp(chaseCam, blend);
          look.copy(closeLook).lerp(chaseLook, blend);
          rate = t < 0.1 ? 1000 : 4 + blend * 4;
          fov = 40 + blend * 10;
        } else {
          const wide = new THREE.Vector3(side.x * 7, 6.5, side.z * 7);
          const blend = smooth(0.3, 1.9, t);
          desired.copy(wide).lerp(chaseCam, blend);
          look.set(0, 1, 0).lerp(chaseLook, blend);
          rate = t < 0.1 ? 1000 : 4;
        }
        break;
      }
      case 'fight':
        chase();
        break;
      case 'knockdown': {
        const downedId = state.knockedDown ?? 'opponent';
        const downed = this.rigs[downedId].root.position;
        const angle = this.orbitBase + this.modeTime * 0.12;
        desired.set(downed.x + Math.sin(angle) * 4.4, 2.2 + Math.min(1, this.modeTime * 0.3) * 0.9, downed.z + Math.cos(angle) * 4.4);
        look.copy(downed).setY(0.6);
        rate = 3;
        fov = 44;
        break;
      }
      case 'break': {
        const corner = player.clone();
        desired.set(corner.x * 0.25, 2.3, corner.z * 0.25);
        look.copy(corner).setY(1.3);
        rate = 2;
        fov = 46;
        break;
      }
      case 'finish': {
        const reason = state.result?.reason;
        const focusId = (reason === 'KO' || reason === 'TKO') && this.modeTime < 2.4 && state.knockedDown ? state.knockedDown : this.finishFocus;
        const focus = focusId === 'center' ? player.clone().lerp(opponent, 0.5) : this.rigs[focusId].root.position.clone();
        const angle = this.time * 0.18;
        const radius = focusId === 'center' ? 6 : 3.9;
        desired.set(focus.x + Math.sin(angle) * radius, 1.9, focus.z + Math.cos(angle) * radius);
        look.copy(focus).setY(focusId === this.finishFocus ? 1.4 : 0.6);
        rate = 2.4;
        fov = 46;
        break;
      }
    }

    const k = 1 - Math.exp(-delta * rate);
    this.cameraPosition.lerp(desired, Math.min(1, k));
    this.cameraLook.lerp(look, Math.min(1, k));
    this.shake = Math.max(0, this.shake - delta * 2.2);
    this.fovKick = Math.max(0, this.fovKick - delta * 14);
    const shake = this.options.cameraShake && !this.options.reducedMotion ? this.shake : 0;
    this.camera.position.copy(this.cameraPosition);
    this.camera.position.x += Math.sin(this.time * 71) * shake * 0.5;
    this.camera.position.y += Math.cos(this.time * 93) * shake * 0.35;
    this.camera.position.z += Math.sin(this.time * 59) * shake * 0.5;
    const targetFov = fov - (this.options.reducedMotion ? 0 : this.fovKick);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, delta * 10);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.cameraLook);
  }

  private updateJumbotron(state: Readonly<FightState>): void {
    if (Math.floor(this.time * 4) === Math.floor((this.time - 0.0001) * 4) && this.time > 0.5) return;
    const profile = getOpponent(state.opponentId);
    const clock = state.phase === 'break' ? state.breakRemaining : state.timeRemaining;
    const banner = state.phase === 'ready' ? 'TONIGHT · MAIN EVENT'
      : state.phase === 'knockdown' ? `COUNT ${state.count}`
        : state.phase === 'over' ? (state.result?.reason ?? '') + (state.result?.winner === 'player' ? ' · YOU WIN' : state.result?.winner ? ` · ${profile.nickname.toUpperCase()} WINS` : ' · DRAW')
          : state.phase === 'break' ? 'BETWEEN ROUNDS' : state.mode === 'training' ? 'TRAINING CAMP' : 'LIVE';
    this.arena.jumbotron.draw({
      round: state.mode === 'training' ? 'SPARRING' : state.phase === 'ready' ? 'LAST BELL' : `ROUND ${state.round} OF ${state.totalRounds}`,
      clock: state.mode === 'training' || state.phase === 'ready' ? 'LIVE' : formatClock(clock),
      left: 'YOU', right: profile.nickname.toUpperCase(),
      leftHealth: state.player.health / 100, rightHealth: state.opponent.health / 100,
      banner,
    }, state.phase === 'knockdown' ? 1 : 0);
  }

  private later(seconds: number, run: () => void): void { this.pending.push({ at: this.time + seconds, run }); }
  private runPending(): void {
    if (!this.pending.length) return;
    const due = this.pending.filter((item) => item.at <= this.time);
    this.pending = this.pending.filter((item) => item.at > this.time);
    for (const item of due) item.run();
  }

  handleEvent(event: GameEvent): void {
    const motion = this.options.cameraShake && !this.options.reducedMotion;
    switch (event.type) {
      case 'hit': {
        const attacker = this.rigs[event.fighter].root.position;
        const target = this.rigs[event.target];
        const direction = new THREE.Vector3().subVectors(target.root.position, attacker).setY(0).normalize();
        const strength = event.damage / 6 + (event.counter ? 0.4 : 0);
        const point = target.getStrikePoint(event.zone);
        target.impact(event.kind, event.zone, strength);
        this.effects.impact(point, direction, strength, event.power ? 'power' : 'hit');
        if (motion) this.shake = Math.max(this.shake, event.power ? 0.32 : 0.05 + strength * 0.06);
        this.fovKick = Math.max(this.fovKick, event.power ? 7 : event.counter ? 3 : 1.2);
        this.post.pulse(event.power ? 2.4 : strength, event.target === 'player');
        if (event.power) this.post.flash(0.25, 0.14, 0.02);
        this.arena.excite(event.power ? 0.8 : event.counter ? 0.35 : 0.12 + strength * 0.05);
        const pos = target.root.position;
        if (Math.max(Math.abs(pos.x), Math.abs(pos.z)) > 3.6) this.arena.shakeRopes(pos.x, pos.z, 0.6 + strength * 0.3);
        break;
      }
      case 'blocked': {
        const attacker = this.rigs[event.fighter].root.position;
        const target = this.rigs[event.target];
        const direction = new THREE.Vector3().subVectors(target.root.position, attacker).setY(0).normalize();
        const point = target.getGloveWorld('l').lerp(target.getGloveWorld('r'), 0.5);
        target.blockImpact(event.guardBreak ? 2 : 1);
        this.effects.impact(point, direction, event.guardBreak ? 1.2 : 0.5, 'block');
        if (motion) this.shake = Math.max(this.shake, event.guardBreak ? 0.12 : 0.03);
        break;
      }
      case 'parry': {
        const defender = this.rigs[event.target];
        const attacker = this.rigs[event.fighter].root.position;
        const direction = new THREE.Vector3().subVectors(attacker, defender.root.position).setY(0).normalize();
        this.effects.impact(defender.getGloveWorld('r').lerp(defender.getGloveWorld('l'), 0.5), direction, 1, 'parry');
        this.post.flash(0.0, 0.08, 0.14);
        this.fovKick = Math.max(this.fovKick, 2.5);
        this.arena.excite(0.3);
        break;
      }
      case 'dodged':
        if (event.perfect) { this.post.flash(0.0, 0.05, 0.1); this.arena.excite(0.2); }
        break;
      case 'knockdown': {
        const rig = this.rigs[event.fighter];
        this.arena.excite(1);
        this.arena.flashBurst(30);
        if (motion) this.shake = 0.38;
        this.later(0.7, () => {
          this.effects.dust(rig.root.position.clone());
          if (motion) this.shake = Math.max(this.shake, 0.18);
        });
        break;
      }
      case 'count':
        this.referee.gesture();
        break;
      case 'rise':
        this.arena.excite(0.7);
        break;
      case 'bell':
        this.arena.setLights(1);
        this.arena.excite(0.6);
        this.arena.flashBurst(12);
        break;
      case 'fight-end':
        this.arena.excite(1.2);
        this.arena.flashBurst(40);
        break;
      default:
        break;
    }
  }

  getAnimationDiagnostics(): Record<string, { missing: string[] }> {
    return { player: { missing: [...this.rigs.player.missingClips] }, opponent: { missing: [...this.rigs.opponent.missingClips] } };
  }

  get domElement(): HTMLCanvasElement { return this.renderer.domElement; }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
    this.post.setSize(this.width, this.height, this.renderer.getPixelRatio());
  }

  dispose(): void {
    this.resizeObserver.disconnect();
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
