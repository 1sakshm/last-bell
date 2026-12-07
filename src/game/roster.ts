import type { AttackKind, OpponentId } from './types';

export interface AIProfile {
  /** Seconds before reacting to an incoming punch. */
  reaction: number;
  /** Seconds between tactical decisions. */
  think: number;
  /** Likelihood of attacking when in range. */
  aggression: number;
  /** Likelihood of defending a punch it has seen. */
  defense: number;
  /** Among defensive choices, how often it slips instead of blocking. */
  slipRate: number;
  /** Chance to punish a whiffed punch. */
  punish: number;
  /** Chance a single punch is extended into a combination. */
  comboRate: number;
  bodyRate: number;
  /** Preferred fighting distance. */
  range: number;
  moveSpeed: number;
  /** Damage multiplier. */
  power: number;
  /** Knockdown resistance: lowers the chance a hurt blow drops them. */
  chin: number;
  /** Stamina regeneration multiplier. */
  engine: number;
  /** Weighted punch preferences. */
  punches: Record<AttackKind, number>;
  /** Learns the player's favourite punches and guards against them. */
  adapts: boolean;
  /** Telegraph extra startup for heavy shots (makes them readable). */
  telegraph: number;
}

export interface OpponentProfile {
  id: OpponentId;
  name: string;
  nickname: string;
  record: string;
  hometown: string;
  style: string;
  bio: string;
  tip: string;
  /** Visual tint applied to the rig's materials. */
  tint: number;
  trunks: number;
  scale: number;
  /** 0–5 for UI tale-of-the-tape bars. */
  ratings: { power: number; speed: number; defense: number; chin: number; stamina: number };
  rounds: number;
  ai: AIProfile;
}

const punches = (jab: number, cross: number, hook: number, uppercut: number): Record<AttackKind, number> => ({ jab, cross, hook, uppercut });

export const ROSTER: OpponentProfile[] = [
  {
    id: 'kid', name: 'Danny Reyes', nickname: 'The Kid', record: '4-2-0', hometown: 'Eastside Gym',
    style: 'Eager novice', bio: 'Fast hands, no plan. Throws wide and leaves the door open.',
    tip: 'Block his jab, then answer with a cross. He rarely punishes a miss.',
    tint: 0xffe3c9, trunks: 0x27a35a, scale: 0.97,
    ratings: { power: 1, speed: 2, defense: 1, chin: 2, stamina: 3 }, rounds: 3,
    ai: { reaction: 0.46, think: 0.5, aggression: 0.42, defense: 0.25, slipRate: 0.15, punish: 0.15, comboRate: 0.12, bodyRate: 0.15, range: 1.7, moveSpeed: 2.4, power: 0.7, chin: 0.9, engine: 1, punches: punches(5, 3, 2, 0.5), adapts: false, telegraph: 0.09 },
  },
  {
    id: 'brick', name: 'Bruno Kowalski', nickname: 'The Brick', record: '11-4-1', hometown: 'Dock Street',
    style: 'Plodding brawler', bio: 'Walks through jabs to land hooks that rattle the rafters.',
    tip: 'Stay outside and jab. When he loads a hook, slip it and counter.',
    tint: 0xffd2b0, trunks: 0x7a5530, scale: 1.08,
    ratings: { power: 4, speed: 1, defense: 2, chin: 4, stamina: 3 }, rounds: 3,
    ai: { reaction: 0.36, think: 0.36, aggression: 0.58, defense: 0.35, slipRate: 0.05, punish: 0.3, comboRate: 0.25, bodyRate: 0.35, range: 1.45, moveSpeed: 2.3, power: 1.15, chin: 1.35, engine: 0.9, punches: punches(2, 2, 5, 3), adapts: false, telegraph: 0.07 },
  },
  {
    id: 'viper', name: 'Marcus Vale', nickname: 'The Viper', record: '17-2-0', hometown: 'Southgate',
    style: 'Slick counter-puncher', bio: 'Waits for your mistakes and makes you pay double.',
    tip: 'Don\'t throw lazy power shots. Feint with jabs and attack his body.',
    tint: 0xd9f0ff, trunks: 0x1aa6a6, scale: 0.98,
    ratings: { power: 2, speed: 4, defense: 4, chin: 2, stamina: 3 }, rounds: 3,
    ai: { reaction: 0.22, think: 0.3, aggression: 0.42, defense: 0.58, slipRate: 0.5, punish: 0.6, comboRate: 0.35, bodyRate: 0.22, range: 1.85, moveSpeed: 3.0, power: 0.95, chin: 0.85, engine: 1.05, punches: punches(4, 4, 2, 1), adapts: true, telegraph: 0.05 },
  },
  {
    id: 'tank', name: 'Oleg Varga', nickname: 'The Tank', record: '22-1-0', hometown: 'Iron Valley',
    style: 'Pressure fighter', bio: 'Relentless forward pressure, heavy body work, endless gas tank.',
    tip: 'Uppercuts split his high guard. Keep moving laterally off the ropes.',
    tint: 0xf4c6a4, trunks: 0x5b2a86, scale: 1.12,
    ratings: { power: 4, speed: 2, defense: 3, chin: 5, stamina: 5 }, rounds: 4,
    ai: { reaction: 0.28, think: 0.24, aggression: 0.72, defense: 0.55, slipRate: 0.1, punish: 0.5, comboRate: 0.5, bodyRate: 0.48, range: 1.4, moveSpeed: 2.75, power: 1.1, chin: 1.5, engine: 1.35, punches: punches(3, 3, 4, 3), adapts: false, telegraph: 0.05 },
  },
  {
    id: 'ghost', name: 'Shinji Aoki', nickname: 'Ghost', record: '26-0-0', hometown: 'Harbor Lights',
    style: 'Elusive technician', bio: 'Undefeated. You will swing at air until your arms give out.',
    tip: 'Hooks catch slips. Save your stamina and punish him after he whiffs.',
    tint: 0xfff1e3, trunks: 0xe8e8ee, scale: 0.96,
    ratings: { power: 3, speed: 5, defense: 5, chin: 3, stamina: 4 }, rounds: 4,
    ai: { reaction: 0.16, think: 0.2, aggression: 0.55, defense: 0.78, slipRate: 0.6, punish: 0.85, comboRate: 0.55, bodyRate: 0.28, range: 1.8, moveSpeed: 3.35, power: 1.0, chin: 1.05, engine: 1.15, punches: punches(4, 3, 3, 2), adapts: true, telegraph: 0.035 },
  },
  {
    id: 'king', name: 'Rex Calloway', nickname: 'The King', record: '38-1-0', hometown: 'Champion of the World',
    style: 'Complete champion', bio: 'Power, speed, ring IQ. The last bell before the belt.',
    tip: 'Parry his jab, slip his cross, and make him respect your Haymaker.',
    tint: 0xf8d8b8, trunks: 0xd4a72c, scale: 1.06,
    ratings: { power: 5, speed: 4, defense: 5, chin: 5, stamina: 5 }, rounds: 5,
    ai: { reaction: 0.12, think: 0.16, aggression: 0.74, defense: 0.82, slipRate: 0.38, punish: 0.92, comboRate: 0.65, bodyRate: 0.36, range: 1.65, moveSpeed: 3.25, power: 1.2, chin: 1.6, engine: 1.25, punches: punches(4, 4, 3, 3), adapts: true, telegraph: 0.025 },
  },
];

