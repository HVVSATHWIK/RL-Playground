import { useRef, useState } from 'react';
import { useFightStore } from '../stores/fightStore';

export function ModelVault() {
  const { exportRobot, importRobot, training } = useFightStore();
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const save = () => {
    const url = URL.createObjectURL(new Blob([exportRobot()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `robo-dojo-${training.rounds}-rounds.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNote({ text: 'Saved to your downloads.', bad: false });
  };
  const load = async (file: File | undefined) => {
    if (!file) return;
    const r = importRobot(await file.text());
    setNote(r.success ? { text: `Loaded ${file.name}. It is your robot now.`, bad: false } : { text: r.error ?? 'That file could not be loaded.', bad: true });
  };

  return (
    <section>
      <h3 className="font-bold">Your robot</h3>
      <p className="mb-2 text-sm text-soft">It is kept in this browser. Save a file to move it or share it.</p>
      <div className="flex gap-2">
        <button className="quiet flex-1" disabled={!training.rounds} onClick={save}>Save file</button>
        <button className="quiet flex-1" onClick={() => picker.current?.click()}>Load file</button>
        <input ref={picker} type="file" accept=".json,application/json" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {note && <p role="status" className={`mt-2 text-sm font-semibold ${note.bad ? 'text-akane' : 'text-gold'}`}>{note.text}</p>}
    </section>
  );
}
