import { useEffect } from 'react';
import { Box, Square, Volume2, VolumeX } from 'lucide-react';
import { useFightStore, type RoboMode } from './stores/fightStore';
import { TICK_MS } from './lib/fighter';
import { globalKeyboardController } from './lib/keyboardController';
import { ArenaCanvas } from './components/ArenaCanvas';
import { Arena3DCanvas } from './components/Arena3DCanvas';
import { Hud } from './components/Hud';
import { HumanFightPanel, TouchPad } from './components/HumanFightPanel';
import { TrainingStudio } from './components/TrainingStudio';
import { BenchmarkEval } from './components/BenchmarkEval';
import { FightControls } from './components/FightControls';
import { FightStats } from './components/FightStats';
import { AlgorithmWorkings } from './components/AlgorithmWorkings';

const TABS: [RoboMode, string][] = [['fight', 'Fight'], ['train', 'Train'], ['test', 'Test'], ['watch', 'Watch']];

export function FightClub() {
  const { mode, setMode, view3D, setView3D, muted, setMuted, restore } = useFightStore();

  useEffect(() => { void restore(); }, [restore]);

  useEffect(() => {
    if (mode !== 'fight') return;
    globalKeyboardController.attach();
    return () => globalKeyboardController.detach();
  }, [mode]);

  // The fight runs on its own steady clock, so it plays the same on every screen.
  useEffect(() => {
    let id = 0, last = performance.now(), owed = 0;
    const loop = (now: number) => {
      owed += Math.min(now - last, 200) * useFightStore.getState().speed;
      last = now;
      if (useFightStore.getState().runState !== 'running') owed = 0;
      for (let n = 0; owed >= TICK_MS && n < 8; n++) {
        useFightStore.getState().step();
        owed -= TICK_MS;
      }
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <h1 className="text-xl font-black tracking-tight">Robo-Dojo</h1>
        <nav className="order-last flex w-full gap-1 sm:order-none sm:w-auto" aria-label="Sections">
          {TABS.map(([id, label]) => (
            <button
              key={id} aria-current={mode === id ? 'page' : undefined} onClick={() => setMode(id)}
              className={`flex-1 rounded-lg px-4 py-2 font-bold sm:flex-none ${mode === id ? 'bg-ink text-hall' : 'text-soft hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex gap-1">
          <button className="flex items-center gap-2 rounded-lg px-3 py-2 text-soft hover:text-ink" onClick={() => setView3D(!view3D)}>
            {view3D ? <Square size={18} /> : <Box size={18} />}<span className="text-sm font-semibold">{view3D ? 'Flat view' : '3D view'}</span>
          </button>
          <button className="rounded-lg p-2 text-soft hover:text-ink" aria-label={muted ? 'Turn sound on' : 'Turn sound off'} onClick={() => setMuted(!muted)}>
            {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
        </div>
      </header>

      {mode === 'test' ? (
        <main className="flex-1 lg:overflow-y-auto"><BenchmarkEval /></main>
      ) : (
        <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="relative h-[46dvh] min-h-72 overflow-hidden short:h-[calc(100dvh-150px)] short:min-h-0 lg:h-auto lg:min-h-0 lg:flex-1">
              {view3D ? <Arena3DCanvas /> : <ArenaCanvas />}
              <Hud />
            </div>
            {mode === 'fight' && <TouchPad />}
            <div className="bg-panel"><FightStats /></div>
          </div>
          <aside className="space-y-6 p-4 lg:w-88 lg:overflow-y-auto lg:p-5">
            {mode === 'fight' ? <HumanFightPanel /> : mode === 'train' ? <TrainingStudio /> : <FightControls />}
            <AlgorithmWorkings />
          </aside>
        </main>
      )}
    </div>
  );
}
