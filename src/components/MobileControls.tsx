import React, { useRef, useState } from 'react';
import type { HudSnapshot, SaveState } from '../game/types';

interface MobileControlsProps {
  save: SaveState;
  hud: HudSnapshot;
  onMoveStick: (x: number, y: number, sprint: boolean) => void;
  onCastPress: () => void;
  onCastRelease: () => void;
  onLeanRod: (dir: -1 | 0 | 1) => void;
  onUseChum: () => void;
  onTwitchLure: () => void;
  onToggleCamera: () => void;
  onInteract: () => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  save,
  hud,
  onMoveStick,
  onCastPress,
  onCastRelease,
  onLeanRod,
  onUseChum,
  onTwitchLure,
  onToggleCamera,
  onInteract,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(24, rect.width * 0.36);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    const normX = dx / maxR;
    const normY = -dy / maxR;
    const mag = Math.hypot(normX, normY);
    onMoveStick(normX, normY, mag > 0.86);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    onMoveStick(0, 0, false);
  };

  const mainLabel =
    hud.phase === 'fight'
      ? hud.fightStage === 'jump'
        ? 'ЖДИ!'
        : 'ТЯНУТЬ'
      : hud.mainLabel;

  if (hud.inShop) {
    return null;
  }

  const canWalk = hud.inHouse || hud.phase === 'idle';

  return (
    <div
      data-testid="mobile-controls"
      className="fixed inset-x-0 bottom-0 z-10 pointer-events-none px-3 pb-4 flex items-end justify-between gap-2"
    >
      {/* Left Virtual Analog Thumbstick */}
      <div className="pointer-events-auto flex flex-col items-start gap-2">
        {canWalk && (
          <div
            ref={padRef}
            data-testid="mobile-joystick"
            role="application"
            aria-label="Джойстик перемещения"
            onPointerDown={(e) => {
              e.stopPropagation();
              pointerIdRef.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              updateFromClient(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (pointerIdRef.current === e.pointerId) {
                e.stopPropagation();
                updateFromClient(e.clientX, e.clientY);
              }
            }}
            onPointerUp={(e) => {
              if (pointerIdRef.current === e.pointerId) {
                e.stopPropagation();
                resetStick();
              }
            }}
            onPointerCancel={resetStick}
            className="relative w-28 h-28 rounded-full bg-[#091420]/80 border-2 border-white/25 shadow-2xl touch-none select-none flex items-center justify-center"
          >
            <div className="absolute inset-0 m-auto w-20 h-20 rounded-full border border-white/10 pointer-events-none" />
            <span className="absolute top-1.5 text-[9px] font-bold text-slate-400 pointer-events-none">▲</span>
            <span className="absolute bottom-1.5 text-[9px] font-bold text-slate-400 pointer-events-none">▼</span>
            <span className="absolute left-2 text-[9px] font-bold text-slate-400 pointer-events-none">◀</span>
            <span className="absolute right-2 text-[9px] font-bold text-slate-400 pointer-events-none">▶</span>
            <div
              className="w-11 h-11 rounded-full bg-sky-400/90 border-2 border-white shadow-lg pointer-events-none transition-transform duration-75"
              style={{
                transform: `translate(${knob.x}px, ${knob.y}px)`,
              }}
            />
          </div>
        )}

        {hud.phase === 'fight' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onLeanRod(-1);
              }}
              aria-label="Отвести удилище влево"
              className="w-14 h-14 rounded-2xl bg-[#091420]/90 border-2 border-sky-300/60 text-white text-lg font-extrabold shadow-xl active:scale-95 cursor-pointer"
            >
              ⬅️
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onLeanRod(1);
              }}
              aria-label="Отвести удилище вправо"
              className="w-14 h-14 rounded-2xl bg-[#091420]/90 border-2 border-sky-300/60 text-white text-lg font-extrabold shadow-xl active:scale-95 cursor-pointer"
            >
              ➡️
            </button>
          </div>
        )}
      </div>

      {/* Right Ergonomic Action Cluster */}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        {hud.nearInteractable && (
          <button
            type="button"
            data-testid="mobile-interact-btn"
            onClick={onInteract}
            className="rounded-2xl bg-amber-400 hover:bg-amber-300 border-2 border-white px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-2xl cursor-pointer active:scale-95"
          >
            [E] {hud.nearInteractable.title}
          </button>
        )}

        <div className="flex items-center gap-2">
          {!hud.inHouse && (hud.phase === 'idle' || hud.phase === 'wait') && (
            <button
              type="button"
              onClick={onUseChum}
              aria-label="Бросить прикормку"
              className="h-11 px-3 rounded-2xl bg-[#1b2416]/90 border border-amber-300/45 text-amber-200 text-xs font-extrabold shadow-lg cursor-pointer active:scale-95 tabular-nums"
            >
              🌾 {save.inv.chum || 0}
            </button>
          )}

          {!hud.inHouse && hud.phase === 'wait' && (
            <button
              type="button"
              disabled={hud.twitchCooldown > 0}
              onClick={onTwitchLure}
              aria-label="Твичинг наживки"
              className={`h-11 px-3 rounded-2xl border text-xs font-extrabold shadow-lg ${
                hud.twitchCooldown > 0
                  ? 'bg-[#091420]/75 border-white/10 text-slate-500'
                  : 'bg-sky-500/35 border-sky-300/65 text-white cursor-pointer active:scale-95'
              }`}
            >
              🪝 {hud.twitchCooldown > 0 ? hud.twitchCooldown.toFixed(1) : 'Твич'}
            </button>
          )}
        </div>

        {!hud.inHouse && (
          <button
            type="button"
            data-testid="mobile-cast-btn"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              onCastPress();
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onCastRelease();
            }}
            onPointerCancel={onCastRelease}
            className={`w-24 h-24 rounded-full border-2 border-white/50 font-display font-extrabold text-sm shadow-2xl touch-none select-none transition-transform active:scale-95 ${
              hud.phase === 'bite'
                ? 'bg-amber-300 text-slate-950'
                : hud.phase === 'fight' && hud.fightStage === 'jump'
                ? 'bg-rose-400 text-slate-950'
                : !hud.isOnPier && hud.phase === 'idle'
                ? 'bg-slate-600/85 text-slate-200'
                : 'bg-sky-400 text-slate-950'
            }`}
          >
            {mainLabel}
          </button>
        )}
      </div>
    </div>
  );
};
