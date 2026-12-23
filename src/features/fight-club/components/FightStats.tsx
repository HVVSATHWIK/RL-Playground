import { useFightStore, nameOf } from '../stores/fightStore';
import { ACTIONS, canAct, legalActions } from '../lib/fighter';
import { ACTION_NAMES } from '../lib/robots';

/** The robot's six scores for this instant, redrawn on every decision. */
export function FightStats() {
  const { mode, red, blue, redQ, blueQ, redAction, blueAction, redWho, blueWho } = useFightStore();
  // In training, look inside the learner. Elsewhere, look inside the blue robot.
  const showRed = mode === 'train' || (!blueQ && !!redQ);
  const [me, q, action, who] = showRed ? [red, redQ, redAction, redWho] : [blue, blueQ, blueAction, blueWho];
  const legal = legalActions(me);
  const busy = !canAct(me);
  const low = q ? Math.min(...q) : 0, span = q ? Math.max(...q) - low || 1 : 1;
  return (
    <div className="px-4 py-3">
      <p className="mb-2 text-sm">
        <strong>What {nameOf(who)} is thinking.</strong>{' '}
        <span className="text-soft">{q ? 'Taller means it expects a better result from that move.' : blueWho === 'rules' || who === 'rules' ? 'This one follows rules, so there are no scores to show.' : mode === 'train' ? 'Scores appear when training starts.' : 'Scores appear when the fight starts.'}</span>
      </p>
      <div className="grid grid-cols-6 gap-2">
        {ACTIONS.map((a, i) => {
          const chosen = action === a;
          return (
            <div key={a} className="text-center">
              <div className="flex h-14 items-end overflow-hidden rounded-md bg-hall">
                <div
                  className="w-full transition-[height] duration-100"
                  style={{ height: q ? `${10 + ((q[i] - low) / span) * 90}%` : 0, background: chosen ? '#ffc93c' : busy || !legal[i] ? '#43356b' : '#8d7bc0' }}
                />
              </div>
              <span className={`text-xs sm:text-sm ${chosen ? 'font-extrabold text-gold' : 'text-soft'}`}>{ACTION_NAMES[a]}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
