import {
  type FighterState, type Action, ACTIONS, PUNCH_RANGE, KICK_RANGE, GUARD_BREAK_STAMINA,
  canAct, fighterDistance, legalActions, visibleAttack,
} from './fighter';

const toward = (self: FighterState, opp: FighterState): Action => (opp.x > self.x ? 'moveRight' : 'moveLeft');
const away = (self: FighterState, opp: FighterState): Action => (opp.x > self.x ? 'moveLeft' : 'moveRight');

/** A hand-written fighter: closes in, defends what it sees, and punishes openings. */
export function expertAction(self: FighterState, opp: FighterState): Action {
  if (!canAct(self)) return 'idle';
  const dist = fighterDistance(self, opp);
  const [, , punch, kick, , dodge] = legalActions(self);
  const threat = visibleAttack(opp);

  if (threat && dist <= KICK_RANGE + 12) {
    if (dodge && Math.random() < 0.4) return 'dodge';
    return self.stamina > GUARD_BREAK_STAMINA ? 'block' : away(self, opp);
  }
  if (dist > KICK_RANGE) return self.stamina < 25 && dist < 170 ? away(self, opp) : toward(self, opp);

  if (opp.animState === 'stunned' || opp.cooldown > 5) {
    if (kick && (dist > PUNCH_RANGE || opp.cooldown > 7)) return 'kick';
    if (punch && dist <= PUNCH_RANGE) return 'punch';
    return toward(self, opp);
  }
  if (opp.isBlocking && opp.stamina < GUARD_BREAK_STAMINA + 6 && kick) return 'kick';

  const roll = Math.random();
  if (dist <= PUNCH_RANGE) {
    if (punch && roll < 0.7) return 'punch';
    if (kick && roll < 0.8) return 'kick';
    if (self.cooldown > 0) return roll < 0.45 ? 'block' : away(self, opp);
    return roll < 0.9 ? 'block' : away(self, opp);
  }
  if (kick && roll < 0.3) return 'kick';
  return roll < 0.8 ? toward(self, opp) : 'block';
}

export function randomAction(self: FighterState): Action {
  const legal = legalActions(self);
  const pool = ACTIONS.filter((_, i) => legal[i]);
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Simple one-trick fighters. The network has to learn an answer to each of them. */
export const DRILLS: Record<'puncher' | 'kicker' | 'turtle' | 'runner', (s: FighterState, o: FighterState) => Action> = {
  puncher: (s, o) => (fighterDistance(s, o) > PUNCH_RANGE ? toward(s, o) : legalActions(s)[2] ? 'punch' : 'idle'),
  kicker: (s, o) => (fighterDistance(s, o) > KICK_RANGE ? toward(s, o) : legalActions(s)[3] ? 'kick' : away(s, o)),
  turtle: (s, o) => {
    if (fighterDistance(s, o) > KICK_RANGE) return s.stamina < 60 ? 'idle' : toward(s, o);
    if (o.cooldown > 4 && legalActions(s)[2]) return 'punch';
    return s.stamina > 12 ? 'block' : away(s, o);
  },
  runner: (s, o) => {
    const d = fighterDistance(s, o);
    if (d < 130) return legalActions(s)[3] && Math.random() < 0.25 ? 'kick' : away(s, o);
    return Math.random() < 0.4 ? toward(s, o) : 'idle';
  },
};
