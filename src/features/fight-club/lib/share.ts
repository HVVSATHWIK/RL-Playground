import { NET_SHAPE } from './dqnAgent';
import { QNet } from './qnet';

export interface SharedRobot { name: string; color: string; belt: number; rounds: number; params: Float32Array }

const { inputs: n, hidden: [a, b], actions } = NET_SHAPE;
const BLOCKS = [n * a, a, a * b, b, b * (actions + 1), actions + 1];

const toText = (bytes: Uint8Array) => btoa(Array.from(bytes, (v) => String.fromCharCode(v)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const toBytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/**
 * Packs a whole robot into a link: one byte per weight, with a scale for each layer.
 * It sits after the #, so it is never sent to any server.
 */
export function robotToLink(r: SharedRobot, page: string): string {
  const head = new TextEncoder().encode(JSON.stringify([1, r.name, r.color, r.belt, r.rounds]));
  const total = BLOCKS.reduce((s, v) => s + v, 0);
  const out = new Uint8Array(1 + head.length + BLOCKS.length * 4 + total);
  out[0] = head.length;
  out.set(head, 1);
  let at = 1 + head.length, from = 0;
  const view = new DataView(out.buffer);
  for (const size of BLOCKS) {
    const block = r.params.subarray(from, from + size);
    const top = block.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6);
    view.setFloat32(at, top);
    at += 4;
    for (const v of block) out[at++] = Math.round((v / top) * 127) + 128;
    from += size;
  }
  return `${page.split('#')[0]}#robot=${toText(out)}`;
}

export function robotFromLink(hash: string): SharedRobot | null {
  const m = /^#robot=([\w-]+)$/.exec(hash);
  if (!m) return null;
  try {
    const bytes = toBytes(m[1]);
    const head = JSON.parse(new TextDecoder().decode(bytes.subarray(1, 1 + bytes[0]))) as unknown[];
    const [version, name, color, belt, rounds] = head;
    if (version !== 1 || typeof name !== 'string' || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return null;
    let at = 1 + bytes[0], to = 0;
    if (bytes.length !== at + BLOCKS.reduce((s, v) => s + v + 4, 0)) return null;
    const params = new Float32Array(new QNet(NET_SHAPE).size);
    const view = new DataView(bytes.buffer);
    for (const size of BLOCKS) {
      const top = view.getFloat32(at);
      if (!Number.isFinite(top)) return null;
      at += 4;
      for (let i = 0; i < size; i++) params[to++] = ((bytes[at++] - 128) / 127) * top;
    }
    return { name: name.slice(0, 20) || 'Robot', color, belt: Math.max(0, Math.min(6, Number(belt) | 0)), rounds: Math.max(0, Number(rounds) | 0), params };
  } catch {
    return null;
  }
}
