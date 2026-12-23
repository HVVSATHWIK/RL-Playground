import * as F from './fighter';
import { type FighterState, type Action, createFighter, fighterDistance, legalActions } from './fighter';

export interface StepResult {
  redReward: number;
  blueReward: number;
  roundOver: boolean;
  winner: 'red' | 'blue' | 'draw' | null;
  /** True when the clock ended the round, so the winner was decided on health. */
  timeUp: boolean;
  redLanded: boolean;
  blueLanded: boolean;
  redDamage: number;
  blueDamage: number;
  redBlocked: boolean;
  blueBlocked: boolean;
  redEvaded: boolean;
  blueEvaded: boolean;
  /** Which strike resolved on this tick, landed or not. */
  redStrike: 'punch' | 'kick' | null;
  blueStrike: 'punch' | 'kick' | null;
}

/** What training pays for. 1 is the normal amount, 0 switches it off. */
export interface RewardWeights {
  aggression: number; // damage dealt
  survival: number; // damage taken
  defense: number; // blocks and dodges
  spacing: number; // staying close enough to fight
  winBonus: number; // the result of the round
}

export const DEFAULT_REWARD_WEIGHTS: RewardWeights = {
  aggression: 1,
  survival: 1,
  defense: 1,
  spacing: 1,
  winBonus: 1,
};

const PER_HP = 0.03;
const WIN = 3;
const SOLID_SEPARATION = 44;
const MIN_X = F.ROBOT_WIDTH / 2;
const MAX_X = F.ARENA_WIDTH - F.ROBOT_WIDTH / 2;

function clampArena(f: FighterState) {
  f.x = Math.max(MIN_X, Math.min(MAX_X, f.x));
  f.z = Math.max(-F.ARENA_DEPTH / 2, Math.min(F.ARENA_DEPTH / 2, f.z));
}

function separate(red: FighterState, blue: FighterState) {
  const [l, r] = red.x <= blue.x ? [red, blue] : [blue, red];
  if (r.x - l.x >= SOLID_SEPARATION) return;
  const mid = Math.max(
    MIN_X + SOLID_SEPARATION / 2,
    Math.min(MAX_X - SOLID_SEPARATION / 2, (l.x + r.x) / 2)
  );
  l.x = mid - SOLID_SEPARATION / 2;
  r.x = mid + SOLID_SEPARATION / 2;
}

/** Timers, movement and starting strikes. Returns the strike that reaches its target this tick. */
function advance(f: FighterState, wanted: Action, opp: FighterState): 'punch' | 'kick' | null {
  if (f.animTimer > 0) f.animTimer--;
  if (f.cooldown > 0) f.cooldown--;
  if (f.dodgeCooldown > 0) f.dodgeCooldown--;
  if (f.dodgeTimer > 0) f.dodgeTimer--;
  if (f.hitFlash > 0) f.hitFlash--;
  for (const d of f.damageNumbers) {
    d.age++;
    d.y -= 1.4;
  }
  if (f.damageNumbers.length) f.damageNumbers = f.damageNumbers.filter((d) => d.age < 36);

  if (f.y > 0 || f.vy !== 0) {
    f.y += f.vy;
    f.vy -= F.GRAVITY;
    if (f.y <= 0) f.y = f.vy = 0;
  }
  f.z *= 0.88;
  if (Math.abs(f.z) < 0.5) f.z = 0;

  f.isBlocking = false;
  const toOpp = opp.x >= f.x ? 1 : -1;

  if (f.animState === 'stunned') {
    if (f.animTimer > 0) {
      f.lastAction = 'idle';
      return null;
    }
    f.animState = 'idle';
  }

  // Committed to a strike: lunge in, and land it when the wind-up ends.
  if (f.attack) {
    const gap = Math.abs(opp.x - f.x);
    if (gap > SOLID_SEPARATION) f.x += toOpp * Math.min(f.attack === 'punch' ? 5 : 3, gap - SOLID_SEPARATION);
    clampArena(f);
    if (--f.windup > 0) return null;
    const strike = f.attack;
    f.attack = null;
    return strike;
  }

  if (f.animTimer <= 0) f.animState = 'idle';

  const i = F.ACTIONS.indexOf(wanted as F.CombatAction);
  const action: Action = i >= 0 && !legalActions(f)[i] ? 'idle' : wanted;
  f.lastAction = action;

  switch (action) {
    case 'moveLeft':
    case 'moveRight':
      f.x += action === 'moveLeft' ? -F.MOVE_SPEED : F.MOVE_SPEED;
      break;
    case 'punch':
    case 'kick': {
      const punch = action === 'punch';
      f.attack = action;
      f.windup = punch ? F.PUNCH_WINDUP : F.KICK_WINDUP;
      f.cooldown = punch ? F.PUNCH_COOLDOWN : F.KICK_COOLDOWN;
      f.stamina -= punch ? F.PUNCH_STAMINA : F.KICK_STAMINA;
      f.animState = punch ? 'punching' : 'kicking';
      f.animTimer = f.windup + 3;
      if (punch) f.strikeHand = f.strikeHand === 0 ? 1 : 0;
      break;
    }
    case 'block':
      f.isBlocking = true;
      f.animState = 'blocking';
      f.animTimer = F.BLOCK_DURATION;
      f.stamina = Math.max(0, f.stamina - F.BLOCK_STAMINA_PER_TICK);
      break;
    case 'dodge':
      f.animState = 'dodging';
      f.animTimer = F.DODGE_TICKS + 1;
      f.dodgeTimer = F.DODGE_TICKS;
      f.dodgeCooldown = F.DODGE_COOLDOWN;
      f.stamina -= F.DODGE_STAMINA;
      f.sidestepDir = f.sidestepDir === 1 ? -1 : 1;
      f.x -= toOpp * F.DODGE_SPEED;
      f.z += f.sidestepDir * 28;
      f.vy = 4.8;
      f.y = 2.2;
      break;
  }
  if (action === 'idle' || action === 'moveLeft' || action === 'moveRight') {
    f.stamina = Math.min(F.MAX_STAMINA, f.stamina + F.STAMINA_REGEN);
  }
  clampArena(f);
  return null;
}

