import * as F from './fighter';
import { type FighterState, type Action, ACTIONS, NUM_ACTIONS, ARENA_WIDTH, canAct, fighterDistance, legalActions, visibleAttack } from './fighter';
import { QNet, Adam, type NetShape } from './qnet';

export const OBSERVATION_LABELS = [
  'Distance', 'Distance (close up)', 'Room behind me', 'Room behind them', 'My health', 'Their health',
  'My stamina', 'Their stamina', 'My recovery', 'Their recovery', 'My dodge timer', 'Their dodge timer',
  'Punch coming', 'Kick coming', 'Time until it lands', 'They are stunned', 'They are blocking',
  'They are dodging', 'In punch range', 'In kick range', 'Time left', 'Health lead', 'Their guard is weak', 'I can strike',
] as const;
export const OBSERVATION_SIZE = OBSERVATION_LABELS.length;
export const NET_SHAPE: NetShape = { inputs: OBSERVATION_SIZE, hidden: [64, 64], actions: NUM_ACTIONS };

const unit = (v: number) => Math.max(0, Math.min(1, v));

/** What the network sees: 24 numbers from the fighter's own side, so left and right look the same. */
export function extractObservation(self: FighterState, opp: FighterState): number[] {
  const left = self.x <= opp.x;
  const d = fighterDistance(self, opp);
  const seen = visibleAttack(opp);
  const hidden = opp.attack !== null && seen === null; // too early to notice
  return [
    unit(d / 500),
    unit((d - 44) / 90),
    unit((left ? self.x : ARENA_WIDTH - self.x) / 400),
    unit((left ? ARENA_WIDTH - opp.x : opp.x) / 400),
    self.hp / F.MAX_HP,
    opp.hp / F.MAX_HP,
    self.stamina / F.MAX_STAMINA,
    opp.stamina / F.MAX_STAMINA,
    unit(self.cooldown / F.KICK_COOLDOWN),
    hidden ? 0 : unit(opp.cooldown / F.KICK_COOLDOWN),
    self.dodgeCooldown / F.DODGE_COOLDOWN,
    opp.dodgeCooldown / F.DODGE_COOLDOWN,
    seen === 'punch' ? 1 : 0,
    seen === 'kick' ? 1 : 0,
    seen ? opp.windup / F.KICK_WINDUP : 0,
    opp.animState === 'stunned' ? unit(opp.animTimer / F.GUARD_BREAK_STUN) : 0,
    opp.isBlocking ? 1 : 0,
    opp.dodgeTimer / F.DODGE_TICKS,
    d <= F.PUNCH_RANGE ? 1 : 0,
    d <= F.KICK_RANGE ? 1 : 0,
    unit(self.clock / F.ROUND_TICKS),
    (self.hp - opp.hp) / F.MAX_HP,
    opp.stamina < F.GUARD_BREAK_STAMINA ? 1 : 0,
    self.cooldown <= 0 && self.stamina >= F.PUNCH_STAMINA ? 1 : 0,
  ];
}

/** Bit per action. Actions 0 and 1 are "back" and "forward" inside the network. */
export function legalMask(self: FighterState): number {
  return legalActions(self).reduce((m, ok, i) => (ok ? m | (1 << i) : m), 0);
}

/** Swaps left/right for back/forward when standing on the right. Works both ways. */
export function mirrorAction(index: number, self?: FighterState, opp?: FighterState): number {
  return index < 2 && self && opp && self.x > opp.x ? 1 - index : index;
}

export interface Transition {
  state: ArrayLike<number>;
  action: number;
  reward: number;
  nextState: ArrayLike<number>;
  /** 0 ends the round; otherwise gamma to the power of the ticks that passed. */
  discount: number;
  nextMask: number;
}

export class ReplayBuffer {
  readonly capacity: number;
  private s: Float32Array;
  private n: Float32Array;
  private a: Uint8Array;
  private m: Uint8Array;
  private r: Float32Array;
  private g: Float32Array;
  private count = 0;
  private head = 0;
  private readonly width: number;

