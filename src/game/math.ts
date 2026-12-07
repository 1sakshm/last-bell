export class SeededRandom {
  constructor(private seed = 0x4f1bbcdc) {}
  next(): number {
    this.seed |= 0;
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let value = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
}

export const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
export const length = (x: number, z: number): number => Math.hypot(x, z);
export const distance = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
export const other = <T extends 'player' | 'opponent'>(id: T): 'player' | 'opponent' => id === 'player' ? 'opponent' : 'player';