export const SPARRING_PARTNER: OpponentProfile = {
  id: 'sparring', name: 'Coach Mo', nickname: 'Sparring Partner', record: '—', hometown: 'Last Bell Gym',
  style: 'Training partner', bio: 'Thirty years in the corner. He\'ll take your shots so you can learn.',
  tip: 'Follow the drills on the left. Health refills, nobody gets hurt.',
  tint: 0xe8d4c0, trunks: 0x3c4a5c, scale: 1.0,
  ratings: { power: 1, speed: 1, defense: 1, chin: 5, stamina: 5 }, rounds: 1,
  ai: { reaction: 0.6, think: 0.8, aggression: 0.0, defense: 0.0, slipRate: 0, punish: 0, comboRate: 0, bodyRate: 0, range: 1.6, moveSpeed: 1.8, power: 0.5, chin: 3, engine: 2, punches: punches(1, 1, 0, 0), adapts: false, telegraph: 0.25 },
};

export function getOpponent(id: OpponentId): OpponentProfile {
  return id === 'sparring' ? SPARRING_PARTNER : ROSTER.find((entry) => entry.id === id) ?? ROSTER[0];
}

export const TRAINING_DRILLS: Array<{ id: string; title: string; hint: string; target: number }> = [
  { id: 'move', title: 'Footwork', hint: 'Use W A S D to move. W closes distance, A/D circles. Get in range.', target: 1 },
  { id: 'jab', title: 'Land 3 jabs', hint: 'Jab with J (or left click). Fast, cheap, keeps him honest.', target: 3 },
  { id: 'cross', title: 'Land 2 crosses', hint: 'Cross with K (or right click). More power, a bit slower.', target: 2 },
  { id: 'hook', title: 'Land a hook', hint: 'Hook with L (or middle click). Short range, big damage, catches slips.', target: 1 },
  { id: 'uppercut', title: 'Land an uppercut', hint: 'Uppercut with U. Get close — it splits a high guard.', target: 1 },
  { id: 'body', title: 'Land 2 body shots', hint: 'Hold SHIFT while punching to go to the body. Drains stamina.', target: 2 },
  { id: 'combo', title: 'Land a 3-hit combo', hint: 'Chain punches quickly: J, J, K. Inputs buffer during recovery.', target: 1 },
  { id: 'block', title: 'Block 2 punches', hint: 'Coach will throw now. Hold SPACE to raise your guard.', target: 2 },
  { id: 'slip', title: 'Slip a punch', hint: 'Tap Q or E to weave left or right as his punch comes in.', target: 1 },
  { id: 'parry', title: 'Parry a punch', hint: 'Tap SPACE just as the punch lands (his glove glows) for a PARRY.', target: 1 },
  { id: 'counter', title: 'Land a counter', hint: 'Hit him while he is punching, or right after a slip or parry.', target: 1 },
  { id: 'haymaker', title: 'Throw a Haymaker', hint: 'Your momentum meter is full. Press F (gamepad R3) to unleash a HAYMAKER.', target: 1 },
];
