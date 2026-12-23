/**
 * The brain: a small dueling Q-network on flat typed arrays.
 * Two ReLU layers feed one "how good is this situation" value and one advantage per action.
 * Batched backpropagation with Adam. No libraries.
 */
export interface NetShape { inputs: number; hidden: [number, number]; actions: number }

export class QNet {
  readonly shape: NetShape;
  readonly params: Float32Array;
  /** Offsets of each block of parameters: weights then biases for layer 1, layer 2 and the head. */
  private readonly at: number[];
  // Most recent single prediction, kept so the interface can show it.
  h1: Float32Array;
  h2: Float32Array;

  constructor(shape: NetShape, params?: ArrayLike<number>, rng: () => number = Math.random) {
    this.shape = shape;
    const { inputs: n, hidden: [a, b], actions } = shape;
    const sizes = [n * a, a, a * b, b, b * (actions + 1), actions + 1];
    this.at = [0];
    for (const s of sizes) this.at.push(this.at[this.at.length - 1] + s);
    const total = this.at[6];
    this.params = new Float32Array(total);
    this.h1 = new Float32Array(a);
    this.h2 = new Float32Array(b);
    if (params) {
      if (params.length !== total) throw new Error(`Expected ${total} weights, got ${params.length}`);
      this.params.set(params);
      return;
    }
    // He initialisation, with a small head so early Q-values start near zero.
    [[0, n], [2, a], [4, b * 20]].forEach(([block, fanIn]) => {
      const limit = Math.sqrt(6 / fanIn);
      for (let i = this.at[block]; i < this.at[block + 1]; i++) this.params[i] = (rng() * 2 - 1) * limit;
    });
  }

  get size() { return this.params.length; }

  clone() { return new QNet(this.shape, this.params); }

  copyFrom(other: QNet, tau = 1) {
    const p = this.params, q = other.params;
    if (tau >= 1) p.set(q);
    else for (let i = 0; i < p.length; i++) p[i] += tau * (q[i] - p[i]);
  }

  /** Q-values for `count` states laid out one after another. */
  forward(x: Float32Array, count: number, tape?: Tape): Float32Array {
    const { inputs: n, hidden: [a, b], actions } = this.shape;
    const p = this.params, at = this.at;
    const H1 = tape ? tape.h1 : new Float32Array(count * a);
    const H2 = tape ? tape.h2 : new Float32Array(count * b);
    const Q = tape ? tape.q : new Float32Array(count * actions);
    dense(x, n, H1, a, count, p, at[0], at[1], true);
    dense(H1, a, H2, b, count, p, at[2], at[3], true);
    const head = tape ? tape.head : new Float32Array(count * (actions + 1));
    dense(H2, b, head, actions + 1, count, p, at[4], at[5], false);
    for (let k = 0; k < count; k++) {
      const o = k * (actions + 1);
      let mean = 0;
      for (let i = 1; i <= actions; i++) mean += head[o + i];
      mean /= actions;
      for (let i = 0; i < actions; i++) Q[k * actions + i] = head[o] + head[o + 1 + i] - mean;
    }
    return Q;
  }

  predict(state: ArrayLike<number>): number[] {
    const { hidden: [a, b], actions, inputs } = this.shape;
    const t = { h1: this.h1, h2: this.h2, head: new Float32Array(actions + 1), q: new Float32Array(actions) };
    if (t.h1.length !== a || t.h2.length !== b) throw new Error('bad shape');
    const x = state instanceof Float32Array ? state : Float32Array.from(state);
    if (x.length !== inputs) throw new Error(`Expected ${inputs} inputs, got ${x.length}`);
    return Array.from(this.forward(x, 1, t));
  }

  /** Gradient of the loss with respect to every weight, given dLoss/dQ. */
  backward(x: Float32Array, count: number, tape: Tape, dQ: Float32Array, grad: Float32Array) {
    const { inputs: n, hidden: [a, b], actions } = this.shape;
    const p = this.params, at = this.at;
    grad.fill(0);
    const dHead = new Float32Array(count * (actions + 1));
    for (let k = 0; k < count; k++) {
      let sum = 0;
      for (let i = 0; i < actions; i++) sum += dQ[k * actions + i];
      const o = k * (actions + 1);
      dHead[o] = sum;
      for (let i = 0; i < actions; i++) dHead[o + 1 + i] = dQ[k * actions + i] - sum / actions;
    }
    const d2 = new Float32Array(count * b), d1 = new Float32Array(count * a);
    denseBack(tape.h2, b, dHead, actions + 1, count, p, at[4], at[5], grad, d2, true);
    denseBack(tape.h1, a, d2, b, count, p, at[2], at[3], grad, d1, true);
    denseBack(x, n, d1, a, count, p, at[0], at[1], grad, null, false);
  }

  tape(count: number): Tape {
    const { hidden: [a, b], actions } = this.shape;
    return {
      h1: new Float32Array(count * a), h2: new Float32Array(count * b),
      head: new Float32Array(count * (actions + 1)), q: new Float32Array(count * actions),
    };
  }
}

export interface Tape { h1: Float32Array; h2: Float32Array; head: Float32Array; q: Float32Array }

function dense(x: Float32Array, n: number, y: Float32Array, m: number, count: number, p: Float32Array, w: number, bias: number, relu: boolean) {
  for (let k = 0; k < count; k++) {
    const xo = k * n, yo = k * m;
    for (let j = 0; j < m; j++) {
      let s = p[bias + j];
      const row = w + j * n;
      for (let i = 0; i < n; i++) s += p[row + i] * x[xo + i];
      y[yo + j] = relu && s < 0 ? 0 : s;
    }
  }
}

function denseBack(x: Float32Array, n: number, d: Float32Array, m: number, count: number, p: Float32Array, w: number, bias: number, grad: Float32Array, dx: Float32Array | null, xIsRelu: boolean) {
  for (let k = 0; k < count; k++) {
    const xo = k * n, yo = k * m;
    for (let j = 0; j < m; j++) {
      const g = d[yo + j];
      if (g === 0) continue;
      const row = w + j * n;
      grad[bias + j] += g;
      for (let i = 0; i < n; i++) grad[row + i] += g * x[xo + i];
      if (dx) for (let i = 0; i < n; i++) dx[xo + i] += g * p[row + i];
    }
    if (dx && xIsRelu) for (let i = 0; i < n; i++) if (x[xo + i] <= 0) dx[xo + i] = 0;
  }
}

export class Adam {
  private m: Float32Array;
  private v: Float32Array;
  private t = 0;
  constructor(size: number) {
    this.m = new Float32Array(size);
    this.v = new Float32Array(size);
  }
  step(params: Float32Array, grad: Float32Array, lr: number, clip = 5) {
    let norm = 0;
    for (let i = 0; i < grad.length; i++) norm += grad[i] * grad[i];
    norm = Math.sqrt(norm);
    const scale = norm > clip ? clip / norm : 1;
    this.t++;
    const c1 = 1 - Math.pow(0.9, this.t), c2 = 1 - Math.pow(0.999, this.t);
    for (let i = 0; i < grad.length; i++) {
      const g = grad[i] * scale;
      this.m[i] += 0.1 * (g - this.m[i]);
      this.v[i] += 0.001 * (g * g - this.v[i]);
      params[i] -= (lr * (this.m[i] / c1)) / (Math.sqrt(this.v[i] / c2) + 1e-8);
    }
  }
}