interface Strike {
  damage: number;
  blocked: boolean;
  evaded: boolean;
  broke: boolean;
}

/** Works out a strike without applying it, so two that land together are both fair. */
function judge(strike: 'punch' | 'kick' | null, target: FighterState, dist: number): Strike {
  const miss = { damage: 0, blocked: false, evaded: false, broke: false };
  if (!strike || dist > (strike === 'punch' ? F.PUNCH_RANGE : F.KICK_RANGE)) return miss;
  if (target.dodgeTimer > 0) return { ...miss, evaded: true };
  const full = strike === 'punch' ? F.PUNCH_DAMAGE : F.KICK_DAMAGE;
  if (!target.isBlocking) return { ...miss, damage: full };
  if (strike === 'kick' && target.stamina < F.GUARD_BREAK_STAMINA) return { ...miss, damage: full, broke: true };
  return { ...miss, damage: Math.round(full * (1 - F.BLOCK_REDUCTION)), blocked: true };
}

function apply(hit: Strike, strike: 'punch' | 'kick' | null, attacker: FighterState, target: FighterState, push: number) {
  const y = F.FLOOR_Y - F.ROBOT_HEIGHT - 16;
  if (hit.evaded) {
    attacker.cooldown += F.EVADED_RECOVERY;
    target.damageNumbers.push({ value: 0, x: target.x, y, age: 0, isEvade: true, label: 'Dodged' });
    return;
  }
  if (hit.damage <= 0) return;
  const heavy = strike === 'kick' && !hit.blocked;
  target.hp = Math.max(0, target.hp - hit.damage);
  target.hitFlash = 4;
  target.x += push * F.KNOCKBACK * (hit.blocked ? 0.6 : heavy ? 1.8 : 1);
  clampArena(target);
  target.damageNumbers.push({
    value: hit.damage,
    x: target.x,
    y,
    age: 0,
    isCrit: heavy,
    isBlocked: hit.blocked,
    label: hit.broke ? `Guard broken −${hit.damage}` : hit.blocked ? `Blocked −${hit.damage}` : `−${hit.damage}`,
  });
  if (hit.blocked) {
    target.stamina = Math.max(0, target.stamina - F.BLOCKED_HIT_STAMINA);
    attacker.cooldown += F.BLOCKED_RECOVERY;
    return;
  }
  // A clean hit interrupts whatever the target was doing.
  target.attack = null;
  target.windup = 0;
  target.isBlocking = false;
  target.animState = 'stunned';
  target.animTimer = (hit.broke ? F.GUARD_BREAK_STUN : heavy ? F.KICK_STUN : F.PUNCH_STUN) + 1;
}

export function stepArena(
  red: FighterState,
  blue: FighterState,
  redAction: Action,
  blueAction: Action,
  w: RewardWeights = DEFAULT_REWARD_WEIGHTS
): StepResult {
  const before = fighterDistance(red, blue);

  const redStrike = advance(red, redAction, blue);
  const blueStrike = advance(blue, blueAction, red);
  separate(red, blue);
  red.facing = red.x <= blue.x ? 1 : -1;
  blue.facing = red.facing === 1 ? -1 : 1;

  const dist = fighterDistance(red, blue);
  const r = judge(redStrike, blue, dist);
  const b = judge(blueStrike, red, dist);
  apply(r, redStrike, red, blue, red.facing);
  apply(b, blueStrike, blue, red, blue.facing);
  separate(red, blue);

  red.clock--;
  blue.clock = red.clock;

  // Closing the gap is paid as a change in distance, so it cannot be farmed by walking to and fro.
  const far = (d: number) => Math.max(0, d - F.KICK_RANGE) / 300;
  const shared = (far(before) - far(dist)) * w.spacing - 0.0015 * w.spacing;
  const pay = (mine: Strike, theirs: Strike) =>
    shared +
    mine.damage * PER_HP * w.aggression -
    theirs.damage * PER_HP * w.survival +
    (theirs.evaded ? 0.15 : theirs.blocked ? 0.1 : 0) * w.defense;
  let redReward = pay(r, b);
  let blueReward = pay(b, r);

  const ko = red.hp <= 0 || blue.hp <= 0;
  const timeUp = !ko && red.clock <= 0;
  let winner: StepResult['winner'] = null;
  if (ko || timeUp) {
    winner = red.hp === blue.hp ? 'draw' : red.hp > blue.hp ? 'red' : 'blue';
    if (winner !== 'draw') {
      const s = winner === 'red' ? 1 : -1;
      redReward += s * WIN * w.winBonus;
      blueReward -= s * WIN * w.winBonus;
    }
  }
  red.roundReward += redReward;
  blue.roundReward += blueReward;

  return {
    redReward,
    blueReward,
    roundOver: ko || timeUp,
    winner,
    timeUp,
    redLanded: r.damage > 0,
    blueLanded: b.damage > 0,
    redDamage: r.damage,
    blueDamage: b.damage,
    redBlocked: r.blocked,
    blueBlocked: b.blocked,
    redEvaded: b.evaded,
    blueEvaded: r.evaded,
    redStrike,
    blueStrike,
  };
}

export function resetRound(red: FighterState, blue: FighterState) {
  Object.assign(red, createFighter(250, 1));
  Object.assign(blue, createFighter(F.ARENA_WIDTH - 250, -1));
}
