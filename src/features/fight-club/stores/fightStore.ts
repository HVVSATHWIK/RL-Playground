import { create } from 'zustand';
import { type Action, type FighterState, createFighter } from '../lib/fighter';
import { type RewardWeights, DEFAULT_REWARD_WEIGHTS, resetRound, stepArena } from '../lib/arena';
import { DEFAULT_DQN_CONFIG, DQNAgent } from '../lib/dqnAgent';
import { type RobotId, brainOf, robotName, think } from '../lib/robots';
import { BELTS, beltFor } from '../lib/belts';
import { type SharedRobot, robotFromLink, robotToLink } from '../lib/share';
import { globalKeyboardController } from '../lib/keyboardController';
import { setMuted, sound } from '../lib/sound';
import type { Command, Progress } from '../lib/trainer.worker';
import { persistenceService, type StoredRobot } from '../../../lib/storage/persistence';

export type RoboMode = 'fight' | 'train' | 'test' | 'watch';
export type Who = 'human' | RobotId;
export const nameOf = (w: Who): string => {
  const s = useFightStore.getState();
  if (w === 'human') return 'You';
  if (w === 'mine') return s.me.name;
  if (w === 'guest') return s.guest?.name ?? 'Challenger';
  return robotName(w);
};
export const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#a855f7', '#ec4899'];
/** The robot being trained, without its network, which lives in brainOf('mine'). */
export interface Me { id: string; name: string; color: string; belt: number }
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

  me: Me;
  stable: StoredRobot[];
  guest: SharedRobot | null;
  /** Shown for a moment when a belt is earned. */
  newBelt: string | null;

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
  rename: (name: string) => void;
  recolor: (color: string) => void;
  newRobot: () => void;
  switchRobot: (id: string) => void;
  deleteRobot: () => void;
  shareLink: () => string;
  keepGuest: () => void;
  dismissGuest: () => void;
  setWeights: (w: Partial<RewardWeights>) => void;
  setLearningRate: (v: number) => void;
  exportRobot: () => string;
  importRobot: (json: string) => { success: boolean; error?: string };
  restore: () => Promise<void>;
}