  constructor(capacity = 60000, width = OBSERVATION_SIZE) {
    this.capacity = capacity;
    this.width = width;
    this.s = new Float32Array(capacity * width);
    this.n = new Float32Array(capacity * width);
    this.a = new Uint8Array(capacity);
    this.m = new Uint8Array(capacity);
    this.r = new Float32Array(capacity);
    this.g = new Float32Array(capacity);
  }
  push(t: Transition) {
    const i = this.head;
    this.s.set(t.state, i * this.width);
    this.n.set(t.nextState, i * this.width);
    this.a[i] = t.action;
    this.m[i] = t.nextMask;
    this.r[i] = t.reward;
    this.g[i] = t.discount;
    this.head = (i + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }
  size() { return this.count; }
  clear() { this.count = this.head = 0; }
  sample(k: number) {
    const w = this.width;
    const out = {
      count: k, states: new Float32Array(k * w), next: new Float32Array(k * w), actions: new Uint8Array(k),
      masks: new Uint8Array(k), rewards: new Float32Array(k), discounts: new Float32Array(k),
    };
    for (let j = 0; j < k; j++) {
      const i = Math.floor(Math.random() * this.count);
      out.states.set(this.s.subarray(i * w, i * w + w), j * w);
      out.next.set(this.n.subarray(i * w, i * w + w), j * w);
      out.actions[j] = this.a[i];
      out.masks[j] = this.m[i];
      out.rewards[j] = this.r[i];
      out.discounts[j] = this.g[i];
    }
    return out;
  }
}

export interface DQNConfig {
  learningRate: number;
  gamma: number; // per simulation tick
  epsilonStart: number;
  epsilonMin: number;
  /** Rounds over which exploration falls from start to minimum. */
  epsilonRounds: number;
  batchSize: number;
  tau: number;
  bufferCapacity: number;
}

export const DEFAULT_DQN_CONFIG: DQNConfig = {
  learningRate: 0.0007,
  gamma: 0.985,
  epsilonStart: 1,
  epsilonMin: 0.05,
  epsilonRounds: 300,
  batchSize: 64,
  tau: 0.004,
  bufferCapacity: 60000,
};

export interface SavedBrain {
  format: 'robo-dojo-agent';
  version: '2.0';
  name: string;
  timestamp: string;
  shape: NetShape;
  params: number[];
  rounds: number;
}

export function bestLegal(q: ArrayLike<number>, mask: number, offset = 0): number {
  let best = -1;
  for (let i = 0; i < NUM_ACTIONS; i++) if (mask & (1 << i) && (best < 0 || q[offset + i] > q[offset + best])) best = i;
  return best;
}

export class DQNAgent {
  qNetwork: QNet;
  targetNetwork: QNet;
  replayBuffer: ReplayBuffer;
  config: DQNConfig;
  epsilon: number;
  updates = 0;
  episodesTrained = 0;
  lastLoss = 0;
  private adam: Adam;
  private grad: Float32Array;

  constructor(config: Partial<DQNConfig> = {}) {
    this.config = { ...DEFAULT_DQN_CONFIG, ...config };
    this.epsilon = this.config.epsilonStart;
    this.qNetwork = new QNet(NET_SHAPE);
    this.targetNetwork = this.qNetwork.clone();
    this.replayBuffer = new ReplayBuffer(this.config.bufferCapacity);
    this.adam = new Adam(this.qNetwork.size);
    this.grad = new Float32Array(this.qNetwork.size);
  }

  predict(state: ArrayLike<number>) { return this.qNetwork.predict(state); }

