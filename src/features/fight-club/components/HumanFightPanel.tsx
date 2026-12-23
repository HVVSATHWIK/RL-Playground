import { useEffect, useState } from 'react';
import { useFightStore } from '../stores/fightStore';
import { ROBOTS } from '../lib/robots';
import { Belt } from './RobotCard';
import { globalKeyboardController, type KeyState } from '../lib/keyboardController';
import type { CombatAction } from '../lib/fighter';

const MOVES: { action: CombatAction; label: string; keys: string; tip: string }[] = [
  { action: 'punch', label: 'Punch', keys: 'J or Space', tip: 'Fast, 10 damage, short reach' },
  { action: 'kick', label: 'Kick', keys: 'K', tip: 'Slow, 15 damage, long reach' },
  { action: 'block', label: 'Block', keys: 'S or Shift', tip: 'Hold it. Stops 70% of the damage' },
  { action: 'dodge', label: 'Dodge', keys: 'L or Q', tip: 'Steps back. Nothing can hit you for a moment' },
];

export function HumanFightPanel() {
  const { blueWho, setBlue, runState, pause, newMatch, training, me, guest, keepGuest, dismissGuest } = useFightStore();
  return (
    <div className="space-y-6">
      {guest && (
        <section className="rounded-xl border-2 p-4" style={{ borderColor: guest.color }}>
          <h2 className="text-xl font-black">{guest.name} wants a fight</h2>
          <p className="mb-3 mt-1 text-sm text-soft">Someone trained it for {guest.rounds.toLocaleString('en')} rounds and sent it to you.</p>
          <Belt level={guest.belt} />
          <div className="mt-3 flex gap-2">
            <button className="quiet flex-1" onClick={keepGuest}>Train it further</button>
            <button className="quiet flex-1" onClick={dismissGuest}>Send it away</button>
          </div>
        </section>
      )}
      <section>
        <h2 className="mb-3 text-lg font-extrabold">Choose who to fight</h2>
        <div className="space-y-2">
          {ROBOTS.filter((r) => r.id !== 'guest' || guest).map((r) => {
            const untrained = r.id === 'mine' && !training.rounds;
            return (
              <button key={r.id} className="pick" aria-pressed={blueWho === r.id} disabled={untrained} onClick={() => setBlue(r.id)}>
                <span className="block font-bold">{r.id === 'mine' && !untrained ? me.name : r.id === 'guest' ? guest!.name : r.name}</span>
                <span className="block text-sm text-soft">
                  {untrained ? 'Train it first, on the Train tab' : r.id === 'mine' ? `Trained for ${training.rounds.toLocaleString('en')} rounds` : r.about}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <section className="hidden lg:block">
        <h2 className="mb-2 text-lg font-extrabold">Controls</h2>
        <p className="mb-2 text-sm text-soft">Move with A and D, or the arrow keys.</p>
        <Moves />
      </section>
      <p className="rounded-xl bg-panel p-3 text-sm leading-relaxed">
        <strong>How to win:</strong> robots glow orange before a kick. Block or dodge it, then hit back while they recover.
      </p>
      <div className="flex gap-2">
        <button className="quiet flex-1" disabled={runState !== 'running'} onClick={pause}>Pause</button>
        <button className="quiet flex-1" onClick={newMatch}>New match</button>
      </div>
    </div>
  );
}

function Moves() {
  const [keys, setKeys] = useState<KeyState | null>(null);
  useEffect(() => {
    const t = setInterval(() => setKeys(globalKeyboardController.getKeyState()), 50);
    return () => clearInterval(t);
  }, []);
  return (
    <dl className="space-y-1.5 text-sm">
      {MOVES.map((m) => (
        <div key={m.action} className={`grid grid-cols-[88px_1fr] gap-x-3 rounded-lg px-2 py-1 ${keys?.[m.action] ? 'bg-gold text-[#241600]' : ''}`}>
          <dt className="font-bold">{m.label}<br /><span className="font-semibold opacity-80">{m.keys}</span></dt>
          <dd className={keys?.[m.action] ? '' : 'text-soft'}>{m.tip}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Thumb controls. Moving and blocking last as long as the finger stays down. */
export function TouchPad() {
  const [on, setOn] = useState<Partial<KeyState>>({});
  const pad = (action: CombatAction, label: string, extra = '') => {
    const up = () => {
      globalKeyboardController.release(`touch-${action}`);
      setOn((s) => ({ ...s, [action]: false }));
    };
    return (
      <button
        type="button" className={`pad ${extra}`} data-on={!!on[action]} aria-label={label}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          globalKeyboardController.press(`touch-${action}`, action);
          setOn((s) => ({ ...s, [action]: true }));
        }}
        onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
      >
        {action === 'moveLeft' ? '◀' : action === 'moveRight' ? '▶' : label}
      </button>
    );
  };
  return (
    <div className="grid grid-cols-4 gap-2 p-3 short:grid-cols-6 lg:hidden [@media(pointer:fine)]:hidden">
      {pad('moveLeft', 'Left', 'text-2xl')}
      {pad('moveRight', 'Right', 'text-2xl')}
      {pad('punch', 'Punch', '!border-akane')}
      {pad('kick', 'Kick', '!border-akane')}
      {pad('block', 'Block', 'col-span-2 short:col-span-1')}
      {pad('dodge', 'Dodge', 'col-span-2 short:col-span-1')}
    </div>
  );
}
