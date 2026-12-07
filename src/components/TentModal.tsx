import React from 'react';
import type { HudSnapshot, SaveState } from '../game/types';

interface TentModalProps {
  save: SaveState;
  hud: HudSnapshot;
  onTentRest: (mode: 'nap' | 'sleep' | 'warm' | 'quiet') => void;
  onCookFish: () => void;
  onClose: () => void;
}

export const TentModal: React.FC<TentModalProps> = ({
  save,
  hud,
  onTentRest,
  onCookFish,
  onClose,
}) => {
  const hourStr = `${String(Math.floor(hud.hour)).padStart(2, '0')}:${String(
    Math.floor((hud.hour % 1) * 60)
  ).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-30 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        data-testid="tent-modal"
        className="w-full max-w-md rounded-2xl bg-[#101e2b] border border-emerald-300/25 p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-extrabold text-white">
              ⛺ Палатка на берегу
            </h2>
            <p className="text-xs text-slate-400">
              Полевой лагерь у костра · сейчас {hourStr}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
          >
            Закрыть
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/5 border border-white/10 p-3 text-xs font-bold tabular-nums">
          <div className="text-violet-300">😴 Бодрость: {Math.round(save.energy)}%</div>
          <div className="text-amber-300">🍔 Сытость: {Math.round(save.hunger)}%</div>
          <div className="text-sky-300">💧 Жажда: {Math.round(save.thirst)}%</div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            data-tent-action="nap"
            onClick={() => {
              onTentRest('nap');
              onClose();
            }}
            className="w-full flex items-center justify-between gap-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 px-3.5 py-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-sm font-extrabold text-white">⛺ Короткий привал (+2 ч)</div>
              <div className="text-xs text-slate-300">Вздремнуть в спальнике на свежем воздухе</div>
            </div>
            <span className="text-xs font-extrabold text-emerald-300 shrink-0">+45% сил</span>
          </button>

          <button
            type="button"
            data-tent-action="sleep"
            onClick={() => {
              onTentRest('sleep');
              onClose();
            }}
            className="w-full flex items-center justify-between gap-3 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/45 px-3.5 py-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-sm font-extrabold text-white">🌙 Сон до рассвета (07:12)</div>
              <div className="text-xs text-slate-300">Проснуться к утреннему жору рыбы</div>
            </div>
            <span className="text-xs font-extrabold text-indigo-300 shrink-0">100% сил</span>
          </button>

          <button
            type="button"
            data-tent-action="warm"
            onClick={() => onTentRest('warm')}
            className="w-full flex items-center justify-between gap-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 px-3.5 py-2.5 text-left cursor-pointer"
          >
            <div>
              <div className="text-sm font-extrabold text-white">🔥 Погреться у костра</div>
              <div className="text-xs text-slate-300">Кружка горячего чая из котелка</div>
            </div>
            <span className="text-xs font-extrabold text-amber-300 shrink-0">+20% сил</span>
          </button>

          <button
            type="button"
            data-tent-action="cook"
            disabled={save.fishBag.length === 0}
            onClick={onCookFish}
            className={`w-full flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left ${
              save.fishBag.length > 0
                ? 'bg-orange-500/20 hover:bg-orange-500/30 border-orange-400/45 cursor-pointer'
                : 'bg-white/5 border-white/10 opacity-55 cursor-default'
            }`}
          >
            <div>
              <div className="text-sm font-extrabold text-white">🐟 Пожарить улов на углях</div>
              <div className="text-xs text-slate-300">
                1 рыба из садка → жареная рыба (+58 сытость, реген сил)
              </div>
            </div>
            <span className="text-xs font-extrabold text-orange-300 shrink-0 tabular-nums">
              {save.fishBag.length > 0 ? `В садке: ${save.fishBag.length}` : 'Пусто'}
            </span>
          </button>

          <button
            type="button"
            data-tent-action="quiet"
            onClick={() => {
              onTentRest('quiet');
              onClose();
            }}
            className="w-full flex items-center justify-between gap-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 px-3.5 py-2.5 text-left cursor-pointer"
          >
            <div>
              <div className="text-sm font-extrabold text-white">🤫 Успокоить воду и шум</div>
              <div className="text-xs text-slate-300">
                Посидеть тихо, чтобы рыба вернулась к пирсу
              </div>
            </div>
            <span className="text-xs font-bold text-sky-300 shrink-0 tabular-nums">
              Шум: {Math.round(hud.noiseLevel * 100)}%
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
