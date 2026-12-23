import { useFightStore } from '../stores/fightStore';
import { ModelVault } from './ModelVault';
import type { RewardWeights } from '../lib/arena';

const REWARDS: { key: keyof RewardWeights; label: string; low: string; high: string }[] = [
  { key: 'aggression', label: 'Landing hits', low: 'Cautious', high: 'Reckless' },
  { key: 'survival', label: 'Avoiding damage', low: 'Fearless', high: 'Careful' },
  { key: 'defense', label: 'Blocking and dodging', low: 'Ignore', high: 'Love it' },
  { key: 'winBonus', label: 'Winning the round', low: 'Whatever', high: 'Everything' },
];

export function TrainingStudio() {
  const { training: t, startTraining, pauseTraining, forgetTraining, weights, setWeights, learningRate, setLearningRate } = useFightStore();
  const best = t.tests.length ? Math.max(...t.tests.map((x) => x.wins)) : null;
  const last = t.tests[t.tests.length - 1];
  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-1 text-lg font-extrabold">Teach a robot to fight</h2>
        <p className="mb-3 text-sm leading-relaxed text-soft">
          It starts knowing nothing and learns by fighting. The match on screen shows your robot as it is right now.
        </p>
        {t.running ? (
          <button className="go w-full" onClick={pauseTraining}>Pause training</button>
        ) : (
          <button className="go w-full" onClick={startTraining}>{t.rounds ? 'Keep training' : 'Start training'}</button>
        )}
      </section>

      <section aria-label="Progress">
        <div className="mb-2 flex items-end justify-between">
          <h3 className="font-bold">Wins against the Contender</h3>
          <span className="text-2xl font-black text-gold">{last ? `${Math.round(last.wins * 100)}%` : '–'}</span>
        </div>
        <Curve />
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <Row k="Rounds fought" v={t.rounds.toLocaleString('en')} />
          <Row k="Best test" v={best === null ? '–' : `${Math.round(best * 100)}%`} />
          <Row k="Rounds a second" v={t.running && t.perSecond ? t.perSecond.toFixed(1) : '–'} />
          <Row k="Random moves" v={`${Math.round(t.exploring * 100)}%`} />
          <Row k="Moments remembered" v={t.memories.toLocaleString('en')} />
          <Row k="Surprise (loss)" v={t.loss ? t.loss.toFixed(4) : '–'} />
        </dl>
      </section>

      <section>
        <h3 className="font-bold">What it gets rewarded for</h3>
        <p className="mb-3 text-sm text-soft">Change these to give it a different style.</p>
        <div className="space-y-3">
          {REWARDS.map((r) => (
            <label key={r.key} className="block text-sm">
              <span className="font-semibold">{r.label}</span>
              <input type="range" min="0" max="3" step="0.1" value={weights[r.key]} onChange={(e) => setWeights({ [r.key]: Number(e.target.value) })} />
              <span className="flex justify-between text-xs text-soft"><span>{r.low}</span><span>{r.high}</span></span>
            </label>
          ))}
          <label className="block text-sm">
            <span className="font-semibold">Learning speed</span>
            <input type="range" min="0.0001" max="0.003" step="0.0001" value={learningRate} onChange={(e) => setLearningRate(Number(e.target.value))} />
            <span className="flex justify-between text-xs text-soft"><span>Slow and steady</span><span>Fast and shaky</span></span>
          </label>
        </div>
      </section>

      <ModelVault />
      <button
        className="quiet w-full" disabled={!t.rounds}
        onClick={() => { if (window.confirm(`Forget everything your robot learned in ${t.rounds} rounds?`)) forgetTraining(); }}
      >
        Start over with a new robot
      </button>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2 border-b border-line py-1">
      <dt className="text-soft">{k}</dt>
      <dd className="font-bold tabular-nums">{v}</dd>
    </div>
  );
}

function Curve() {
  const tests = useFightStore((s) => s.training.tests);
  const W = 300, H = 120, end = Math.max(100, tests[tests.length - 1]?.round ?? 0);
  const x = (r: number) => 30 + (r / end) * (W - 36), y = (w: number) => 8 + (1 - w) * (H - 28);
  // Each test is only 40 rounds, so the line follows the average of the last few.
  const line = tests.map((t, i) => {
    const near = tests.slice(Math.max(0, i - 2), i + 1);
    return `${x(t.round).toFixed(1)},${y(near.reduce((a, b) => a + b.wins, 0) / near.length).toFixed(1)}`;
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-panel" role="img" aria-label="Chart of wins against the Contender as training goes on">
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line x1="30" x2={W - 6} y1={y(v)} y2={y(v)} stroke="#43356b" strokeDasharray={v === 0.5 ? '3 4' : undefined} />
          <text x="25" y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="#bfb2de">{v * 100}%</text>
        </g>
      ))}
      <text x="30" y={H - 5} fontSize="10" fill="#bfb2de">0</text>
      <text x={W - 6} y={H - 5} textAnchor="end" fontSize="10" fill="#bfb2de">{end.toLocaleString('en')} rounds</text>
      {tests.map((t) => <circle key={t.round} cx={x(t.round)} cy={y(t.wins)} r="1.8" fill="#ffc93c" opacity=".45" />)}
      {line.length > 1 && <polyline points={line.join(' ')} fill="none" stroke="#ffc93c" strokeWidth="2.5" strokeLinejoin="round" />}
      {!tests.length && <text x={W / 2 + 12} y={H / 2 - 12} textAnchor="middle" fontSize="12" fill="#f6f0ff">Start training to draw this line</text>}
    </svg>
  );
}
