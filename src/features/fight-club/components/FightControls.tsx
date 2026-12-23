import { nameOf, useFightStore, type Who } from '../stores/fightStore';
import { ROBOTS, type RobotId } from '../lib/robots';

export function FightControls() {
  const { redWho, blueWho, setRed, setBlue, runState, play, pause, speed, setSpeed, newMatch, training, guest } = useFightStore();
  const options = ROBOTS.filter((r) => (r.id !== 'mine' || training.rounds) && (r.id !== 'guest' || guest)).map((r) => <option key={r.id} value={r.id}>{nameOf(r.id)}</option>);
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-extrabold">Watch two robots fight</h2>
      <label className="block text-sm font-semibold">
        <span className="text-akane">Red corner</span>
        <select className="mt-1" value={redWho} onChange={(e) => setRed(e.target.value as Who)}>{options}</select>
      </label>
      <label className="block text-sm font-semibold">
        <span className="text-ai">Blue corner</span>
        <select className="mt-1" value={blueWho} onChange={(e) => setBlue(e.target.value as RobotId)}>{options}</select>
      </label>
      <div>
        <p className="mb-1 text-sm font-semibold">Speed</p>
        <div className="grid grid-cols-4 gap-2">
          {[0.25, 0.5, 1, 2].map((s) => (
            <button key={s} className="pick !text-center font-bold" aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s === 0.25 ? '¼' : s === 0.5 ? '½' : s}×</button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <button className="go flex-1" onClick={runState === 'running' ? pause : play}>{runState === 'running' ? 'Pause' : 'Play'}</button>
        <button className="quiet flex-1" onClick={newMatch}>New match</button>
      </div>
      <p className="text-sm leading-relaxed text-soft">Slow it down and watch the bars under the ring. The gold bar is the move the robot picked.</p>
    </div>
  );
}
