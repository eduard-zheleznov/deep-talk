import React, { useEffect, useRef, useState } from 'react';
import { Settings, Trash2 } from 'lucide-react';

const width = 72;
const clamp = (offset) => Math.max(-width, Math.min(width, offset));

export function PersonSwipeRow({ name, direction, onReveal, onSettings, onDelete, children }) {
  const row = useRef(null);
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState(null);
  const offset = drag ?? direction * width;

  useEffect(() => {
    if (!direction) return;
    const outside = (event) => {
      if (!row.current.contains(event.target)) onReveal(0);
    };
    const escape = (event) => {
      if (event.key === 'Escape') onReveal(0);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [direction, onReveal]);

  const start = (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    suppressClick.current = false;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: offset, horizontal: false };
    event.target.setPointerCapture?.(event.pointerId);
  };
  const move = (event) => {
    const state = gesture.current;
    if (!state || state.id !== event.pointerId) return;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (!state.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      suppressClick.current = true;
      if (Math.abs(dx) <= Math.abs(dy)) {
        gesture.current = null;
        return;
      }
      state.horizontal = true;
    }
    setDrag(clamp(state.start + dx));
  };
  const finish = (event) => {
    const state = gesture.current;
    if (!state || state.id !== event.pointerId) return;
    gesture.current = null;
    setDrag(null);
    if (event.type !== 'pointerup' || !state.horizontal) return;
    const distance = state.start + event.clientX - state.x;
    onReveal(Math.abs(distance) >= width / 2 ? Math.sign(distance) : 0);
  };
  const click = (event) => {
    if ((suppressClick.current && event.detail !== 0) || direction) {
      event.preventDefault();
      event.stopPropagation();
      if (!suppressClick.current || event.detail === 0) onReveal(0);
      suppressClick.current = false;
    }
  };
  const settings = offset > 0;
  const label = settings ? `Настройки человека: ${name}` : `Удалить человека: ${name}`;
  return (
    <div ref={row} className="relative overflow-hidden">
      {offset !== 0 && (
        <button type="button" aria-label={label} title={label} tabIndex={drag === null ? 0 : -1}
          className={`absolute inset-y-0 grid w-[72px] place-items-center text-white ${settings ? 'left-0 bg-primary' : 'right-0 bg-destructive'}`}
          onClick={() => { onReveal(0); if (settings) onSettings(); else onDelete(); }}>
          {settings ? <Settings className="h-5 w-5" /> : <Trash2 className="h-5 w-5" />}
        </button>
      )}
      <div className={`relative flex touch-pan-y select-none items-center bg-card pl-4 ${drag === null ? 'transition-transform duration-200 motion-reduce:transition-none' : ''}`}
        style={{ transform: `translateX(${offset}px)`, touchAction: 'pan-y pinch-zoom' }}
        onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
        onLostPointerCapture={finish} onClickCapture={click} onDragStart={(event) => event.preventDefault()}>
        {children}
      </div>
    </div>
  );
}
