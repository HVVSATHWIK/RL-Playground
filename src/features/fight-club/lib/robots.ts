import type { Action, FighterState } from './fighter';
import { ACTIONS, canAct } from './fighter';
import { DQNAgent } from './dqnAgent';
import { TabularAgent } from './fightAgent';
import { expertAction } from './expertPolicy';
import rookie from '../brains/rookie.json';
import contender from '../brains/contender.json';
import champion from '../brains/champion.json';
import table from '../brains/table.json';

export type RobotId = 'rookie' | 'contender' | 'champion' | 'mine' | 'guest' | 'table' | 'rules';

export interface RobotInfo { id: RobotId; name: string; about: string }

export const ROBOTS: RobotInfo[] = [
  { id: 'rookie', name: 'Rookie', about: `Learned for ${rookie.rounds} rounds, and hesitates` },
  { id: 'contender', name: 'Contender', about: `Learned for ${contender.rounds} rounds, with a few slips` },
  { id: 'champion', name: 'Champion', about: `Learned for ${champion.rounds.toLocaleString('en')} rounds` },
  { id: 'mine', name: 'Your robot', about: 'The one you train' },
  { id: 'guest', name: 'Challenger', about: 'Came from a link' },
  { id: 'table', name: 'Table robot', about: 'Learns with a table of numbers, no network' },
  { id: 'rules', name: 'Rule robot', about: 'Follows rules a person wrote, learns nothing' },
];
export const robotName = (id: RobotId) => ROBOTS.find((r) => r.id === id)!.name;

/** `slips` picks a random move, `pauses` does nothing. That is how the easier levels stay beatable. */
const LEVELS = {
  rookie: { brain: rookie, slips: 0.3, pauses: 0.55 },
  contender: { brain: contender, slips: 0.12, pauses: 0.2 },
  champion: { brain: champion, slips: 0, pauses: 0 },
};

const loaded = new Map<RobotId, DQNAgent>();
export function brainOf(id: RobotId): DQNAgent | null {
  if (id === 'table' || id === 'rules') return null;
  let agent = loaded.get(id);
  if (!agent) {
    agent = new DQNAgent({ bufferCapacity: 1 });
    if (id !== 'mine' && id !== 'guest') {
      agent.loadParams(LEVELS[id].brain.params, LEVELS[id].brain.rounds);
      agent.epsilon = LEVELS[id].slips;
    }
    loaded.set(id, agent);
  }
  return agent;
}

const tableAgent = new TabularAgent(table);

export interface Thought { action: Action; q: number[] | null }

/** `handicap` off gives each robot at its best, for fair tests. */
export function think(id: RobotId, self: FighterState, opp: FighterState, handicap = true): Thought {
  if (id === 'rules') return { action: expertAction(self, opp), q: null };
  if (id === 'table') {
    const t = tableAgent.chooseAction(self, opp);
    return { action: t.action, q: t.qValues };
  }
  const t = brainOf(id)!.chooseAction(self, opp, !handicap || id === 'mine' || id === 'guest');
  const pauses = id === 'mine' || id === 'guest' || !handicap ? 0 : LEVELS[id].pauses;
  return { action: pauses && canAct(self) && Math.random() < pauses ? 'idle' : t.action, q: t.qValues };
}

export const ACTION_NAMES: Record<Action, string> = {
  moveLeft: 'Left', moveRight: 'Right', punch: 'Punch', kick: 'Kick', block: 'Block', dodge: 'Dodge', idle: 'Wait',
};
export { ACTIONS };
