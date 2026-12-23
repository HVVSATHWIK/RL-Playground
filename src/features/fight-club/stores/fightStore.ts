import { create } from 'zustand';
import { type Action, type FighterState, createFighter } from '../lib/fighter';
import { type RewardWeights, DEFAULT_REWARD_WEIGHTS, resetRound, stepArena } from '../lib/arena';
import { DEFAULT_DQN_CONFIG, DQNAgent } from '../lib/dqnAgent';
import { type RobotId, brainOf, robotName, think } from '../lib/robots';
import { globalKeyboardController } from '../lib/keyboardController';
import { setMuted, sound } from '../lib/sound';
import type { Command, Progress } from '../lib/trainer.worker';
import { persistenceService } from '../../../lib/storage/persistence';

export type RoboMode = 'fight' | 'train' | 'test' | 'watch';
export type Who = 'human' | RobotId;
export const nameOf = (w: Who) => (w === 'human' ? 'You' : robotName(w));
export const ROUNDS_TO_WIN = 3;

export interface HitEvent {
  id: number;
  attacker: 'red' | 'blue';
  isCrit: boolean;
  isBlocked: boolean;
  attackType: 'punch' | 'kick';
}
export interface Training {
  running: boolean;
  rounds: number;
  exploring: number;
  loss: number;
  memories: number;
  perSecond: number;
  tests: { round: number; wins: number }[];
}
const NO_TRAINING: Training = { running: false, rounds: 0, exploring: 1, loss: 0, memories: 0, perSecond: 0, tests: [] };

interface FightState {
  mode: RoboMode;
  redWho: Who;
  blueWho: RobotId;
  red: FighterState;
  blue: FighterState;
  round: number;
  redWins: number;
  blueWins: number;
  runState: 'idle' | 'running' | 'paused';
  speed: number;
  /** Set for a moment after each round. */
  lastWinner: 'red' | 'blue' | 'draw' | null;
  byTime: boolean;
  announceTimer: number;
  matchOver: boolean;
  lastHitEvent: HitEvent | null;
  redQ: number[] | null;
  blueQ: number[] | null;
  redAction: Action;
  blueAction: Action;

  training: Training;
  weights: RewardWeights;
  learningRate: number;

  view3D: boolean;
  muted: boolean;

  setMode: (m: RoboMode) => void;
  setRed: (w: Who) => void;
  setBlue: (w: RobotId) => void;
  setSpeed: (s: number) => void;
  setView3D: (v: boolean) => void;
  setMuted: (v: boolean) => void;
  play: () => void;
  pause: () => void;
  newMatch: () => void;
  step: () => void;

  startTraining: () => void;
  pauseTraining: () => void;
  forgetTraining: () => void;
  setWeights: (w: Partial<RewardWeights>) => void;
  setLearningRate: (v: number) => void;
  exportRobot: () => string;
  importRobot: (json: string) => { success: boolean; error?: string };
  restore: () => Promise<void>;
}

let hits = 0;
let worker: Worker | null = null;
let lastSave = 0;

const fresh = () => {
  const red = createFighter(250, 1), blue = createFighter(550, -1);
  return {
    red, blue, round: 1, redWins: 0, blueWins: 0, lastWinner: null, byTime: false, announceTimer: 0, matchOver: false,
    lastHitEvent: null, redQ: null, blueQ: null, redAction: 'idle' as Action, blueAction: 'idle' as Action,
  };
};

