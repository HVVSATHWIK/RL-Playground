export const ACTIONS = [
  'moveLeft',
  'moveRight',
  'punch',
  'kick',
  'block',
  'dodge',
] as const;

export type CombatAction = (typeof ACTIONS)[number];
export type Action = CombatAction | 'idle';
export const NUM_ACTIONS = ACTIONS.length; // 6 actions

export const ARENA_WIDTH = 800;
export const ARENA_DEPTH = 400; // 3D ring depth (-200 to +200)
export const FLOOR_Y = 320;
export const ROBOT_WIDTH = 40;
export const ROBOT_HEIGHT = 70;
export const MOVE_SPEED = 8.5;
export const DODGE_SPEED = 24;
export const PUNCH_RANGE = 78;
export const KICK_RANGE = 102;
export const PUNCH_DAMAGE = 10;
export const KICK_DAMAGE = 15;
/** Share of damage a raised guard removes. */
export const BLOCK_REDUCTION = 0.7;

// All timings are in simulation ticks (TICK_MS each).
export const TICK_MS = 52;
export const ROUND_TICKS = 800; // about 42 seconds
/** Ticks between starting a strike and it landing. This is the window for blocking or dodging. */
export const PUNCH_WINDUP = 2;
export const KICK_WINDUP = 5;
/** Ticks before the next strike can start, counted from the start of this one. */
export const PUNCH_COOLDOWN = 7;
export const KICK_COOLDOWN = 14;
/** Extra recovery when a strike is blocked or dodged, so good defence earns a counter. */
export const BLOCKED_RECOVERY = 3;
export const EVADED_RECOVERY = 5;
export const BLOCK_DURATION = 3;
export const DODGE_TICKS = 5; // cannot be hit
export const DODGE_COOLDOWN = 16;
export const PUNCH_STUN = 3;
export const KICK_STUN = 5;
export const GUARD_BREAK_STUN = 9;

export const MAX_HP = 100;
export const MAX_STAMINA = 100;
export const PUNCH_STAMINA = 8;
export const KICK_STAMINA = 14;
export const DODGE_STAMINA = 18;
export const BLOCK_STAMINA_PER_TICK = 0.8;
export const BLOCKED_HIT_STAMINA = 14;
/** A kick into a guard with less stamina than this breaks it. */
export const GUARD_BREAK_STAMINA = 20;
export const STAMINA_REGEN = 1.6;
export const KNOCKBACK = 12;
export const GRAVITY = 2.4;

/**
 * Nobody, robot included, sees a strike the instant it starts. An attack only becomes
 * visible to a policy after this many ticks, roughly a person's reaction time.
 */
export const REACTION_TICKS = 2;

export type AnimState = 'idle' | 'punching' | 'kicking' | 'blocking' | 'dodging' | 'stunned' | 'hit';

export interface DamageIndicator {
  value: number;
  x: number;
  y: number;
  age: number;
  isEvade?: boolean;
  isCrit?: boolean;
  isBlocked?: boolean;
  label?: string;
}

export interface FighterState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  hp: number;
  stamina: number;
  facing: 1 | -1; // 1 = right (+X), -1 = left (-X)
  animState: AnimState;
  animTimer: number;
  cooldown: number;
  dodgeCooldown: number;
  dodgeTimer: number;
  isBlocking: boolean;
  /** Strike in progress; it lands when windup reaches 0. */
  attack: 'punch' | 'kick' | null;
  windup: number;
  /** Ticks left in the round, the same for both fighters. */
  clock: number;
  lastAction: Action;
  roundReward: number;
  hitFlash: number;
  strikeHand: 0 | 1;
  sidestepDir: 1 | -1;
  damageNumbers: DamageIndicator[];
}

export function createFighter(x: number, facing: 1 | -1, z = 0): FighterState {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    hp: MAX_HP,
    stamina: MAX_STAMINA,
    facing,
    animState: 'idle',
    animTimer: 0,
    cooldown: 0,
    dodgeCooldown: 0,
    dodgeTimer: 0,
    isBlocking: false,
    attack: null,
    windup: 0,
    clock: ROUND_TICKS,
    lastAction: 'idle',
    roundReward: 0,
    hitFlash: 0,
    strikeHand: 0,
    sidestepDir: facing,
    damageNumbers: [],
  };
}

export function fighterDistance(a: FighterState, b: FighterState): number {
  // Sideways distance counts for less, so a sidestep does not make strikes miss by itself.
  return Math.hypot(a.x - b.x, (a.z - b.z) * 0.35);
}

/** False while stunned or committed to a strike: whatever is pressed is ignored. */
export function canAct(f: FighterState): boolean {
  return f.animState !== 'stunned' && f.windup <= 0;
}

/** Which of the six actions would do something right now. */
export function legalActions(f: FighterState): boolean[] {
  return [
    true,
    true,
    f.cooldown <= 0 && f.stamina >= PUNCH_STAMINA,
    f.cooldown <= 0 && f.stamina >= KICK_STAMINA,
    true,
    f.dodgeCooldown <= 0 && f.stamina >= DODGE_STAMINA,
  ];
}

/** The strike an opponent can see coming, allowing for reaction time. */
export function visibleAttack(f: FighterState): 'punch' | 'kick' | null {
  if (!f.attack) return null;
  const total = f.attack === 'punch' ? PUNCH_WINDUP : KICK_WINDUP;
  return total - f.windup >= REACTION_TICKS ? f.attack : null;
}

/**
 * The world as a small table index, for the tabular Q-learning opponent.
 * Written from the fighter's own side, so left and right look the same.
 */
export function discretizeState(self: FighterState, opponent: FighterState): number {
  const d = fighterDistance(self, opponent);
  const dist = d < 60 ? 0 : d <= PUNCH_RANGE ? 1 : d <= KICK_RANGE ? 2 : d < 135 ? 3 : d < 220 ? 4 : 5;
  const opp = opponent.animState === 'stunned' ? 3 : visibleAttack(opponent) ? 1 : opponent.isBlocking ? 2 : 0;
  const ready = self.cooldown <= 0 ? 0 : self.dodgeCooldown <= 0 ? 1 : 2;
  const energy = self.stamina < 25 ? 0 : self.stamina < 60 ? 1 : 2;
  const back = self.x <= opponent.x ? self.x : ARENA_WIDTH - self.x;
  const cornered = back < 90 ? 1 : 0;
  return (((dist * 4 + opp) * 3 + ready) * 3 + energy) * 2 + cornered;
}

export const STATE_SPACE_SIZE = 6 * 4 * 3 * 3 * 2; // 432
