import React from 'react';
import { LOCATIONS, SEASONS, TIPS } from '../game/data';
import type { ControlMode, GfxQuality, GraphicsPreset, SaveState } from '../game/types';

interface TitleOverlayProps {
  save: SaveState;
  onSelectLocation: (idx: number) => void;
  onSelectSeason: (idx: number) => void;
  onSelectGfxMode: (mode: GraphicsPreset) => void;
  onSelectGfxQuality: (quality: GfxQuality) => void;
  onToggleGodRays: () => void;
  onSelectControlMode: (mode: ControlMode) => void;
  onStart: () => void;
}

const GFX_PRESETS: Array<{ id: GraphicsPreset; label: string; desc: string }> = [
  { id: 'rt', label: '✨ RT MAX', desc: 'Отражения + тени' },
  { id: 'pt', label: '☀️ PT GI', desc: 'Bounce-свет + глубина' },
  { id: 'off', label: 'Базовая', desc: 'Макс. FPS' },
];

const PC_QUALITIES: Array<{ id: GfxQuality; label: string }> = [
  { id: 'low', label: 'Низкая' },
  { id: 'medium', label: 'Средняя' },
  { id: 'high', label: 'Высокая' },
  { id: 'ultra', label: 'Ультра' },
  { id: 'max', label: 'Макс.' },
];

const CONTROL_MODES: Array<{ id: ControlMode; label: string }> = [
  { id: 'auto', label: '⚙️ Авто' },
  { id: 'mobile', label: '📱 Телефон' },
  { id: 'pc', label: '🖥️ ПК' },
];

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  save,
  onSelectLocation,
  onSelectSeason,
  onSelectGfxMode,
  onSelectGfxQuality,
  onToggleGodRays,
  onSelectControlMode,
  onStart,
}) => {
  const tip = TIPS[save.season % TIPS.length];

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-8 pointer-events-none overflow-y-auto"
      style={{
        background:
          'linear-gradient(90deg, rgba(6,14,24,0.86) 0%, rgba(6,14,24,0.48) 46%, rgba(6,14,24,0.08) 100%)',
      }}
    >
      <div className="max-w-md w-full pointer-events-auto my-auto space-y-2.5 sm:space-y-3">
        <div className="flex items-center gap-3">
          <svg
            width="44"
            height="44"
            viewBox="0 0 64 64"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <circle cx="32" cy="32" r="30" fill="#0d2336" stroke="#4ce0ff" strokeWidth="2.5" />
            <path
              d="M14 33C21 20 38 18 52 29C55 31.5 55 34.5 52 37C38 48 21 46 14 33Z"
              fill="#58d5f7"
            />
            <path d="M16 33L7 22L10 33L7 44L16 33Z" fill="#2c92c4" />
            <circle cx="44" cy="30.5" r="2.6" fill="#06121d" />
            <circle cx="44.8" cy="29.8" r="0.9" fill="#ffffff" />
          </svg>
          <div>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-none">
              РЫБАЛКА 3D
            </h1>
            <p className="text-xs text-sky-200/85 mt-1">
              PBR-текстуры · Динамическое небо и вода · 1/3 Лицо
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-white/15 bg-[#091420]/92 p-3.5 sm:p-4 flex flex-col gap-2.5 shadow-2xl max-h-[82vh]">
          <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>Выбор водоёма</span>
              <span className="text-amber-300 font-bold tabular-nums">💰 {save.money} ₽</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {LOCATIONS.map((loc, idx) => {
                const unlocked = save.lic.includes(idx);
                const active = save.loc === idx;
                return (
                  <button
                    key={loc.n}
                    type="button"
                    onClick={() => onSelectLocation(idx)}
                    className={`flex items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-left transition-colors border cursor-pointer ${
                      active
                        ? 'bg-sky-400/20 border-sky-400 text-white'
                        : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold truncate">{loc.n}</div>
                      <div className="text-[11px] text-slate-400 truncate">{loc.d}</div>
                    </div>
                    <span className="text-xs font-semibold shrink-0 tabular-nums text-amber-300">
                      {active ? 'Выбрано' : unlocked ? 'Открыто' : `🎫 ${loc.lic} ₽`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-0.5">
              <div className="text-xs font-semibold text-slate-300 mb-1">Время года</div>
              <div className="grid grid-cols-4 gap-1.5">
                {SEASONS.map((s, idx) => (
                  <button
                    key={s.n}
                    type="button"
                    onClick={() => onSelectSeason(idx)}
                    className={`rounded-lg py-1.5 px-1 text-xs font-bold border transition-colors cursor-pointer ${
                      save.season === idx
                        ? 'bg-sky-400 text-slate-950 border-sky-300'
                        : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {s.e} {s.n}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-0.5">
              <div className="text-xs font-semibold text-slate-300 mb-1">Графика и лучи</div>
              <div className="grid grid-cols-3 gap-1.5">
                {GFX_PRESETS.map((p) => {
                  const active = save.gfxMode === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectGfxMode(p.id)}
                      className={`rounded-lg py-1.5 px-2 text-left border transition-colors cursor-pointer ${
                        active
                          ? p.id === 'pt'
                            ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                            : 'bg-sky-400/20 border-sky-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="text-xs font-extrabold leading-tight">{p.label}</div>
                      <div className="text-[10px] text-slate-400 truncate">{p.desc}</div>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-3 gap-1.5 mt-1.5">
                {PC_QUALITIES.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onSelectGfxQuality(q.id)}
                    className={`rounded-lg py-1 px-1.5 text-[11px] font-bold border cursor-pointer ${
                      save.gfxQuality === q.id
                        ? 'bg-emerald-400/20 border-emerald-400 text-emerald-100'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onToggleGodRays}
                  className={`rounded-lg py-1 px-1.5 text-[11px] font-bold border cursor-pointer ${
                    save.godRays
                      ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  ☀️ Лучи
                </button>
              </div>
            </div>

            <div className="pt-0.5">
              <div className="text-xs font-semibold text-slate-300 mb-1">Управление</div>
              <div className="grid grid-cols-3 gap-1.5">
                {CONTROL_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectControlMode(m.id)}
                    className={`rounded-lg py-1.5 px-2 text-xs font-bold border cursor-pointer ${
                      save.controlMode === m.id
                        ? 'bg-sky-400/25 border-sky-400 text-white'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="shrink-0 w-full rounded-xl bg-sky-400 hover:bg-sky-300 active:scale-[0.99] text-slate-950 font-display font-extrabold text-base py-3 shadow-lg transition-all cursor-pointer"
          >
            Начать рыбалку
          </button>
        </div>

        <p className="text-xs text-slate-300/85 leading-relaxed max-w-sm hidden sm:block">
          {tip}
        </p>
      </div>

      <div className="text-xs text-slate-300/75 pointer-events-none hidden sm:block">
        WASD — ходьба по миру и дому · Мышь — обзор 360° · V — 1/3 лицо · E — действие · Пробел — заброс и подмотка
      </div>
    </div>
  );
};