export const useFightStore = create<FightState>((set, get) => {
  const tell = (c: Command) => {
    if (!worker) {
      worker = new Worker(new URL('../lib/trainer.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<Progress>) => learnt(e.data);
    }
    worker.postMessage(c);
  };

  const learnt = (p: Progress) => {
    const { training } = get();
    if (!training.running) return; // a late message after pausing
    brainOf('mine')!.loadParams(p.params, p.rounds);
    set({
      training: {
        ...training, rounds: p.rounds, exploring: p.exploring, loss: p.loss, memories: p.memories,
        perSecond: training.perSecond ? training.perSecond * 0.8 + p.perSecond * 0.2 : p.perSecond,
        tests: p.test ? [...training.tests, p.test].slice(-400) : training.tests,
      },
    });
    if (Date.now() - lastSave > 8000) save();
  };

  const save = () => {
    lastSave = Date.now();
    const { training, weights } = get();
    void persistenceService.saveDQN({ serializedJson: get().exportRobot(), tests: training.tests, rewardWeights: weights, timestamp: Date.now() });
  };

  return {
    mode: 'fight',
    redWho: 'human',
    blueWho: 'rookie',
    ...fresh(),
    runState: 'idle',
    speed: 1,
    training: NO_TRAINING,
    weights: { ...DEFAULT_REWARD_WEIGHTS },
    learningRate: DEFAULT_DQN_CONFIG.learningRate,
    view3D: true,
    muted: false,

    setMode: (mode) => {
      if (mode === get().mode) return;
      const cast: Record<RoboMode, Partial<FightState>> = {
        fight: { redWho: 'human', blueWho: 'rookie', runState: 'idle' },
        train: { redWho: 'mine', blueWho: 'contender', runState: 'running' },
        test: { runState: 'paused' },
        watch: { redWho: 'champion', blueWho: 'table', runState: 'running' },
      };
      set({ mode, speed: 1, ...fresh(), ...cast[mode] });
    },
    setRed: (redWho) => set({ ...fresh(), redWho }),
    setBlue: (blueWho) => set((s) => ({ ...fresh(), blueWho, runState: s.mode === 'fight' ? 'idle' : s.runState })),
    setSpeed: (speed) => set({ speed }),
    setView3D: (view3D) => set({ view3D }),
    setMuted: (muted) => {
      setMuted(muted);
      set({ muted });
    },

    play: () => {
      if (get().matchOver) set(fresh());
      if (get().runState === 'idle' || get().matchOver) sound.bell();
      set({ runState: 'running' });
    },
    pause: () => set({ runState: 'paused' }),
    newMatch: () => set({ ...fresh(), runState: get().mode === 'fight' ? 'idle' : 'running' }),

    step: () => {
      const s = get();
      const { red, blue } = s;
      if (s.announceTimer > 0) {
        if (s.announceTimer > 1) return set({ announceTimer: s.announceTimer - 1 });
        if (s.matchOver) return s.mode === 'fight' ? set({ runState: 'paused', announceTimer: 1 }) : set(fresh());
        resetRound(red, blue);
        if (s.mode === 'fight') sound.bell();
        return set({ announceTimer: 0, lastWinner: null, round: s.round + 1, red: { ...red }, blue: { ...blue } });
      }

      const r = s.redWho === 'human' ? { action: globalKeyboardController.getAction(red), q: null } : think(s.redWho, red, blue);
      const b = think(s.blueWho, blue, red);
      const res = stepArena(red, blue, r.action, b.action);

      const loud = s.speed <= 2 && (s.mode === 'fight' || s.mode === 'watch');
      let hit = s.lastHitEvent;
      for (const side of ['red', 'blue'] as const) {
        const landed = side === 'red' ? res.redLanded : res.blueLanded;
        const dodged = side === 'red' ? res.blueEvaded : res.redEvaded;
        if (dodged && loud) sound.dodge();
        if (!landed) continue;
        const attackType = (side === 'red' ? res.redStrike : res.blueStrike)!;
        const isBlocked = side === 'red' ? res.redBlocked : res.blueBlocked;
        hit = { id: ++hits, attacker: side, attackType, isBlocked, isCrit: attackType === 'kick' && !isBlocked };
        if (loud) sound[isBlocked ? 'block' : attackType]();
      }

      const next: Partial<FightState> = {
        red: { ...red }, blue: { ...blue }, lastHitEvent: hit, redQ: r.q, blueQ: b.q, redAction: red.lastAction, blueAction: blue.lastAction,
      };
      if (res.roundOver) {
        next.redWins = s.redWins + (res.winner === 'red' ? 1 : 0);
        next.blueWins = s.blueWins + (res.winner === 'blue' ? 1 : 0);
        next.lastWinner = res.winner;
        next.byTime = res.timeUp;
        next.matchOver = Math.max(next.redWins, next.blueWins) >= ROUNDS_TO_WIN;
        next.announceTimer = s.mode === 'fight' ? 34 : 24;
        if (s.mode === 'fight') sound[res.winner === 'red' ? 'win' : 'lose']();
      }
      set(next);
    },

    startTraining: () => {
      const { weights, learningRate, training } = get();
      set({ training: { ...training, running: true } });
      tell({ type: 'start', weights, learningRate });
    },
    pauseTraining: () => {
      set({ training: { ...get().training, running: false } });
      tell({ type: 'pause' });
      save();
    },
    forgetTraining: () => {
      tell({ type: 'reset' });
      brainOf('mine')!.loadParams(new DQNAgent({ bufferCapacity: 1 }).qNetwork.params, 0);
      set({ training: NO_TRAINING, ...fresh() });
      save();
    },
    setWeights: (w) => {
      const weights = { ...get().weights, ...w };
      set({ weights });
      if (worker) tell({ type: 'settings', weights, learningRate: get().learningRate });
    },
    setLearningRate: (learningRate) => {
      set({ learningRate });
      if (worker) tell({ type: 'settings', weights: get().weights, learningRate });
    },

    exportRobot: () => brainOf('mine')!.exportToJSON('My robot'),
    importRobot: (json) => {
      const mine = brainOf('mine')!;
      const result = mine.importFromJSON(json);
      if (result.success) {
        const rounds = mine.episodesTrained;
        tell({ type: 'load', params: Array.from(mine.qNetwork.params), rounds });
        set({ training: { ...NO_TRAINING, rounds }, ...fresh() });
        save();
      }
      return result;
    },
    restore: async () => {
      const saved = await persistenceService.loadDQN();
      const mine = brainOf('mine')!;
      // Robots saved before the rules changed cannot be used, so they are quietly left behind.
      if (!saved?.serializedJson || !mine.importFromJSON(saved.serializedJson).success || !mine.episodesTrained) return;
      const rounds = mine.episodesTrained;
      tell({ type: 'load', params: Array.from(mine.qNetwork.params), rounds });
      set({ training: { ...NO_TRAINING, rounds, tests: saved.tests ?? [] }, weights: { ...DEFAULT_REWARD_WEIGHTS, ...saved.rewardWeights } });
    },
  };
});
