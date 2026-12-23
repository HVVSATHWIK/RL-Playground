import { type FighterState, type Action, type CombatAction, ACTIONS, ARENA_WIDTH, canAct, createFighter, discretizeState } from './fighter';
import { stepArena, type RewardWeights, DEFAULT_REWARD_WEIGHTS } from './arena';
import { DQNAgent, extractObservation, legalMask, mirrorAction } from './dqnAgent';
import { TabularAgent } from './fightAgent';
import { DRILLS, expertAction, randomAction } from './expertPolicy';

export type Policy = (self: FighterState, opp: FighterState) => Action;

export interface RoundResult { won: boolean; draw: boolean; reward: number; ticks: number }

/** Plays the learner against a changing cast of opponents and learns from every decision. */
export class Trainer {
  agent: DQNAgent;
  weights: RewardWeights = { ...DEFAULT_REWARD_WEIGHTS };
  /** Earlier copies of itself, to fight against. */
  private past: DQNAgent[] = [];
  private decisions = 0;
  trainEvery = 2;
  /** Extra opponents to mix in, such as the finished table robot. */
  sparring: Policy[] = [];

  constructor(agent = new DQNAgent()) { this.agent = agent; }

  private opponent(): Policy {
    const roll = Math.random();
    if (roll < 0.35 && this.past.length) {
      const p = this.past[Math.floor(Math.random() * this.past.length)];
      return (s, o) => p.chooseAction(s, o).action;
    }
    if (roll < 0.55 && this.sparring.length) return this.sparring[Math.floor(Math.random() * this.sparring.length)];
    if (roll < 0.75) return expertAction;
    const drills = [randomAction, ...Object.values(DRILLS)];
    return drills[Math.floor(Math.random() * drills.length)];
  }

  playRound(opponent: Policy = this.opponent()): RoundResult {
    const { agent } = this;
    const gap = Math.random() < 0.4 ? 300 : 90 + Math.random() * 300;
    const mid = ARENA_WIDTH / 2 + (Math.random() - 0.5) * (ARENA_WIDTH - gap - 60);
    const onLeft = Math.random() < 0.5;
    const me = createFighter(mid - (onLeft ? gap : -gap) / 2, onLeft ? 1 : -1);
    const foe = createFighter(mid + (onLeft ? gap : -gap) / 2, onLeft ? -1 : 1);

    const mine = new Recorder(agent), theirs = new Recorder(agent);
    let ticks = 0;
    for (;;) {
      let act: Action = 'idle';
      if (canAct(me)) {
        const pick = agent.chooseAction(me, foe);
        act = pick.action;
        mine.decide(me, foe, pick.index);
        if (++this.decisions % this.trainEvery === 0) agent.trainStep();
      }
      const foeAct = opponent(foe, me);
      // Q-learning can learn from anyone's experience, so the opponent's moves are lessons too.
      if (canAct(foe)) theirs.decide(foe, me, ACTIONS.indexOf(foeAct as CombatAction));
      const res = stepArena(me, foe, act, foeAct, this.weights);
      mine.pay(res.redReward);
      theirs.pay(res.blueReward);
      ticks++;
      if (res.roundOver) {
        mine.finish();
        theirs.finish();
        agent.endRound();
        if (agent.episodesTrained % 100 === 0) {
          const copy = new DQNAgent({ bufferCapacity: 1 });
          copy.loadParams(agent.qNetwork.params);
          this.past.push(copy);
          if (this.past.length > 12) this.past.splice(1 + Math.floor(Math.random() * 6), 1);
        }
        return { won: res.winner === 'red', draw: res.winner === 'draw', reward: me.roundReward, ticks };
      }
    }
  }
}

/** Turns one fighter's round into lessons, one per decision, however many ticks each took. */
class Recorder {
  private agent: DQNAgent;
  private state: number[] | null = null;
  private action = 0;
  private paid = 0;
  private waited = 0;
  constructor(agent: DQNAgent) { this.agent = agent; }

  decide(self: FighterState, opp: FighterState, index: number) {
    const now = extractObservation(self, opp);
    const mask = legalMask(self);
    if (this.state) {
      this.agent.replayBuffer.push({
        state: this.state, action: this.action, reward: this.paid, nextState: now,
        discount: Math.pow(this.agent.config.gamma, this.waited), nextMask: mask,
      });
    }
    this.action = mirrorAction(index, self, opp);
    // Standing still is not one of the six actions, so there is nothing to learn from it.
    this.state = index >= 0 && mask & (1 << this.action) ? now : null;
    this.paid = this.waited = 0;
  }
  pay(reward: number) {
    this.paid += Math.pow(this.agent.config.gamma, this.waited++) * reward;
  }
  finish() {
    if (this.state) this.agent.replayBuffer.push({ state: this.state, action: this.action, reward: this.paid, nextState: this.state, discount: 0, nextMask: 63 });
  }
}

export function trainTabular(agent: TabularAgent, rounds: number, gamma = 0.985) {
  const foes: Policy[] = [expertAction, expertAction, randomAction, ...Object.values(DRILLS)];
  for (let r = 0; r < rounds; r++) {
    agent.epsilon = Math.max(0.05, 0.6 * (1 - r / (rounds * 0.7)));
    agent.alpha = Math.max(0.01, 0.12 * (1 - r / rounds));
    const foePolicy = foes[r % foes.length];
    const me = createFighter(250, 1), foe = createFighter(ARENA_WIDTH - 250, -1);
    let s = -1, a = 0, paid = 0, waited = 0;
    for (;;) {
      let act: Action = 'idle';
      if (canAct(me)) {
        const now = discretizeState(me, foe);
        if (s >= 0) agent.update(s, a, paid, now, legalMask(me), Math.pow(gamma, waited));
        const pick = agent.chooseAction(me, foe);
        act = pick.action;
        a = mirrorAction(pick.index, me, foe);
        s = now;
        paid = waited = 0;
      }
      const res = stepArena(me, foe, act, foePolicy(foe, me));
      paid += Math.pow(gamma, waited) * res.redReward;
      waited++;
      if (res.roundOver) {
        agent.update(s, a, paid, 0, 63, 0);
        break;
      }
    }
  }
  agent.epsilon = 0;
}

export interface DuelResult { rounds: number; wins: number; losses: number; draws: number; health: number; foeHealth: number; seconds: number; knockouts: number }

/** A fair test: no learning, sides swapped every round, and slightly varied starting positions. */
export function duel(a: Policy, b: Policy, rounds: number): DuelResult {
  const out: DuelResult = { rounds, wins: 0, losses: 0, draws: 0, health: 0, foeHealth: 0, seconds: 0, knockouts: 0 };
  let ticks = 0;
  for (let r = 0; r < rounds; r++) {
    const red = createFighter(210 + Math.random() * 80, 1), blue = createFighter(ARENA_WIDTH - 210 - Math.random() * 80, -1);
    const aRed = r % 2 === 0;
    for (;;) {
      const res = stepArena(red, blue, (aRed ? a : b)(red, blue), (aRed ? b : a)(blue, red));
      ticks++;
      if (!res.roundOver) continue;
      if (res.winner === 'draw') out.draws++;
      else if ((res.winner === 'red') === aRed) out.wins++;
      else out.losses++;
      if (!res.timeUp) out.knockouts++;
      out.health += aRed ? red.hp : blue.hp;
      out.foeHealth += aRed ? blue.hp : red.hp;
      break;
    }
  }
  out.health = Math.round(out.health / rounds);
  out.foeHealth = Math.round(out.foeHealth / rounds);
  out.seconds = +((ticks / rounds) * 0.052).toFixed(1);
  return out;
}
