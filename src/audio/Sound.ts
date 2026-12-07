import type { GameEvent } from '../game/types';

type LoopKey = 'crowd' | 'ambience' | 'music';

/**
 * Web Audio mixer. Samples come from the asset manifest; whooshes, thuds,
 * risers, heartbeat and UI blips are synthesised so every action has a voice.
 */
export class SoundBank {
  private ctx?: AudioContext;
  private master?: GainNode;
  private sfx?: GainNode;
  private musicBus?: GainNode;
  private crowdBus?: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private loops = new Map<LoopKey, { source: AudioBufferSourceNode; gain: GainNode }>();
  private noise?: AudioBuffer;
  private muted = false;
  private musicEnabled = true;
  private volume = 0.6;
  private crowdLevel = 0.35;
  private crowdTarget = 0.35;
  private heartbeatTimer = 0;
  private dangerLevel = 0;
  private ducked?: boolean;
  readonly played: string[] = [];
  readonly failures: string[] = [];

  constructor(private readonly data: Record<string, ArrayBuffer>) {}

  /** Must be called from a user gesture before anything is audible. */
  unlock(): void {
    if (!this.ctx) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      this.ctx = new Context();
      this.master = this.ctx.createGain();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 4;
      this.master.connect(compressor).connect(this.ctx.destination);
      this.sfx = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.crowdBus = this.ctx.createGain();
      this.sfx.connect(this.master);
      this.musicBus.connect(this.master);
      this.crowdBus.connect(this.master);
      this.applyVolume();
      this.noise = this.makeNoise();
      for (const [key, bytes] of Object.entries(this.data)) {
        this.ctx.decodeAudioData(bytes.slice(0))
          .then((buffer) => { this.buffers.set(key, buffer); })
          .catch((error: unknown) => { this.failures.push(`${key}: ${error instanceof Error ? error.message : 'decode failed'}`); });
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private makeNoise(): AudioBuffer {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < channel.length; index += 1) channel[index] = Math.random() * 2 - 1;
    return buffer;
  }

  private applyVolume(): void {
    if (!this.master || !this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    this.musicBus?.gain.setTargetAtTime(this.musicEnabled ? 0.32 : 0, this.ctx.currentTime, 0.3);
  }

  setMuted(muted: boolean): void { this.muted = muted; this.applyVolume(); }
  setVolume(volume: number): void { this.volume = Math.max(0, Math.min(1, volume)); this.applyVolume(); }
  setMusic(enabled: boolean): void { this.musicEnabled = enabled; this.applyVolume(); }

  play(key: string, volume = 1, rate = 1): void {
    const ctx = this.ctx;
    const buffer = this.buffers.get(key);
    if (!ctx || !buffer || !this.sfx) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.sfx);
    source.start();
    this.played.push(key);
    if (this.played.length > 200) this.played.splice(0, 100);
  }

  startLoop(key: LoopKey): void {
    const ctx = this.ctx;
    if (!ctx || this.loops.has(key)) return;
    const buffer = this.buffers.get(key);
    if (!buffer) {
      // Buffers decode asynchronously; retry shortly.
      window.setTimeout(() => { if (this.buffers.has(key)) this.startLoop(key); }, 400);
      return;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const bus = key === 'music' ? this.musicBus! : key === 'crowd' ? this.crowdBus! : this.sfx!;
    source.connect(gain).connect(bus);
    source.start();
    gain.gain.setTargetAtTime(key === 'music' ? (this.ducked ? 0.45 : 1) : key === 'crowd' ? 0.55 : 0.18, ctx.currentTime, 0.8);
    this.loops.set(key, { source, gain });
  }

  stopLoop(key: LoopKey): void {
    const loop = this.loops.get(key);
    if (!loop || !this.ctx) return;
    loop.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    loop.source.stop(this.ctx.currentTime + 2);
    this.loops.delete(key);
  }

  /** Lower music under the fight; louder on menus. */
  setMusicDuck(fighting: boolean): void {
    const loop = this.loops.get('music');
    if (!loop || !this.ctx || this.ducked === fighting) return;
    this.ducked = fighting;
    loop.gain.gain.setTargetAtTime(fighting ? 0.45 : 1, this.ctx.currentTime, 0.6);
  }

  // ---- Synthesis -------------------------------------------------------------

  private whoosh(pitch: number, length: number, volume: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.sfx) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    const now = ctx.currentTime;
    filter.frequency.setValueAtTime(500 * pitch, now);
    filter.frequency.exponentialRampToValueAtTime(2400 * pitch, now + length * 0.6);
    filter.frequency.exponentialRampToValueAtTime(700 * pitch, now + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + length * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    source.connect(filter).connect(gain).connect(this.sfx);
    source.start(now, Math.random() * 0.5, length + 0.05);
  }

  private thud(frequency: number, length: number, volume: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(frequency * 2.2, now);
    osc.frequency.exponentialRampToValueAtTime(frequency, now + length * 0.4);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    osc.connect(gain).connect(this.sfx);
    osc.start(now);
    osc.stop(now + length + 0.05);
  }

  private chime(frequencies: number[], volume = 0.12, spacing = 0.07): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx) return;
    frequencies.forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const start = ctx.currentTime + index * spacing;
      osc.frequency.value = frequency;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
      osc.connect(gain).connect(this.sfx!);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }

