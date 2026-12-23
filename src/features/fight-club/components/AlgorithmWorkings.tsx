import { OBSERVATION_SIZE, NET_SHAPE } from '../lib/dqnAgent';
import { REACTION_TICKS, TICK_MS } from '../lib/fighter';

const weights = (OBSERVATION_SIZE + 1) * NET_SHAPE.hidden[0] + (NET_SHAPE.hidden[0] + 1) * NET_SHAPE.hidden[1] + (NET_SHAPE.hidden[1] + 1) * 7;

export function AlgorithmWorkings() {
  return (
    <details className="rounded-xl bg-panel p-4">
      <summary className="cursor-pointer font-bold">How does it learn?</summary>
      <div className="mt-3 space-y-3 text-sm leading-relaxed">
        <p><strong>It looks.</strong> {OBSERVATION_SIZE} numbers describe the moment: distance, health, stamina, whether a kick is coming.</p>
        <p><strong>It scores.</strong> A small neural network with {weights.toLocaleString('en')} weights gives each of the six moves a score, and the robot picks the highest.</p>
        <p><strong>It remembers.</strong> Every move and what came of it is stored. It practises on random memories, including its opponent’s moves.</p>
        <p><strong>It corrects itself.</strong> When a move turns out better or worse than its score, the weights shift a little. One network picks the next move and a slower copy judges it, which stops it from fooling itself. This is Double DQN.</p>
        <p><strong>It plays fair.</strong> Robots cannot see an attack until {REACTION_TICKS * TICK_MS} milliseconds after it starts, about as fast as a very quick person.</p>
        <p className="text-soft">All of it is written from scratch in TypeScript, with no machine learning library.</p>
      </div>
    </details>
  );
}
