/** What a robot has proved so far. Belts are earned in tests and never taken away. */
export const BELTS = [
  { name: 'White belt', color: '#f4f1ea', next: 'Win 1 in 4 tests against the Contender' },
  { name: 'Yellow belt', color: '#ffd23f', next: 'Win half against the Contender' },
  { name: 'Green belt', color: '#3fae5a', next: 'Win 3 in 4 against the Contender' },
  { name: 'Blue belt', color: '#3f7cff', next: 'Win 9 in 10 against the Contender' },
  { name: 'Brown belt', color: '#8a5a34', next: 'Win 1 in 4 against the Champion' },
  { name: 'Black belt', color: '#15121c', next: 'Win half against the Champion' },
  { name: 'Master', color: '#c8102e', next: null },
] as const;

/** Two tests in a row have to agree, so one lucky test is not enough. */
export function beltFor(contender: number[], champion: number | undefined): number {
  const [x, y] = contender.slice(-2);
  const steady = y === undefined ? 0 : Math.min(x, y);
  const base = steady >= 0.9 ? 4 : steady >= 0.75 ? 3 : steady >= 0.5 ? 2 : steady >= 0.25 ? 1 : 0;
  if (base < 4 || champion === undefined) return base;
  return champion >= 0.5 ? 6 : champion >= 0.25 ? 5 : 4;
}
