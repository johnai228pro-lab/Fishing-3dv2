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
  onToggleSwim: () => void;
  onSetDive: (active: boolean) => void;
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
  onInteract,
  onToggleSwim,
  onSetDive,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const lastVecRef = useRef<{ x: number; y: number; mag: number }>({ x: 0, y: 0, mag: 0 });
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintOn, setSprintOn] = useState(false);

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
    lastVecRef.current = { x: normX, y: normY, mag };
    onMoveStick(normX, normY, sprintOn || mag > 0.88);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    lastVecRef.current = { x: 0, y: 0, mag: 0 };
    setKnob({ x: 0, y: 0 });
    onMoveStick(0, 0, sprintOn);
  };

  const toggleSprint = () => {
    setSprintOn((prev) => {
      const next = !prev;
      const v = lastVecRef.current;
      onMoveStick(v.x, v.y, next || v.mag > 0.88);
      return next;
    });
  };

  const mainLabel =
    hud.phase === 'fight'
      ? hud.fightStage === 'jump'
        ? 'ЖДИ!'
        : 'ТЯНУТЬ'
      : hud.mainLabel;

  const canWalk = hud.inHouse || hud.inShop || hud.isSwimming || hud.phase === 'idle';
  const activeChumCount = save.inv[hud.activeChum] || 0;

  return (
    <div
      data-testid="mobile-controls"
      className="fixed inset-x-0 bottom-0 z-10 pointer-events-none px-3 pb-4 flex items-end justify-between gap-2"
    >
      {/* Left Virtual Analog Thumbstick + Sprint Toggle */}
      <div className="pointer-events-auto flex flex-col items-start gap-2">
        {canWalk && (
          <div className="flex items-end gap-2.5">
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

            <button
              type="button"
              data-testid="mobile-sprint-btn"
              aria-pressed={sprintOn}
              aria-label={sprintOn ? 'Выключить бег' : 'Включить бег'}
              onPointerDown={(e) => {
                e.stopPropagation();
                toggleSprint();
              }}
              className={`w-13 h-13 mb-1 rounded-2xl border-2 shadow-xl flex flex-col items-center justify-center gap-0.5 touch-none select-none transition-all active:scale-95 cursor-pointer ${
                sprintOn
                  ? 'bg-emerald-400 border-white text-slate-950 shadow-[0_0_16px_rgba(52,211,153,0.65)]'
                  : 'bg-[#091420]/85 border-white/25 text-slate-200'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 fill-current"
                aria-hidden="true"
              >
                <circle cx="13.5" cy="4.5" r="2" />
                <path d="M13.5 7.5c-1.1 0-2.2.5-3 1.4L7.7 12l1.6 1.2 2.1-2.2 1.1 2.2-3.4 4.1-3.3-.6-.4 2 4.3.8c.5.1 1-.1 1.3-.5l2.4-2.9 1.7 1.8v4.1h2v-4.8c0-.5-.2-1-.6-1.4l-1.9-2 1.2-2.6 1.8 1.5c.3.3.8.4 1.2.4H21v-2h-2.5l-2.3-2.1c-.7-.6-1.7-1.4-2.7-1.4z" />
              </svg>
              <span className="text-[10px] font-extrabold leading-none">
                {hud.isSwimming ? 'Грести' : 'Бег'}
              </span>
            </button>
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

        {hud.isSwimming ? (
          <>
            <button
              type="button"
              data-testid="mobile-swim-exit-btn"
              onClick={onToggleSwim}
              className="h-11 px-3.5 rounded-2xl bg-amber-400 text-slate-950 border-2 border-white text-xs font-extrabold shadow-xl cursor-pointer active:scale-95"
            >
              🏖️ На берег
            </button>
            <button
              type="button"
              data-testid="mobile-dive-btn"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onSetDive(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onSetDive(false);
              }}
              onPointerCancel={() => onSetDive(false)}
              className={`w-24 h-24 rounded-full border-2 border-white/60 font-display font-extrabold text-sm shadow-2xl touch-none select-none transition-transform active:scale-95 ${
                hud.isDiving ? 'bg-cyan-300 text-slate-950' : 'bg-teal-400 text-slate-950'
              }`}
            >
              {hud.isDiving ? 'ВСПЛЫТЬ' : '🫧 НЫРЯТЬ'}
            </button>
          </>
        ) : (
          !hud.inHouse &&
          !hud.inShop && (
            <>
              <div className="flex items-center gap-2">
                {hud.canSwimToggle && hud.phase === 'idle' && (
                  <button
                    type="button"
                    data-testid="mobile-swim-enter-btn"
                    onClick={onToggleSwim}
                    className="h-11 px-3 rounded-2xl bg-cyan-500/35 border border-cyan-300/65 text-cyan-100 text-xs font-extrabold shadow-lg cursor-pointer active:scale-95"
                  >
                    🏊 Плыть
                  </button>
                )}

                {(hud.phase === 'idle' || hud.phase === 'wait') && (
                  <button
                    type="button"
                    onClick={onUseChum}
                    aria-label="Бросить прикормку"
                    className="h-11 px-3 rounded-2xl bg-[#1b2416]/90 border border-amber-300/45 text-amber-200 text-xs font-extrabold shadow-lg cursor-pointer active:scale-95 tabular-nums"
                  >
                    🌾 {activeChumCount}
                  </button>
                )}

                {hud.phase === 'wait' && (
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
            </>
          )
        )}
      </div>
    </div>
  );
};
