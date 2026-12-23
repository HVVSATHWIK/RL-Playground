/**
 * Trains the robots that ship with the game.
 *   npx tsx scripts/train.ts <rounds> <output folder>
 * Prints a test against every opponent as it goes, and saves a brain at each test.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Trainer, duel, trainTabular, type Policy } from '../src/features/fight-club/lib/trainer';
import { DQNAgent } from '../src/features/fight-club/lib/dqnAgent';
import { TabularAgent } from '../src/features/fight-club/lib/fightAgent';
import { DRILLS, expertAction, randomAction } from '../src/features/fight-club/lib/expertPolicy';

const rounds = Number(process.argv[2] ?? 6000);
const out = process.argv[3] ?? 'brains';
mkdirSync(out, { recursive: true });

const tab = new TabularAgent();
trainTabular(tab, 12000);
writeFileSync(`${out}/table.json`, JSON.stringify(Array.from(tab.table, (v) => +v.toFixed(3))));
const table: Policy = (s, o) => tab.chooseAction(s, o).action;

const foes: Record<string, Policy> = { random: randomAction, ...DRILLS, table, expert: expertAction };
const score = (p: Policy, n: number) =>
  Object.entries(foes).map(([k, f]) => { const d = duel(p, f, n); return `${k} ${Math.round((d.wins / n) * 100)}%`; }).join('  ');
console.log('expert   ', score(expertAction, 200));
console.log('table    ', score(table, 200));

const t = new Trainer(new DQNAgent({ epsilonRounds: Math.min(1500, rounds / 3) }));
t.sparring = [table];
const start = Date.now();
for (let r = 1; r <= rounds; r++) {
  t.playRound();
  if (r > rounds * 0.6) t.agent.config.learningRate = 0.0007 * Math.max(0.1, 1 - (r / rounds - 0.6) / 0.4);
  if ([25, 50, 100, 200, 300, 450, 600, 800].includes(r) || r % 500 === 0) {
    const me: Policy = (s, o) => t.agent.chooseAction(s, o, true).action;
    console.log(String(r).padEnd(6), `${Math.round((Date.now() - start) / 1000)}s`.padEnd(6), `eps ${t.agent.epsilon.toFixed(2)}  loss ${t.agent.lastLoss.toFixed(4)} `, score(me, 60));
    writeFileSync(`${out}/r${r}.json`, t.agent.exportToJSON(`Round ${r}`));
  }
}
