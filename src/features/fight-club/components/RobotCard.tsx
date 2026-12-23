import { useState } from 'react';
import { COLORS, useFightStore } from '../stores/fightStore';
import { BELTS } from '../lib/belts';

export function Belt({ level }: { level: number }) {
  const b = BELTS[level];
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
      <span className="inline-block h-2.5 w-6 rounded-sm border border-white/50" style={{ background: b.color }} />
      {b.name}
    </span>
  );
}

export function RobotCard() {
  const { me, stable, training, rename, recolor, newRobot, switchRobot, deleteRobot } = useFightStore();
  const next = BELTS[me.belt].next;
  const others = stable.filter((r) => r.id !== me.id);
  return (
    <section className="space-y-3" aria-label="Your robot">
      <label className="block">
        <span className="sr-only">Robot name</span>
        <input
          value={me.name} maxLength={20} autoComplete="off" spellCheck={false}
          onChange={(e) => rename(e.target.value)} onBlur={(e) => { if (!e.target.value.trim()) rename('Robot'); }}
          className="w-full border-b-2 border-line bg-transparent pb-1 text-2xl font-black focus:border-gold focus:outline-none"
        />
      </label>
      <div className="flex items-center justify-between gap-3">
        <Belt level={me.belt} />
        <div className="flex gap-1.5" role="group" aria-label="Robot colour">
          {COLORS.map((c) => (
            <button key={c} aria-label={`Colour ${c}`} aria-pressed={me.color === c} onClick={() => recolor(c)}
              className="size-6 rounded-full border-2" style={{ background: c, borderColor: me.color === c ? '#fff' : 'transparent' }} />
          ))}
        </div>
      </div>
      {next && <p className="text-sm text-soft">Next belt: {next.charAt(0).toLowerCase() + next.slice(1)}, twice in a row.</p>}
      <div className="flex gap-2">
        {others.length > 0 && (
          <select aria-label="Switch robot" value="" onChange={(e) => switchRobot(e.target.value)}>
            <option value="" disabled>Switch robot</option>
            {others.map((r) => <option key={r.id} value={r.id}>{r.name}, {BELTS[r.belt].name.toLowerCase()}</option>)}
          </select>
        )}
        <button className="quiet shrink-0 grow" disabled={!training.rounds} onClick={newRobot}>New robot</button>
        <button
          className="quiet shrink-0" disabled={!training.rounds}
          onClick={() => { if (window.confirm(`Delete ${me.name}? Its ${training.rounds} rounds of training cannot be brought back.`)) deleteRobot(); }}
        >
          Delete
        </button>
      </div>
    </section>
  );
}

export function ShareRobot() {
  const { shareLink, me, training } = useFightStore();
  const [note, setNote] = useState('');
  const share = async () => {
    const url = shareLink();
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Robo-Dojo', text: `Can you beat ${me.name}?`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNote('Link copied. Send it to a friend.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNote('Your browser did not allow copying. Use Save file instead.');
    }
  };
  return (
    <section className="rounded-xl bg-panel p-4">
      <h3 className="font-bold">Challenge a friend</h3>
      <p className="mb-3 mt-1 text-sm text-soft">
        The link carries {me.name} inside it. Whoever opens it can fight your robot, or keep training it. Open it on your phone to take your robot with you.
      </p>
      <button className="go w-full" disabled={!training.rounds} onClick={share}>Copy challenge link</button>
      <p role="status" className="mt-2 text-sm font-semibold text-gold">{training.rounds ? note : 'Train it a little first.'}</p>
    </section>
  );
}
