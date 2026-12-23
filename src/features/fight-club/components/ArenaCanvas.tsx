import { useEffect, useRef } from 'react';
import { nameOf, useFightStore } from '../stores/fightStore';
import { ARENA_WIDTH, FLOOR_Y, ROBOT_WIDTH, ROBOT_HEIGHT, MAX_HP, type FighterState } from '../lib/fighter';

const CANVAS_H = 400;

function drawRobot(ctx: CanvasRenderingContext2D, f: FighterState, color: string, label: string) {
  const x = f.x;
  const y = FLOOR_Y;
  const flash = f.hitFlash > 0;
  if (f.attack === 'kick' && f.windup > 1) color = '#ffb020'; // the tell before a kick
  const bodyColor = flash ? '#ffffff' : color;
  const darkColor = flash ? '#cccccc' : color === '#ef4444' ? '#991b1b' : '#1e3a8a';

  ctx.save();

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(x, y + 5, 24, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.fillStyle = darkColor;
  if (f.animState === 'kicking' && f.windup <= 1) {
    ctx.fillRect(x - 8, y - 20, 8, 22);
    ctx.fillRect(x + (f.facing === 1 ? 5 : -35), y - 15, 30, 8);
  } else {
    ctx.fillRect(x - 10, y - 22, 8, 22);
    ctx.fillRect(x + 2, y - 22, 8, 22);
  }

  // Body
  ctx.fillStyle = bodyColor;
  const bodyY = y - ROBOT_HEIGHT;
  ctx.fillRect(x - ROBOT_WIDTH / 2 + 5, bodyY + 10, ROBOT_WIDTH - 10, 35);

  // Arms
  if (f.animState === 'blocking') {
    ctx.fillStyle = darkColor;
    ctx.fillRect(x - 18, bodyY + 15, 36, 8);
    // Glowing block shield
    ctx.strokeStyle = `${color}cc`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, bodyY + 25, 26, 0, Math.PI * 2);
    ctx.stroke();
  } else if (f.animState === 'punching' && f.windup <= 1) {
    ctx.fillStyle = darkColor;
    ctx.fillRect(x - 6, bodyY + 15, 8, 18);
    // Extended punch fist
    ctx.fillRect(x + (f.facing === 1 ? 10 : -35), bodyY + 16, 30, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + (f.facing === 1 ? 36 : -42), bodyY + 15, 8, 10);
  } else if (f.animState === 'dodging') {
    ctx.fillStyle = darkColor;
    ctx.fillRect(x - 14, bodyY + 18, 8, 16);
    ctx.fillRect(x + 6, bodyY + 18, 8, 16);
    // Evasive dodge dash trail
    ctx.fillStyle = `${color}44`;
    const trailOffset = f.facing === 1 ? -16 : 16;
    ctx.fillRect(x + trailOffset - ROBOT_WIDTH / 2 + 5, bodyY + 12, ROBOT_WIDTH - 10, 32);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, bodyY + 22, 22, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.fillStyle = darkColor;
    ctx.fillRect(x - 14, bodyY + 15, 8, 20);
    ctx.fillRect(x + 6, bodyY + 15, 8, 20);
  }

  // Head
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.arc(x, bodyY + 2, 12, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  ctx.fillStyle = f.animState === 'stunned' ? '#fbbf24' : '#ffffff';
  const eyeDir = f.facing;
  if (f.animState === 'stunned') {
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('X X', x, bodyY + 5);
  } else {
    ctx.beginPath();
    ctx.arc(x + eyeDir * 4 - 3, bodyY, 2.5, 0, Math.PI * 2);
    ctx.arc(x + eyeDir * 4 + 3, bodyY, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(x + eyeDir * 5 - 3, bodyY, 1.2, 0, Math.PI * 2);
    ctx.arc(x + eyeDir * 5 + 3, bodyY, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Label
  ctx.fillStyle = '#1b1430';
  ctx.font = 'bold 14px Archivo, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, bodyY - 22);

  // HP bar
  const barW = 48;
  const barH = 6;
  const barX = x - barW / 2;
  const barY = bodyY - 16;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
  const hpRatio = Math.max(0, f.hp / MAX_HP);
  ctx.fillStyle = hpRatio > 0.5 ? '#10b981' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444';
  ctx.fillRect(barX, barY, barW * hpRatio, barH);
  ctx.strokeStyle = '#ffffff44';
  ctx.lineWidth = 1;
  ctx.strokeRect(barX, barY, barW, barH);

  // Cooldown readiness bar
  const cdBarW = 48;
  const cdBarH = 2.5;
  const cdBarX = x - cdBarW / 2;
  const cdBarY = barY + barH + 2;
  ctx.fillStyle = '#020617';
  ctx.fillRect(cdBarX, cdBarY, cdBarW, cdBarH);
  const cdRatio = f.cooldown <= 0 ? 1 : Math.max(0, 1 - f.cooldown / 14);
  ctx.fillStyle = cdRatio >= 1 ? '#38bdf8' : '#64748b';
  ctx.fillRect(cdBarX, cdBarY, cdBarW * cdRatio, cdBarH);

  // Floating Damage & Evasion indicators
  for (const d of f.damageNumbers) {
    if (d.isEvade) {
      const alpha = Math.max(0, 1 - d.age / 35);
      ctx.fillStyle = `rgba(56, 189, 248, ${alpha})`;
      ctx.font = `900 ${12 + d.age * 0.15}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('EVADED', d.x, FLOOR_Y - ROBOT_HEIGHT - 32 - d.age * 1.5);
    } else {
      const alpha = Math.max(0, 1 - d.age / 30);
      ctx.fillStyle = `rgba(255, 60, 60, ${alpha})`;
      ctx.font = `bold ${13 + d.age * 0.25}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`-${d.value}`, d.x, FLOOR_Y - ROBOT_HEIGHT - 32 - d.age * 1.6);
    }
  }

  ctx.restore();
}

export function ArenaCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { red, blue, redWho, blueWho, me, guest } = useFightStore();

  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    // Paper screens, a red sun and a wooden floor.
    ctx.fillStyle = '#e9d6b4';
    ctx.fillRect(0, 0, ARENA_WIDTH, CANVAS_H);
    ctx.fillStyle = '#e4574b';
    ctx.beginPath();
    ctx.arc(ARENA_WIDTH / 2, 190, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a2c1d';
    for (let x = 0; x <= ARENA_WIDTH; x += 80) ctx.fillRect(x - 2, 0, 4, FLOOR_Y);
    for (let y = 40; y < FLOOR_Y; y += 70) ctx.fillRect(0, y - 1.5, ARENA_WIDTH, 3);
    ctx.fillStyle = '#9a5f38';
    ctx.fillRect(0, FLOOR_Y, ARENA_WIDTH, CANVAS_H - FLOOR_Y);
    ctx.fillStyle = '#7d4929';
    for (let y = FLOOR_Y + 16; y < CANVAS_H; y += 18) ctx.fillRect(0, y, ARENA_WIDTH, 2);
    const paint = (w: string, plain: string) => (w === 'mine' ? me.color : w === 'guest' ? guest?.color ?? plain : plain);
    drawRobot(ctx, red, paint(redWho, '#ef4444'), nameOf(redWho));
    drawRobot(ctx, blue, paint(blueWho, '#3b82f6'), nameOf(blueWho));
  }, [red, blue, redWho, blueWho, me, guest]);

  return (
    <div className="flex h-full w-full items-end justify-center bg-[#9a5f38]">
      <canvas ref={ref} width={ARENA_WIDTH} height={CANVAS_H} className="h-full w-full object-cover object-bottom" />
    </div>
  );
}
