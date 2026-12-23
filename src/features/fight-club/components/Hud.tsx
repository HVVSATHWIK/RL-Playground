import { useFightStore, nameOf, ROUNDS_TO_WIN } from '../stores/fightStore';
import { MAX_HP, MAX_STAMINA, TICK_MS, type FighterState } from '../lib/fighter';

function Side({ f, name, wins, color, right }: { f: FighterState; name: string; wins: number; color: string; right?: boolean }) {
  const note = f.damageNumbers[f.damageNumbers.length - 1];
  return (
    <div className={`min-w-0 flex-1 ${right ? 'text-right' : ''}`}>
      <div className={`mb-1 flex items-baseline gap-2 ${right ? 'flex-row-reverse' : ''}`}>
        <span className="truncate text-sm font-extrabold sm:text-lg">{name}</span>
        <span className="flex gap-1" aria-label={`${wins} rounds won`}>
          {Array.from({ length: ROUNDS_TO_WIN }, (_, i) => (
            <span key={i} className="inline-block size-2.5 rounded-full border border-white/70" style={{ background: i < wins ? '#ffc93c' : 'transparent' }} />
          ))}
        </span>
      </div>
      <div className={`flex h-4 overflow-hidden rounded bg-black/55 sm:h-5 ${right ? '' : 'justify-end'}`}>
        <div className="h-full transition-[width] duration-150" style={{ width: `${(f.hp / MAX_HP) * 100}%`, background: color }} />
      </div>
      <div className={`mt-1 flex h-1.5 overflow-hidden rounded bg-black/55 ${right ? '' : 'justify-end'}`}>
        <div className="h-full bg-[#ffc93c]" style={{ width: `${(f.stamina / MAX_STAMINA) * 100}%` }} />
      </div>
      <div className="h-6 pt-1 text-sm font-extrabold drop-shadow-[0_1px_2px_#000]" style={{ color: note?.isEvade ? '#9fe3ff' : note?.isBlocked ? '#b9f3c5' : '#fff' }}>
        {note && note.age < 22 ? note.label : ''}
      </div>
    </div>
  );
}

export function Hud() {
  const { red, blue, redWho, blueWho, redWins, blueWins, lastWinner, byTime, announceTimer, matchOver, mode, runState, play, training, startTraining, newBelt } = useFightStore();
  const shown = lastWinner && (announceTimer > 0 || matchOver);
  const winner = lastWinner === 'red' ? nameOf(redWho) : nameOf(blueWho);
  const verb = winner === 'You' ? 'win' : 'wins';
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col p-3 text-white sm:p-5" style={{ background: 'linear-gradient(rgb(27 20 48 / .88), rgb(27 20 48 / .55) 92px, transparent 150px)' }}>
      <div className="flex items-start gap-3 sm:gap-6">
        <Side f={red} name={nameOf(redWho)} wins={redWins} color="#ff5a4f" />
        <div className="pt-5 text-2xl font-black tabular-nums sm:text-4xl" aria-label="Seconds left">
          {Math.max(0, Math.ceil((red.clock * TICK_MS) / 1000))}
        </div>
        <Side f={blue} name={nameOf(blueWho)} wins={blueWins} color="#4f8dff" right />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        {newBelt ? (
          <div className="pop rounded-2xl bg-[#1b1430]/90 px-8 py-5">
            <p className="text-3xl font-black text-gold sm:text-5xl">{newBelt}!</p>
            <p className="mt-1 font-semibold">{nameOf(redWho)} earned it.</p>
          </div>
        ) : mode === 'train' && !training.running ? (
          <button className="go pointer-events-auto px-8 py-4 text-xl" onClick={startTraining}>
            {training.rounds ? `Keep training ${nameOf(redWho)}` : 'Start training'}
          </button>
        ) : shown ? (
          <div className="pop rounded-2xl bg-[#1b1430]/85 px-6 py-4">
            <p className="text-3xl font-black sm:text-5xl" style={{ color: lastWinner === 'draw' ? '#fff' : lastWinner === 'red' ? '#ff8a80' : '#8fb7ff' }}>
              {lastWinner === 'draw' ? 'Draw' : matchOver ? `${winner} ${verb} the match` : `${winner} ${verb}`}
            </p>
            <p className="mt-1 font-semibold text-soft">{byTime ? 'Time ran out, so health decides.' : matchOver ? `${redWins} rounds to ${blueWins}` : 'Knockout'}</p>
            {matchOver && mode === 'fight' && <button className="go pointer-events-auto mt-4" onClick={play}>Fight again</button>}
          </div>
        ) : mode === 'fight' && runState !== 'running' ? (
          <button className="go pointer-events-auto pop px-8 py-4 text-xl" onClick={play}>
            {runState === 'paused' ? 'Carry on' : `Fight ${nameOf(blueWho)}`}
          </button>
        ) : null}
      </div>
    </div>
  );
}
