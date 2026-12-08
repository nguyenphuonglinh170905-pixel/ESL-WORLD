'use client';
import { useEffect } from 'react';
import { fmt } from '@/lib/shared';

export function Coin({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
      <rect x="4" y="1" width="8" height="14" fill="#e0a800" /><rect x="2" y="3" width="12" height="10" fill="#e0a800" />
      <rect x="4" y="2" width="8" height="12" fill="#ffcc33" /><rect x="3" y="4" width="10" height="8" fill="#ffcc33" />
      <rect x="7" y="4" width="2" height="8" fill="#e0a800" /><rect x="5" y="3" width="2" height="2" fill="#fff3b0" />
    </svg>
  );
}

export function Tokens({ n, big }) {
  return <span className={'tokens' + (big ? ' big' : '') + (n < 0 ? ' neg' : '')}><Coin size={big ? 30 : 18} />{fmt(n)}</span>;
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close">×</button></div>
        {children}
      </div>
    </div>
  );
}

export function Toast({ toast, onDone }) {
  useEffect(() => { if (!toast) return; const t = setTimeout(onDone, toast.long ? 6000 : 3800); return () => clearTimeout(t); }, [toast, onDone]);
  if (!toast) return null;
  return <div className={'toast ' + (toast.kind || '')} role="status">{toast.text}</div>;
}

const OUT = {
  done: ['ok', 'Done'], missed: ['bad', 'Missed'], pending: ['wait', 'Waiting for teacher'], excused: ['', 'Excused'],
  open: ['open', 'To do'], none: ['', 'Not assigned'], expired: ['', 'Expired'],
};
export function OutcomeChip({ o }) {
  const [c, t] = OUT[o] || ['', o];
  return <span className={'chip ' + c}>{t}</span>;
}

export function timeLeft(due) {
  const h = (new Date(due) - Date.now()) / 36e5;
  if (h < 0) return 'closed';
  if (h < 1) return 'under 1 hour left';
  if (h < 48) return `${Math.floor(h)} h left`;
  return `${Math.floor(h / 24)} days left`;
}

export function Logo() {
  return (
    <span className="logo">
      <svg width="28" height="28" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
        <rect x="0" y="4" width="16" height="12" fill="#8a5a33" /><rect x="0" y="4" width="16" height="4" fill="#6cbb3c" />
        <rect x="2" y="8" width="2" height="2" fill="#6cbb3c" /><rect x="10" y="8" width="3" height="2" fill="#6cbb3c" />
        <rect x="6" y="0" width="4" height="4" fill="#ffcc33" />
      </svg>
      ESL WORLD
    </span>
  );
}
