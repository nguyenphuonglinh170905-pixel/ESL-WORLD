'use client';
import { useEffect, useRef, useState } from 'react';
import { GRID, WORLDS } from '@/lib/shared';
import { spriteCanvas, drawGround, avatarCanvas } from '@/lib/sprites';

const T = 16, TOP = 16, SCALE = 4;

function weedSpots(placements, n, seed) {
  if (!n) return [];
  const used = new Set(placements.map((p) => p.x + ',' + p.y));
  const free = [];
  for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) if (!used.has(x + ',' + y)) free.push([x, y]);
  let h = 0; for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return free.map((p, i) => [p, ((i + 1) * 2654435761 + h) >>> 0]).sort((a, b) => a[1] - b[1]).slice(0, n).map((x) => x[0]);
}

// A student's land: ground tiles, buildings sorted back to front, weeds, and the hover/selection marks.
export function avatarSpot(avatar, placements) {
  if (avatar?.pos) return avatar.pos;
  const used = new Set(placements.map((p) => p.x + ',' + p.y));
  const order = [];
  for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) order.push({ x, y, d: Math.abs(x - 6.5) + Math.abs(y - 5) });
  order.sort((a, b) => a.d - b.d);
  return order.find((p) => !used.has(p.x + ',' + p.y)) || { x: 0, y: 0 };
}

export default function PixelWorld({ world, placements, weeds = 0, seed = '', ghost, selectedId, onTile, small, avatar }) {
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const kind = WORLDS[world]?.ground || 'grass';
  const weedList = weedSpots(placements, weeds, seed);

  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    // sky band behind tall buildings in the first row
    ctx.fillStyle = kind === 'plaza' ? '#cfe3f5' : '#bfe6ff';
    ctx.fillRect(0, 0, GRID.w * T, TOP);
    for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) drawGround(ctx, kind, x, y, x * T, TOP + y * T);
    const things = [
      ...placements.map((p) => ({ x: p.x, y: p.y, id: p.item_id, p })),
      ...weedList.map(([x, y]) => ({ x, y, id: 'weeds' })),
      ...(avatar && !ghost?.avatar ? [{ ...avatarSpot(avatar, placements), av: true, z: 1 }] : []),
    ].sort((a, b) => a.y - b.y || (a.z || 0) - (b.z || 0) || a.x - b.x);
    for (const t of things) {
      const moving = ghost?.move && ghost.placementId === t.p?.id;
      ctx.globalAlpha = moving ? 0.35 : 1;
      if (t.av) ctx.drawImage(avatarCanvas(avatar), t.x * T, t.y * T + 6, T, 24);
      else ctx.drawImage(spriteCanvas(t.id), t.x * T, t.y * T, T, 32);
      ctx.globalAlpha = 1;
      if (t.p && t.p.id === selectedId) {
        ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 1;
        ctx.strokeRect(t.x * T + 0.5, TOP + t.y * T + 0.5, T - 1, T - 1);
      }
    }
    if (hover && onTile) {
      const busy = placements.some((p) => p.x === hover.x && p.y === hover.y) || weedList.some(([x, y]) => x === hover.x && y === hover.y);
      if (ghost?.avatar) {
        ctx.globalAlpha = 0.7;
        ctx.drawImage(avatarCanvas(avatar), hover.x * T, hover.y * T + 6, T, 24);
        ctx.globalAlpha = 1;
      } else if (ghost && !busy) {
        ctx.globalAlpha = 0.6;
        ctx.drawImage(spriteCanvas(ghost.itemId), hover.x * T, hover.y * T, T, 32);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = ghost && !ghost.avatar && busy ? '#e53935' : '#ffffff'; ctx.lineWidth = 1;
      ctx.strokeRect(hover.x * T + 0.5, TOP + hover.y * T + 0.5, T - 1, T - 1);
    }
  });

  const toTile = (e) => {
    const r = ref.current.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * GRID.w);
    const y = Math.floor((((e.clientY - r.top) / r.height) * (GRID.h * T + TOP) - TOP) / T);
    return x >= 0 && x < GRID.w && y >= 0 && y < GRID.h ? { x, y } : null;
  };

  return (
    <canvas
      ref={ref}
      className={'world' + (small ? ' small' : '') + (onTile ? ' live' : '')}
      width={GRID.w * T * SCALE}
      height={(GRID.h * T + TOP) * SCALE}
      onPointerMove={onTile ? (e) => { const t = toTile(e); if (t?.x !== hover?.x || t?.y !== hover?.y) setHover(t); } : undefined}
      onPointerLeave={onTile ? () => setHover(null) : undefined}
      onClick={onTile ? (e) => { const t = toTile(e); if (t) onTile(t.x, t.y); } : undefined}
      role="img"
      aria-label="Pixel world"
    />
  );
}

export function Sprite({ id, size = 48 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current; const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(spriteCanvas(id), 0, 0, c.width, c.height);
  }, [id]);
  return <canvas ref={ref} width={64} height={128} className="sprite" style={{ width: size / 2, height: size }} aria-hidden="true" />;
}

export function AvatarView({ avatar, size = 48 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current; const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(avatarCanvas(avatar), 0, 0, c.width, c.height);
  });
  return <canvas ref={ref} width={64} height={96} className="sprite avatar" style={{ width: (size * 2) / 3, height: size }} aria-hidden="true" />;
}
