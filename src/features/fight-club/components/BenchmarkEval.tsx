import { useEffect, useRef, useState } from 'react';
import { nameOf, useFightStore } from '../stores/fightStore';
import { ROBOTS, type RobotId, think } from '../lib/robots';
import { type DuelResult, duel } from '../lib/trainer';

const ROUNDS = 100;
type Row = { id: RobotId; done: number; r: DuelResult };

/** Every robot at its best: no slips, no pauses, sides swapped each round. */
export function BenchmarkEval() {
  const trained = useFightStore((s) => s.training.rounds > 0);
  const guest = useFightStore((s) => !!s.guest);
  const [who, setWho] = useState<RobotId>('champion');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  useEffect(() => () => { run.current++; }, []);
  const field = ROBOTS.filter((r) => (r.id !== 'mine' || trained) && (r.id !== 'guest' || guest));

  const start = async () => {
    const mine = ++run.current;
    setBusy(true);
    setRows([]);
    for (const foe of field.filter((f) => f.id !== who)) {
      let total: DuelResult | null = null;
      for (let done = 0; done < ROUNDS; done += 10) {
        const d = duel((s, o) => think(who, s, o, false).action, (s, o) => think(foe.id, s, o, false).action, 10);
        const t: DuelResult = total ?? { ...d, rounds: 0, wins: 0, losses: 0, draws: 0, health: 0, foeHealth: 0, seconds: 0, knockouts: 0 };
        const n = t.rounds;
        const mean = (a: number, b: number) => (a * n + b * 10) / (n + 10);
        total = {
          rounds: n + 10, wins: t.wins + d.wins, losses: t.losses + d.losses, draws: t.draws + d.draws, knockouts: t.knockouts + d.knockouts,
          health: mean(t.health, d.health), foeHealth: mean(t.foeHealth, d.foeHealth), seconds: mean(t.seconds, d.seconds),
        };
        const row = { id: foe.id, done: done + 10, r: total };
        await new Promise((r) => setTimeout(r, 0));
        if (mine !== run.current) return;
        setRows((old) => [...old.filter((x) => x.id !== foe.id), row]);
      }
    }
    setBusy(false);
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-8">
      <div>
        <h2 className="text-2xl font-black">Which robot is really the best?</h2>
        <p className="mt-1 text-soft">One robot fights {ROUNDS} rounds against each of the others. Everyone plays at full strength, and they swap sides every round to keep it fair.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-52 flex-1 text-sm font-semibold">
          Robot to test
          <select className="mt-1" value={who} disabled={busy} onChange={(e) => { setWho(e.target.value as RobotId); setRows([]); }}>
            {field.map((r) => <option key={r.id} value={r.id}>{nameOf(r.id)}</option>)}
          </select>
        </label>
        <button className="go" disabled={busy} onClick={start}>{busy ? 'Fighting…' : 'Run the test'}</button>
      </div>
      <ul className="space-y-4" aria-live="polite">
        {rows.map(({ id, done, r }) => (
          <li key={id}>
            <div className="mb-1 flex justify-between gap-3">
              <span className="font-bold">against {nameOf(id)}</span>
              <span className="tabular-nums">{r.wins} won, {r.losses} lost{r.draws ? `, ${r.draws} drawn` : ''}</span>
            </div>
            <div className="flex h-5 overflow-hidden rounded bg-panel">
              <div style={{ width: `${(r.wins / ROUNDS) * 100}%` }} className="bg-gold" />
              <div style={{ width: `${(r.draws / ROUNDS) * 100}%` }} className="bg-soft" />
              <div style={{ width: `${(r.losses / ROUNDS) * 100}%` }} className="bg-ai" />
            </div>
            {done === ROUNDS && (
              <p className="mt-1 text-sm text-soft">
                About {r.seconds.toFixed(0)} seconds a round. {nameOf(who)} finished with {Math.round(r.health)} health on average, {nameOf(id)} with {Math.round(r.foeHealth)}.
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