let hits = 0;
let worker: Worker | null = null;
let lastSave = 0;
const NAMES = ['Bolt', 'Raiden', 'Copper', 'Nimbus', 'Vajra', 'Tetra', 'Echo', 'Comet', 'Onyx', 'Pixel'];
const newMe = (taken: string[] = []): Me => ({
  id: Math.random().toString(36).slice(2, 10),
  name: NAMES.find((n) => !taken.includes(n)) ?? 'New robot',
  color: COLORS[taken.length % COLORS.length],
  belt: 0,
});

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
    if (!training.running || p.robot !== get().me.id) return; // a late message after pausing or switching
    brainOf('mine')!.loadParams(p.params, p.rounds);
    set({
      training: {
        ...training, rounds: p.rounds, exploring: p.exploring, loss: p.loss, memories: p.memories,
        perSecond: training.perSecond ? training.perSecond * 0.8 + p.perSecond * 0.2 : p.perSecond,
        tests: p.test ? [...training.tests, p.test].slice(-400) : training.tests,
      },
    });
    if (p.test) {
      const me = get().me;
      const belt = beltFor(get().training.tests.map((x) => x.wins), p.champion);
      if (belt > me.belt) {
        set({ me: { ...me, belt }, newBelt: BELTS[belt].name });
        sound.win();
        save();
        setTimeout(() => set({ newBelt: null }), 4500);
      }
    }
    if (Date.now() - lastSave > 8000) save();
  };

  const save = () => {
    lastSave = Date.now();
    const { training, weights, me, stable } = get();
    if (!training.rounds) return; // nothing learned yet, so nothing worth keeping
    const robot: StoredRobot = { ...me, brain: brainOf('mine')!.exportToJSON(me.name), tests: training.tests, rewardWeights: { ...weights }, savedAt: Date.now() };
    set({ stable: [robot, ...stable.filter((r) => r.id !== me.id)] });
    void persistenceService.saveRobot(robot);
  };

  /** Puts a robot in the ring, and in the trainer. */
  const bring = (me: Me, params: ArrayLike<number>, rounds: number, tests: Training['tests'] = [], weights: Partial<RewardWeights> = {}) => {
    brainOf('mine')!.loadParams(params, rounds);
    set({ me, training: { ...NO_TRAINING, rounds, tests }, weights: { ...DEFAULT_REWARD_WEIGHTS, ...weights }, newBelt: null, ...fresh() });
    if (get().mode === 'train') set({ runState: 'idle' });
    tell({ type: 'load', robot: me.id, params: Array.from(params), rounds });
  };
  const blank = () => new DQNAgent({ bufferCapacity: 1 }).qNetwork.params;
  const stop = () => { if (get().training.running) get().pauseTraining(); };
  const start = newMe();

  return {
    mode: 'fight',
    redWho: 'human',
    blueWho: 'rookie',
    ...fresh(),
    runState: 'idle',
    speed: 1,
    me: start,
    stable: [],
    guest: null,
    newBelt: null,
    training: NO_TRAINING,
    weights: { ...DEFAULT_REWARD_WEIGHTS },
    learningRate: DEFAULT_DQN_CONFIG.learningRate,
    view3D: true,
    muted: false,

    setMode: (mode) => {
      if (mode === get().mode) return;
      if (get().mode === 'train') stop();
      const cast: Record<RoboMode, Partial<FightState>> = {
        fight: { redWho: 'human', blueWho: 'rookie', runState: 'idle' },
        train: { redWho: 'mine', blueWho: 'contender', runState: 'idle' },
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
      const { weights, learningRate, training, me } = get();
      if (!training.rounds) tell({ type: 'load', robot: me.id, params: [], rounds: 0 });
      set({ training: { ...training, running: true }, runState: 'running' });
      tell({ type: 'start', weights, learningRate });
    },
    pauseTraining: () => {
      set({ training: { ...get().training, running: false }, runState: 'paused' });
      tell({ type: 'pause' });
      save();
    },
    rename: (name) => {
      set({ me: { ...get().me, name: name.slice(0, 20) } });
      save();
    },
    recolor: (color) => {
      set({ me: { ...get().me, color } });
      save();
    },
    newRobot: () => {
      stop();
      bring(newMe(get().stable.map((r) => r.name)), blank(), 0);
    },
    switchRobot: (id) => {
      const r = get().stable.find((x) => x.id === id);
      if (!r || id === get().me.id) return;
      stop();
      const mine = new DQNAgent({ bufferCapacity: 1 });
      if (!mine.importFromJSON(r.brain).success) return;
      bring({ id: r.id, name: r.name, color: r.color, belt: r.belt }, mine.qNetwork.params, mine.episodesTrained, r.tests, r.rewardWeights);
    },
    deleteRobot: () => {
      stop();
      const { me } = get();
      const stable = get().stable.filter((r) => r.id !== me.id);
      void persistenceService.deleteRobot(me.id);
      set({ stable });
      if (stable.length) get().switchRobot(stable[0].id);
      else bring(newMe(), blank(), 0);
    },
    shareLink: () => {
      const { me, training } = get();
      return robotToLink({ ...me, rounds: training.rounds, params: brainOf('mine')!.qNetwork.params }, window.location.href);
    },
    keepGuest: () => {
      const g = get().guest;
      if (!g) return;
      stop();
      bring({ id: newMe().id, name: g.name, color: g.color, belt: g.belt }, g.params, g.rounds);
      save();
      set({ guest: null });
      get().setMode('train');
    },
    dismissGuest: () => {
      set({ guest: null });
      if (get().blueWho === 'guest') get().setBlue('rookie');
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

    exportRobot: () => brainOf('mine')!.exportToJSON(get().me.name),
    importRobot: (json) => {
      const test = new DQNAgent({ bufferCapacity: 1 });
      const result = test.importFromJSON(json);
      if (result.success) {
        stop();
        const name = String((JSON.parse(json) as { name?: string }).name ?? 'Robot').slice(0, 20);
        bring({ ...newMe(), name }, test.qNetwork.params, test.episodesTrained);
        save();
      }
      return result;
    },
    restore: async () => {
      const { robots, active } = await persistenceService.loadRobots();
      // Robots saved before the rules changed cannot fight any more, so they are left out.
      const good = robots.filter((r) => {
        const a = new DQNAgent({ bufferCapacity: 1 });
        return a.importFromJSON(r.brain).success && a.episodesTrained > 0;
      });
      set({ stable: good });
      const pick = good.find((r) => r.id === active) ?? good[0];
      if (pick && !get().training.rounds) get().switchRobot(pick.id);
      const guest = robotFromLink(window.location.hash);
      if (guest) {
        history.replaceState(null, '', window.location.pathname);
        brainOf('guest')!.loadParams(guest.params, guest.rounds);
        set({ guest, blueWho: 'guest' });
      }
    },
  };
});
