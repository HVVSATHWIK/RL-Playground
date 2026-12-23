import { type FighterState, type Action, ACTIONS, NUM_ACTIONS, STATE_SPACE_SIZE, canAct, discretizeState } from './fighter';
import { bestLegal, legalMask, mirrorAction } from './dqnAgent';

/** Classic Q-learning: one row of six numbers for each of 432 situations, and no network. */
export class TabularAgent {
  table: Float32Array;
  epsilon: number;
  alpha: number;

  constructor(table?: ArrayLike<number>, epsilon = 0, alpha = 0.1) {
    this.table = new Float32Array(STATE_SPACE_SIZE * NUM_ACTIONS);
    if (table) this.table.set(table);
    this.epsilon = epsilon;
    this.alpha = alpha;
  }

  row(state: number) { return this.table.subarray(state * NUM_ACTIONS, (state + 1) * NUM_ACTIONS); }

  chooseAction(self: FighterState, opp: FighterState): { action: Action; index: number; qValues: number[] } {
    const row = this.row(discretizeState(self, opp));
    const qValues = Array.from(row, (_, i) => row[mirrorAction(i, self, opp)]);
    if (!canAct(self)) return { action: 'idle', index: -1, qValues };
    const mask = legalMask(self);
    const pool = ACTIONS.map((_, i) => i).filter((i) => mask & (1 << i));
    const ego = Math.random() < this.epsilon ? pool[Math.floor(Math.random() * pool.length)] : bestLegal(row, mask);
    const index = mirrorAction(ego, self, opp);
    return { action: ACTIONS[index], index, qValues };
  }

  update(state: number, egoAction: number, reward: number, next: number, nextMask: number, discount: number) {
    const row = this.row(state);
    const ahead = discount > 0 ? discount * this.row(next)[bestLegal(this.row(next), nextMask)] : 0;
    row[egoAction] += this.alpha * (reward + ahead - row[egoAction]);
  }
}