  private riser(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.5);
    filter.frequency.setValueAtTime(400, now);
    filter.frequency.exponentialRampToValueAtTime(4000, now + 0.5);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.4);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
    osc.connect(filter).connect(gain).connect(this.sfx);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  /** Small UI blip for menu navigation. */
  ui(kind: 'move' | 'select' | 'back'): void {
    if (kind === 'move') this.chime([880], 0.035);
    else if (kind === 'select') this.chime([660, 990], 0.06, 0.05);
    else this.chime([520, 390], 0.05, 0.05);
  }

  swell(amount: number): void { this.crowdTarget = Math.min(1.3, this.crowdTarget + amount); }

  /** Per-frame: crowd dynamics and the low-health heartbeat. */
  tick(delta: number, playerHealth: number, fighting: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.crowdTarget = Math.max(fighting ? 0.35 : 0.22, this.crowdTarget - delta * 0.25);
    this.crowdLevel += (this.crowdTarget - this.crowdLevel) * Math.min(1, delta * 4);
    this.crowdBus?.gain.setTargetAtTime(this.crowdLevel, ctx.currentTime, 0.1);
    this.dangerLevel = fighting ? Math.max(0, Math.min(1, (30 - playerHealth) / 25)) : 0;
    if (this.dangerLevel > 0) {
      this.heartbeatTimer -= delta;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = 0.95 - this.dangerLevel * 0.35;
        this.thud(48, 0.22, 0.35 * this.dangerLevel);
        window.setTimeout(() => this.thud(44, 0.2, 0.25 * this.dangerLevel), 170);
      }
    }
  }

  handle(event: GameEvent): void {
    switch (event.type) {
      case 'punch':
        if (event.power) { this.whoosh(0.55, 0.45, 0.5); this.thud(70, 0.3, 0.2); }
        else this.whoosh(event.kind === 'jab' ? 1.3 : event.kind === 'cross' ? 1.05 : 0.8, event.kind === 'jab' ? 0.16 : 0.24, event.fighter === 'player' ? 0.22 : 0.15);
        break;
      case 'hit': {
        const heavy = event.damage > 4.5 || event.power || event.counter;
        this.play(heavy ? 'hitHeavy' : 'hitLight', heavy ? 1 : 0.85, event.kind === 'jab' ? 1.1 : 0.95);
        if (event.zone === 'body') this.thud(62, 0.18, 0.35);
        if (event.power) { this.play('hitHeavy', 1, 0.7); this.thud(40, 0.6, 0.7); this.swell(0.7); }
        else if (event.counter) { this.thud(55, 0.2, 0.3); this.swell(0.2); }
        else this.swell(0.06);
        break;
      }
      case 'blocked':
        this.play('block', event.guardBreak ? 1 : 0.7, event.guardBreak ? 0.8 : 1);
        break;
      case 'parry':
        this.play('block', 0.9, 1.35);
        this.chime([1320, 1980], 0.08, 0.03);
        this.swell(0.25);
        break;
      case 'dodged':
        if (event.perfect) { this.whoosh(1.6, 0.2, 0.18); this.chime([1760], 0.04); }
        break;
      case 'whiff':
        break;
      case 'rocked':
        this.swell(0.45);
        break;
      case 'momentum-ready':
        if (event.fighter === 'player') this.riser();
        break;
      case 'knockdown':
        this.play('ko', 1);
        this.thud(36, 0.9, 0.8);
        this.swell(1.0);
        break;
      case 'count':
        this.thud(180, 0.08, 0.25);
        break;
      case 'rise':
        this.swell(0.6);
        break;
      case 'intro':
        this.swell(0.4);
        break;
      case 'bell':
        this.play('bellRound', 0.9);
        this.swell(0.4);
        break;
      case 'round-end':
        this.play('bell', 0.9);
        this.swell(0.3);
        break;
      case 'drill-complete':
        this.chime([784, 988, 1175], 0.08);
        break;
      case 'training-complete':
        this.chime([523, 659, 784, 1047], 0.1, 0.1);
        break;
      case 'fight-end':
        this.play(event.result.reason === 'draw' ? 'gong' : 'bell', 1);
        this.swell(1.2);
        break;
    }
  }

  dispose(): void {
    for (const key of ['crowd', 'ambience', 'music'] as const) this.stopLoop(key);
    void this.ctx?.close();
  }
}