  /**
   * Picks an action. Q-values come back in screen order (left, right, punch, ...),
   * whichever side the fighter is on.
   */
  chooseAction(self: FighterState, opp: FighterState, greedy = false): { action: Action; index: number; qValues: number[]; explored: boolean } {
    const ego = this.predict(extractObservation(self, opp));
    const qValues = ego.map((_, i) => ego[mirrorAction(i, self, opp)]);
    if (!canAct(self)) return { action: 'idle', index: -1, qValues, explored: false };
    const mask = legalMask(self);
    const explored = !greedy && Math.random() < this.epsilon;
    let ego_i: number;
    if (explored) {
      const pool = ACTIONS.map((_, i) => i).filter((i) => mask & (1 << i));
      ego_i = pool[Math.floor(Math.random() * pool.length)];
    } else ego_i = bestLegal(ego, mask);
    const index = mirrorAction(ego_i, self, opp);
    return { action: ACTIONS[index], index, qValues, explored };
  }

  /** One Double DQN step: the live network picks the next action, the target network scores it. */
  trainStep(): number | null {
    const k = this.config.batchSize;
    if (this.replayBuffer.size() < k * 8) return null;
    const b = this.replayBuffer.sample(k);
    const nextLive = this.qNetwork.forward(b.next, k);
    const nextTarget = this.targetNetwork.forward(b.next, k);
    const tape = this.qNetwork.tape(k);
    const q = this.qNetwork.forward(b.states, k, tape);
    const dQ = new Float32Array(q.length);
    let loss = 0;
    for (let j = 0; j < k; j++) {
      const o = j * NUM_ACTIONS;
      const next = b.discounts[j] > 0 ? nextTarget[o + bestLegal(nextLive, b.masks[j], o)] : 0;
      const err = q[o + b.actions[j]] - (b.rewards[j] + b.discounts[j] * next);
      loss += Math.abs(err) <= 1 ? 0.5 * err * err : Math.abs(err) - 0.5;
      dQ[o + b.actions[j]] = Math.max(-1, Math.min(1, err)) / k;
    }
    this.qNetwork.backward(b.states, k, tape, dQ, this.grad);
    this.adam.step(this.qNetwork.params, this.grad, this.config.learningRate);
    this.targetNetwork.copyFrom(this.qNetwork, this.config.tau);
    this.updates++;
    return (this.lastLoss = loss / k);
  }

  endRound() {
    this.episodesTrained++;
    const { epsilonStart, epsilonMin, epsilonRounds } = this.config;
    const done = Math.min(1, this.episodesTrained / epsilonRounds);
    this.epsilon = epsilonStart + (epsilonMin - epsilonStart) * done;
  }

  exportToJSON(name = 'My robot'): string {
    const brain: SavedBrain = {
      format: 'robo-dojo-agent', version: '2.0', name, timestamp: new Date().toISOString(),
      shape: this.qNetwork.shape, params: Array.from(this.qNetwork.params, (v) => +v.toFixed(5)), rounds: this.episodesTrained,
    };
    return JSON.stringify(brain);
  }

  importFromJSON(json: string): { success: boolean; error?: string } {
    let d: SavedBrain;
    try {
      d = JSON.parse(json);
    } catch {
      return { success: false, error: 'That file is not valid JSON.' };
    }
    if (d?.format !== 'robo-dojo-agent') return { success: false, error: 'That is not a Robo-Dojo robot file.' };
    if (d.version !== '2.0') return { success: false, error: 'That robot was saved by the old version and learned different rules. Please train a new one.' };
    if (JSON.stringify(d.shape) !== JSON.stringify(NET_SHAPE)) return { success: false, error: 'That robot has a different brain size.' };
    if (!Array.isArray(d.params) || d.params.length !== this.qNetwork.size || !d.params.every(Number.isFinite)) {
      return { success: false, error: 'That robot file is damaged.' };
    }
    this.loadParams(d.params, d.rounds);
    return { success: true };
  }

  loadParams(params: ArrayLike<number>, rounds = 0) {
    this.qNetwork.params.set(params);
    this.targetNetwork.copyFrom(this.qNetwork);
    this.adam = new Adam(this.qNetwork.size);
    this.replayBuffer.clear();
    this.episodesTrained = Number.isFinite(rounds) ? rounds : 0;
    this.epsilon = this.config.epsilonMin;
  }
}
