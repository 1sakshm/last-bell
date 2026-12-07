import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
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
  /** Raw encoded audio, decoded by the Web Audio mixer after a user gesture. */
  audio: Record<string, ArrayBuffer>;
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
          const response = await fetch(url);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          bundle.audio[key] = await response.arrayBuffer();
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

