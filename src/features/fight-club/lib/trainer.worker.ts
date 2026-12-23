import { DQNAgent } from './dqnAgent';
import { DEFAULT_REWARD_WEIGHTS, type RewardWeights } from './arena';
import { think } from './robots';
import { Trainer, duel } from './trainer';

export interface Progress {
  type: 'progress';
  /** Which robot this is about, in case the person has switched since. */
  robot: string;
  rounds: number;
  params: number[];
  exploring: number;
  loss: number;
  memories: number;
  perSecond: number;
  /** Set when a fresh test against the Contender was just run. */
  test?: { round: number; wins: number };
  /** Share of rounds won against the Champion, once it is good enough to try. */
  champion?: number;
}
export type Command =
  | { type: 'start'; weights: RewardWeights; learningRate: number }
  | { type: 'pause' }
  | { type: 'settings'; weights: RewardWeights; learningRate: number }
  | { type: 'load'; robot: string; params: number[]; rounds: number }

let trainer = new Trainer();
let running = false;
let robot = '';
let champion: number | undefined;
let session = 0;
let lastTest = -1;
const send = (m: Progress) => self.postMessage(m);

function apply(weights: RewardWeights, learningRate: number) {
  trainer.weights = { ...DEFAULT_REWARD_WEIGHTS, ...weights };
  trainer.agent.config.learningRate = learningRate;
}

function report(perSecond: number, test?: Progress['test']) {
  const a = trainer.agent;
  send({
    type: 'progress', robot, champion, rounds: a.episodesTrained, params: Array.from(a.qNetwork.params), exploring: a.epsilon,
    loss: a.lastLoss, memories: a.replayBuffer.size(), perSecond, test,
  });
}

function examine(): Progress['test'] {
  const a = trainer.agent;
  lastTest = a.episodesTrained;
  const { wins } = duel((s, o) => a.chooseAction(s, o, true).action, (s, o) => think('contender', s, o).action, 40);
  champion = wins >= 36 ? duel((s, o) => a.chooseAction(s, o, true).action, (s, o) => think('champion', s, o).action, 24).wins / 24 : undefined;
  return { round: a.episodesTrained, wins: wins / 40 };
}

function work(mine: number) {
  if (!running || mine !== session) return;
  const start = performance.now();
  let n = 0;
  do {
    trainer.playRound();
    n++;
  } while (performance.now() - start < 200 && trainer.agent.episodesTrained % 25 !== 0);
  const rate = n / ((performance.now() - start) / 1000);
  report(rate, trainer.agent.episodesTrained % 25 === 0 && lastTest !== trainer.agent.episodesTrained ? examine() : undefined);
  setTimeout(() => work(mine), 0); // let messages in
}

self.addEventListener('message', (e: MessageEvent<Command>) => {
  const m = e.data;
  if (m.type === 'start') {
    apply(m.weights, m.learningRate);
    if (running) return;
    running = true;
    if (trainer.agent.episodesTrained === 0) report(0, examine());
    work(++session);
  } else if (m.type === 'pause') {
    running = false;
    session++;
  } else if (m.type === 'settings') {
    apply(m.weights, m.learningRate);
  } else {
    running = false;
    session++;
    lastTest = -1;
    champion = undefined;
    robot = m.robot;
    trainer = new Trainer();
    if (m.rounds > 0) {
      trainer.agent.loadParams(m.params, m.rounds);
      // Carry on exploring a little, so a loaded robot can still improve.
      const a: DQNAgent = trainer.agent;
      a.epsilon = Math.max(a.config.epsilonMin, 1 - m.rounds / a.config.epsilonRounds);
    }
  }
});
