import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GameEvent } from './game/types';
import { publicPath } from './paths';

export interface AssetEntry {
  url: string;
  source: string;
  license: string;
  author: string;
}
export interface AssetManifest {
  models: Record<string, AssetEntry>;
  textures: Record<string, AssetEntry>;
  audio: Record<string, AssetEntry>;
}
export interface ModelAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}
export interface AssetBundle {
  models: Record<string, THREE.Group>;
  modelAssets: Record<string, ModelAsset>;
  textures: Record<string, THREE.Texture>;
  /** The verified element is reused for playback, so each clip is fetched once. */
  audio: Record<string, HTMLAudioElement>;
  loaded: string[];
  missing: string[];
}

/** Load every manifest entry independently: one broken optional asset never blocks play. */
export async function loadAssets(onProgress?: (fraction: number, label: string) => void): Promise<AssetBundle> {
  const bundle: AssetBundle = {
    models: {}, modelAssets: {}, textures: {}, audio: {}, loaded: [], missing: [],
  };
  try {
    const response = await fetch(publicPath('assets/manifest.json'), { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Asset manifest HTTP ${response.status}`);
    const manifest = await response.json() as AssetManifest;
    const entries = [
      ...Object.entries(manifest.models).map(([key, entry]) => ({ kind: 'models' as const, key, entry })),
      ...Object.entries(manifest.textures).map(([key, entry]) => ({ kind: 'textures' as const, key, entry })),
      ...Object.entries(manifest.audio).map(([key, entry]) => ({ kind: 'audio' as const, key, entry })),
    ];
    let completed = 0;
    await Promise.all(entries.map(async ({ kind, key, entry }) => {
      const id = `${kind}.${key}`;
      try {
        const url = publicPath(entry.url);
        if (kind === 'models') {
          const result = await new GLTFLoader().loadAsync(url);
          bundle.modelAssets[key] = { scene: result.scene, animations: result.animations };
          bundle.models[key] = result.scene;
        } else if (kind === 'textures') {
          const texture = await new THREE.TextureLoader().loadAsync(url);
          texture.colorSpace = key.toLowerCase().includes('normal') ? THREE.NoColorSpace : THREE.SRGBColorSpace;
          texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
          texture.anisotropy = 4;
          bundle.textures[key] = texture;
        } else {
          bundle.audio[key] = await verifyAudio(url);
        }
        bundle.loaded.push(id);
      } catch (error) {
        bundle.missing.push(id);
        console.warn(`[assets] ${id} unavailable; using fallback`, error);
      } finally {
        completed += 1;
        onProgress?.(completed / entries.length, id);
      }
    }));
  } catch (error) {
    console.warn('[assets] manifest unavailable; using all fallbacks', error);
  }
  bundle.loaded.sort();
  bundle.missing.sort();
  return bundle;
}

function verifyAudio(url: string): Promise<HTMLAudioElement> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const timeout = window.setTimeout(() => finish(new Error(`Audio load timeout: ${url}`)), 20000);
    const finish = (error?: Error) => {
      window.clearTimeout(timeout);
      audio.removeEventListener('canplaythrough', ready);
      audio.removeEventListener('loadedmetadata', ready);
      audio.removeEventListener('error', failed);
      // Keep the loaded element on success: the SoundBank plays this one instead
      // of creating a second element and downloading the same clip twice.
      if (error) {
        audio.src = '';
        reject(error);
      } else {
        resolve(audio);
      }
    };
    const ready = () => finish();
    const failed = () => finish(new Error(`Audio failed to decode: ${url}`));
    audio.preload = 'auto';
    audio.addEventListener('canplaythrough', ready, { once: true });
    audio.addEventListener('loadedmetadata', ready, { once: true });
    audio.addEventListener('error', failed, { once: true });
    audio.src = url;
    audio.load();
  });
}

export class SoundBank {
  private clips = new Map<string, HTMLAudioElement>();
  private loops = new Map<string, HTMLAudioElement>();
  private muted = false;
  private volume = 0.55;
  readonly played: string[] = [];
  readonly failures: string[] = [];

  constructor(bundle: AssetBundle) {
    for (const [key, audio] of Object.entries(bundle.audio)) {
      audio.preload = 'auto';
      audio.volume = this.volume;
      this.clips.set(key, audio);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const audio of [...this.clips.values(), ...this.loops.values()]) audio.muted = muted;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    for (const audio of this.clips.values()) audio.volume = this.volume;
    for (const audio of this.loops.values()) audio.volume = keyVolume('loop', this.volume);
  }

  play(key: string, volume = 1): void {
    if (this.muted) return;
    const base = this.clips.get(key);
    if (!base) return;
    const audio = base.cloneNode(true) as HTMLAudioElement;
    audio.volume = Math.max(0, Math.min(1, this.volume * volume));
    audio.muted = this.muted;
    void audio.play()
      .then(() => { this.played.push(key); })
      .catch((error: unknown) => {
        this.failures.push(`${key}: ${error instanceof Error ? error.name : 'play failed'}`);
      });
  }

  startLoop(key: 'crowd' | 'ambience' | 'music'): void {
    if (this.loops.has(key)) return;
    const base = this.clips.get(key);
    if (!base) return;
    const audio = base.cloneNode(true) as HTMLAudioElement;
    audio.loop = true;
    audio.volume = this.volume * (key === 'music' ? 0.16 : 0.22);
    audio.muted = this.muted;
    this.loops.set(key, audio);
    void audio.play()
      .then(() => { this.played.push(`${key}:loop`); })
      .catch((error: unknown) => {
        this.failures.push(`${key}: ${error instanceof Error ? error.name : 'play failed'}`);
      });
  }

  stopLoop(key: 'crowd' | 'ambience' | 'music'): void {
    const audio = this.loops.get(key);
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    this.loops.delete(key);
  }

  handle(event: GameEvent): void {
    if (event.type === 'punch') this.play(event.kind === 'jab' ? 'punch' : 'punchAlt', 0.65);
    if (event.type === 'hit') this.play(event.damage > 9 ? 'hitHeavy' : 'hitLight');
    if (event.type === 'blocked') this.play('block', 0.8);
    if (event.type === 'bell') this.play('bellRound');
    if (event.type === 'round-end') this.play('bell');
    if (event.type === 'knockdown') this.play('ko');
    if (event.type === 'fight-end') this.play(event.result.reason === 'draw' ? 'gong' : 'bell', 0.9);
  }

  dispose(): void {
    for (const key of ['crowd', 'ambience', 'music'] as const) this.stopLoop(key);
    for (const audio of this.clips.values()) audio.pause();
  }
}

function keyVolume(_kind: 'loop', volume: number): number { return volume * 0.2; }
