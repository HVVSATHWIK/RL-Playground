import { type Action, type CombatAction, type FighterState, ACTIONS, canAct, legalActions } from './fighter';

export type KeyState = Record<CombatAction, boolean>;

const KEYS: Record<string, CombatAction> = {
  KeyA: 'moveLeft', ArrowLeft: 'moveLeft', KeyD: 'moveRight', ArrowRight: 'moveRight',
  KeyJ: 'punch', Space: 'punch', KeyK: 'kick', KeyE: 'kick',
  KeyS: 'block', ArrowDown: 'block', ShiftLeft: 'block', ShiftRight: 'block',
  KeyL: 'dodge', KeyQ: 'dodge',
};
const HELD: CombatAction[] = ['block', 'moveLeft', 'moveRight'];
/** A strike pressed a moment too early is remembered for this many ticks. */
const REMEMBER = 5;

export class KeyboardController {
  /** Everything currently held, by key or by finger. */
  private down = new Map<string, CombatAction>();
  private wish: { action: CombatAction; ticks: number } | null = null;
  private active = false;

  private onKeyDown = (e: KeyboardEvent) => {
    const action = KEYS[e.code];
    const el = e.target as HTMLElement | null;
    if (!action || e.ctrlKey || e.metaKey || e.altKey || /^(input|textarea|select)$/i.test(el?.tagName ?? '')) return;
    e.preventDefault();
    if (!e.repeat) this.press(e.code, action);
  };
  private onKeyUp = (e: KeyboardEvent) => this.release(e.code);
  private clear = () => {
    this.down.clear();
    this.wish = null;
  };

  press(source: string, action: CombatAction) {
    this.down.set(source, action);
    if (!HELD.includes(action)) this.wish = { action, ticks: REMEMBER };
  }
  release(source: string) { this.down.delete(source); }

  attach(): void {
    if (typeof window === 'undefined' || this.active) return;
    this.active = true;
    this.clear();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
  }
  detach(): void {
    if (typeof window === 'undefined' || !this.active) return;
    this.active = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clear);
    this.clear();
  }

  getAction(fighter: FighterState): Action {
    if (this.wish) {
      const { action } = this.wish;
      if (canAct(fighter) && legalActions(fighter)[ACTIONS.indexOf(action)]) {
        this.wish = null;
        return action;
      }
      if (--this.wish.ticks <= 0) this.wish = null;
    }
    const held = new Set(this.down.values());
    if (held.has('block')) return 'block';
    if (held.has('moveLeft') !== held.has('moveRight')) return held.has('moveLeft') ? 'moveLeft' : 'moveRight';
    return 'idle';
  }

  getKeyState(): KeyState {
    const held = new Set(this.down.values());
    return Object.fromEntries(ACTIONS.map((a) => [a, held.has(a)])) as KeyState;
  }
}

export const globalKeyboardController = new KeyboardController();
