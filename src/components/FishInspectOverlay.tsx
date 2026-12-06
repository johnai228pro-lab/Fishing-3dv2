import React, { useRef } from 'react';
import { SPECIES } from '../game/data';
import type { InspectFishState, SaveState } from '../game/types';

interface FishInspectOverlayProps {
  save: SaveState;
  inspect: InspectFishState;
  onRotate: (dx: number, dy: number) => void;
  onZoom: (delta: number) => void;
  onClose: () => void;
}

export const FishInspectOverlay: React.FC<FishInspectOverlayProps> = ({
  save,
  inspect,
  onRotate,
  onZoom,
  onClose,
}) => {
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const sp = SPECIES[inspect.speciesIdx] ?? SPECIES[0];
  const rec = save.caught[sp.n];

  return (
    <div
      data-testid="fish-inspect-overlay"
      className="fixed inset-0 z-40 flex flex-col justify-between p-4 sm:p-6 pointer-events-none"
    >
      {/* Top Studio Header */}
      <div className="flex items-start justify-between gap-3 pointer-events-auto">
        <div className="rounded-2xl bg-[#0b1826]/92 border border-white/15 px-4 py-3 shadow-2xl">
          <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
            🔍 3D Осмотр трофея
          </div>
          <div className="flex items-baseline gap-3 mt-0.5">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
              {sp.n}
            </h2>
            <span className="font-display text-xl font-extrabold text-amber-300 tabular-nums">
              {inspect.weight.toFixed(2)} кг
            </span>
          </div>
          <div className="text-xs text-amber-300 mt-0.5">
            {'★'.repeat(sp.rar)}
            {rec ? (
              <span className="text-slate-300 ml-2 tabular-nums">
                · Рекорд: {rec.rec.toFixed(1)} кг ({rec.n} шт)
              </span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          data-testid="close-inspect-btn"
          onClick={onClose}
          className="rounded-2xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-extrabold px-4 py-2.5 text-sm shadow-xl cursor-pointer"
        >
          {inspect.fromCatch ? '← К карточке улова' : '✕ Закрыть осмотр'}
        </button>
      </div>

      {/* Interactive 360 Orbit Drag Area */}
      <div
        data-testid="fish-inspect-drag"
        className="flex-1 w-full pointer-events-auto touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          onRotate(e.clientX - dragRef.current.x, e.clientY - dragRef.current.y);
          dragRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onWheel={(e) => {
          onZoom(e.deltaY * 0.0025);
        }}
      />

      {/* Bottom Studio Controls & Fish Info */}
      <div className="max-w-2xl w-full mx-auto rounded-2xl bg-[#0b1826]/92 border border-white/15 p-4 shadow-2xl pointer-events-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-left">
          <div className="text-xs sm:text-sm text-slate-200 leading-snug">{sp.fact}</div>
          <div className="text-[11px] text-sky-300/85 mt-1">
            Тяни рыбу мышью или пальцем для вращения на 360° · Масштаб +/- или колесо
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onZoom(-0.35)}
            aria-label="Приблизить рыбу"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white text-base font-extrabold cursor-pointer"
          >
            ＋
          </button>
          <button
            type="button"
            onClick={() => onZoom(0.35)}
            aria-label="Отдалить рыбу"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white text-base font-extrabold cursor-pointer"
          >
            －
          </button>
        </div>
      </div>
    </div>
  );
};
