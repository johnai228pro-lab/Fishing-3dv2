import React, { useState } from 'react';
import { FOODS, LOCATIONS, QUESTS, WEATHER_MODES } from '../game/data';
import { getComboMultiplier, getLevel } from '../game/rules';
import type { FoodId, GraphicsPreset, HudSnapshot, SaveState } from '../game/types';
import { MobileControls } from './MobileControls';

interface GameHudProps {
  save: SaveState;
  hud: HudSnapshot;
  isMobileScheme: boolean;
  onSelectGfxMode: (mode: GraphicsPreset) => void;
  onOpenGraphics: () => void;
  onOpenControls: () => void;
  onToggleCamera: () => void;
  onToggleSound: () => void;
  onCycleWeather: () => void;
  onSkipTime: () => void;
  onOpenMap: () => void;
  onOpenShop: () => void;
  onOpenHouse: () => void;
  onOpenTent: () => void;
  onOpenCollection: () => void;
  onOpenPhone: () => void;
  onOpenBag: () => void;
  onCastPress: () => void;
  onCastRelease: () => void;
  onUseChum: () => void;
  onTwitchLure: () => void;
  onSuppressSneeze: () => void;
  onLeanRod: (dir: -1 | 0 | 1) => void;
  onSwatMosquito: () => void;
  onMoveStick: (x: number, y: number, sprint: boolean) => void;
  onInteract: () => void;
  onEatFood: (id: FoodId) => void;
  onToggleSwim: () => void;
  onSetDive: (active: boolean) => void;
}

const QUICK_CONSUMABLES: FoodId[] = ['water', 'tea', 'bread', 'grilledFish', 'stew', 'burger'];

export const GameHud: React.FC<GameHudProps> = ({
  save,
  hud,
  isMobileScheme,
  onSelectGfxMode,
  onOpenGraphics,
  onOpenControls,
  onToggleCamera,
  onToggleSound,
  onCycleWeather,
  onSkipTime,
  onOpenMap,
  onOpenShop,
  onOpenHouse,
  onOpenTent,
  onOpenCollection,
  onOpenPhone,
  onOpenBag,
  onCastPress,
  onCastRelease,
  onUseChum,
  onTwitchLure,
  onSuppressSneeze,
  onLeanRod,
  onSwatMosquito,
  onMoveStick,
  onInteract,
  onEatFood,
  onToggleSwim,
  onSetDive,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (hud.inspectFish) return null;

  const hourStr = `${String(Math.floor(hud.hour)).padStart(2, '0')}:${String(
    Math.floor((hud.hour % 1) * 60)
  ).padStart(2, '0')}`;
  const weather = WEATHER_MODES[hud.weatherIdx] ?? WEATHER_MODES[0];
  const quest = QUESTS[save.questIdx % QUESTS.length];
  const comboMul = getComboMultiplier(save.streak);
  const currentLoc = LOCATIONS[save.loc] ?? LOCATIONS[0];
  const qualityTag =
    save.gfxQuality === 'max'
      ? 'Макс.'
      : save.gfxQuality === 'ultra'
      ? 'Ультра'
      : save.gfxQuality === 'high'
      ? 'Высок.'
      : save.gfxQuality === 'custom'
      ? 'Своя'
      : save.gfxQuality === 'low'
      ? 'Низк.'
      : 'Средн.';

  const fightPrompt =
    hud.fightStage === 'jump'
      ? '💥 СВЕЧА! Отпусти подмотку!'
      : hud.fishPullDir === -1
      ? '⚡ Рывок влево — отводи [D] ➡️'
      : hud.fishPullDir === 1
      ? '⬅️ Отводи [A] — рывок вправо ⚡'
      : `✅ Передышка — ТЯНИ! · ${Math.max(0, hud.lineDistance).toFixed(1)} м`;

  const mainBtnText =
    hud.phase === 'fight'
      ? hud.fightStage === 'jump'
        ? 'СВЕЧА — ЖДИ!'
        : 'ТЯНУТЬ'
      : hud.mainLabel;

  const gfxButtons: Array<{ id: GraphicsPreset; label: string }> = [
    { id: 'rt', label: '✨ RT' },
    { id: 'pt', label: '☀️ PT' },
    { id: 'off', label: 'Баз.' },
  ];

  const runDrawerAction = (fn: () => void) => {
    setMobileMenuOpen(false);
    fn();
  };

  return (
    <>
      {/* Mobile Compact Top Bar (< sm: strictly <=12% viewport height) */}
      <div className="sm:hidden fixed inset-x-0 top-0 z-10 p-2 flex flex-col gap-1 pointer-events-none">
        <div className="flex items-center justify-between gap-1 pointer-events-auto">
          <div className="flex items-center gap-1 min-w-0">
            <div className="rounded-xl bg-[#091420]/90 border border-white/15 px-2 py-1 text-[11px] font-bold tabular-nums shadow-lg whitespace-nowrap">
              💰 {save.money} ₽ · ур.{getLevel(save.xp)}
            </div>
            <div className="rounded-xl bg-[#091420]/90 border border-white/15 px-2 py-1 text-[11px] font-bold tabular-nums shadow-lg">
              {hourStr}
            </div>
            <button
              type="button"
              data-testid="mobile-gfx-pill"
              onClick={onOpenGraphics}
              className="rounded-xl bg-[#091420]/90 border border-white/15 px-2 py-1 text-[11px] font-extrabold text-sky-200 cursor-pointer whitespace-nowrap"
            >
              {save.gfxMode === 'pt' ? '☀️ PT' : save.gfxMode === 'rt' ? '✨ RT' : 'Баз.'} · {qualityTag}
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!hud.inShop && (
              <button
                type="button"
                data-testid="mobile-camera-btn"
                onClick={onToggleCamera}
                aria-label="Переключить камеру 1 или 3 лицо"
                className="rounded-xl bg-[#091420]/90 border border-white/15 px-2.5 py-1 min-h-[34px] text-xs font-bold cursor-pointer"
              >
                {hud.cameraView === 'third' ? '👤' : '👁️'}
              </button>
            )}
            <button
              type="button"
              data-testid="mobile-menu-btn"
              aria-expanded={mobileMenuOpen}
              aria-label="Меню игры"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className={`rounded-xl border px-2.5 py-1 min-h-[34px] text-xs font-extrabold cursor-pointer ${
                mobileMenuOpen
                  ? 'bg-sky-400 text-slate-950 border-sky-300'
                  : 'bg-[#091420]/90 text-white border-white/15'
              }`}
            >
              {mobileMenuOpen ? '✕' : '☰'}
            </button>
          </div>
        </div>

        {!hud.inShop && !hud.inHouse && (
          <div className="flex flex-col gap-1 pointer-events-auto">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onOpenBag}
                aria-label="Припасы и состояние"
                className={`flex items-center gap-1.5 rounded-lg bg-[#091420]/90 border px-2 py-0.5 text-[10px] font-bold shrink-0 cursor-pointer tabular-nums ${
                  hud.tiredDebuff ? 'border-rose-400/80' : 'border-white/15'
                }`}
              >
                <span className={save.hunger < 25 ? 'text-rose-400' : 'text-amber-300'}>
                  🍔{Math.round(save.hunger)}%
                </span>
                <span className={save.thirst < 25 ? 'text-rose-400' : 'text-sky-300'}>
                  💧{Math.round(save.thirst)}%
                </span>
                <span className={save.energy < 25 ? 'text-rose-400' : 'text-violet-300'}>
                  😴{Math.round(save.energy)}%
                </span>
                {hud.staminaRegenBoost > 0 && (
                  <span className="text-emerald-300">⚡{Math.ceil(hud.staminaRegenBoost)}с</span>
                )}
              </button>
              <div className="text-[10px] font-semibold text-amber-200 truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] tabular-nums">
                🧺{hud.fishBagCount}/{hud.fishBagMax} · 🎯 {Math.min(save.questProg, quest.need)}/{quest.need}
                {hud.isSwimming ? ` · 🫧${Math.round(hud.oxygen)}%` : ''}
              </div>
            </div>
            {(hud.tiredDebuff || hud.isSwimming) && (
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold">
                {hud.tiredDebuff && (
                  <span className="rounded-md bg-rose-500/90 text-white px-2 py-0.5">
                    ⚠️ Усталость: поешь или попей!
                  </span>
                )}
                {hud.isSwimming && (
                  <span className="rounded-md bg-cyan-500/85 text-slate-950 px-2 py-0.5 tabular-nums">
                    🫧 Кислород {Math.round(hud.oxygen)}%
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {mobileMenuOpen && (
          <div
            data-testid="mobile-menu-drawer"
            className="pointer-events-auto rounded-2xl bg-[#0a1624]/96 border border-white/15 p-2 shadow-2xl grid grid-cols-4 gap-1.5"
          >
            <button
              type="button"
              data-testid="mobile-open-gfx-btn"
              onClick={() => runDrawerAction(onOpenGraphics)}
              className="rounded-xl bg-white/8 border border-white/10 py-2 px-1 min-h-[42px] text-[11px] font-bold text-white cursor-pointer"
            >
              ⚙️ Графика
            </button>
            <button
              type="button"
              onClick={() => runDrawerAction(onOpenControls)}
              className="rounded-xl bg-white/8 border border-white/10 py-2 px-1 min-h-[42px] text-[11px] font-bold text-white cursor-pointer"
            >
              🎮 Управл.
            </button>
            <button
              type="button"
              onClick={() => runDrawerAction(onCycleWeather)}
              className="rounded-xl bg-white/8 border border-white/10 py-2 px-1 min-h-[42px] text-[11px] font-bold text-white cursor-pointer truncate"
            >
              {weather.icon} Погода
            </button>
            <button
              type="button"
              onClick={() => runDrawerAction(onSkipTime)}
              className="rounded-xl bg-white/8 border border-white/10 py-2 px-1 min-h-[42px] text-[11px] font-bold text-white cursor-pointer"
            >
              ⏩ +3ч
            </button>
            <button
              type="button"
              onClick={() => runDrawerAction(onOpenMap)}
              className="rounded-xl bg-white/8 border border-white/10 py-2 px-1 min-h-[42px] text-[11px] font-bold text-white cursor-pointer"
            >
              🗺️ Водоём
            </button>
            <button
              type="button"
              data-testid="mobile-open-shop-btn"
              onClick={() => runDrawerAction(onOpenShop)}
              className="rounded-xl bg-amber-400/20 border border-amber-300/40 py-2 px-1 min-h-[42px] text-[11px] font-bold text-amber-100 cursor-pointer"
            >
              🛒 Лавка
            </button>
            <button
              type="button"
              data-testid="mobile-open-house-btn"
              onClick={() => runDrawerAction(onOpenHouse)}
              className="rounded-xl bg-sky-400/20 border border-sky-300/40 py-2 px-1 min-h-[42px] text-[11px] font-bold text-sky-100 cursor-pointer"
            >
              🏠 Дом
            </button>
            <button
              type="button"
              onClick={() => runDrawerAction(onOpenTent)}
              className="rounded-xl bg-emerald-500/20 border border-emerald-400/40 py-2 px-1 min-h-[42px] text-[11px] font-bold text-emerald-100 cursor-pointer"
            >
              ⛺ Привал
            </button>
            <button
              type="button"
              onClick={() => runDrawerAction(onOpenCollection)}
              className="rounded-xl bg-white/8 border border-white/10 py-2 px-1 min-h-[42px] text-[11px] font-bold text-white cursor-pointer"
            >
              🏆 Улов
            </button>
            <button
              type="button"
              onClick={() => runDrawerAction(onOpenPhone)}
              className="rounded-xl bg-white/8 border border-white/10 py-2 px-1 min-h-[42px] text-[11px] font-bold text-white cursor-pointer"
            >
              📱 Тел.
            </button>
            <button
              type="button"
              onClick={() => runDrawerAction(onOpenBag)}
              className="rounded-xl bg-white/8 border border-white/10 py-2 px-1 min-h-[42px] text-[11px] font-bold text-white cursor-pointer"
            >
              🎒 Сумка
            </button>
            <button
              type="button"
              onClick={() => runDrawerAction(onToggleSound)}
              className="rounded-xl bg-white/8 border border-white/10 py-2 px-1 min-h-[42px] text-[11px] font-bold text-white cursor-pointer"
            >
              {save.sound ? '🔊 Звук' : '🔇 Тихо'}
            </button>
          </div>
        )}
      </div>

      {/* Desktop Top Perimeter HUD (>= sm) */}
      <div className="hidden sm:flex fixed inset-x-0 top-0 z-10 p-3.5 flex-wrap items-start justify-between gap-2 pointer-events-none">
        {/* Top-Left Cluster */}
        <div className="flex flex-col gap-1.5 pointer-events-auto max-w-full">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="rounded-xl bg-[#091420]/90 border border-white/15 px-3 py-1.5 text-sm font-bold tabular-nums shadow-lg">
              💰 {save.money} ₽ <span className="text-slate-400 mx-1">·</span> ур. {getLevel(save.xp)}
            </div>
            <div className="rounded-xl bg-[#091420]/90 border border-white/15 px-3 py-1.5 text-sm font-bold tabular-nums shadow-lg">
              {hourStr}
            </div>

            {/* RT / PT / Basic Segmented Switcher */}
            <div
              role="group"
              aria-label="Пресет графики RT и PT"
              className="flex items-center rounded-xl bg-[#091420]/90 border border-white/15 p-0.5 shadow-lg"
            >
              {gfxButtons.map((g) => {
                const active = save.gfxMode === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    data-gfx={g.id}
                    onClick={() => onSelectGfxMode(g.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition-colors cursor-pointer ${
                      active
                        ? g.id === 'pt'
                          ? 'bg-amber-400 text-slate-950'
                          : g.id === 'rt'
                          ? 'bg-sky-400 text-slate-950'
                          : 'bg-slate-300 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="open-gfx-btn"
              onClick={onOpenGraphics}
              aria-label="Настройки графики"
              title="Настройки графики"
              className="rounded-xl bg-[#091420]/90 border border-white/15 px-2.5 py-1.5 text-xs font-bold hover:border-white/30 cursor-pointer"
            >
              ⚙️
            </button>

            <button
              type="button"
              data-testid="open-controls-btn"
              onClick={onOpenControls}
              aria-label="Вкладка управления Телефон и ПК"
              title="Управление: Телефон / ПК"
              className="rounded-xl bg-[#091420]/90 border border-white/15 px-2.5 py-1.5 text-xs font-bold hover:border-white/30 cursor-pointer"
            >
              🎮
            </button>

            {!hud.inShop && (
              <button
                type="button"
                data-testid="toggle-camera-btn"
                onClick={onToggleCamera}
                aria-label="Переключить камеру 1 или 3 лицо"
                title="Камера 1-е / 3-е лицо [V]"
                className="rounded-xl bg-[#091420]/90 border border-white/15 px-2.5 py-1.5 text-xs font-bold hover:border-white/30 cursor-pointer"
              >
                {hud.cameraView === 'third' ? '👤' : '👁️'}
                <span className="ml-1">
                  {hud.cameraView === 'third' ? '3-е лицо' : '1-е лицо'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleSound}
              aria-label={save.sound ? 'Выключить звук' : 'Включить звук'}
              className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                save.sound
                  ? 'bg-sky-400/20 border-sky-400/60 text-white'
                  : 'bg-[#091420]/90 border-white/15 text-slate-400'
              }`}
            >
              {save.sound ? '🔊' : '🔇'}
            </button>
          </div>

          {!hud.inShop && !hud.inHouse && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenBag}
                  aria-label="Открыть припасы и состояние рыбака"
                  className={`flex items-center gap-2.5 rounded-xl bg-[#091420]/90 border px-3 py-1.5 w-fit cursor-pointer hover:border-white/30 tabular-nums ${
                    hud.tiredDebuff ? 'border-rose-400/80' : 'border-white/15'
                  }`}
                >
                  <span className={`flex items-center gap-1 text-xs font-bold ${save.hunger < 25 ? 'text-rose-400' : 'text-amber-300'}`}>
                    🍔
                    <span className="w-10 h-1.5 rounded bg-white/15 overflow-hidden block">
                      <span className="block h-full bg-amber-400" style={{ width: `${Math.round(save.hunger)}%` }} />
                    </span>
                    <span className="text-[11px]">{Math.round(save.hunger)}%</span>
                  </span>
                  <span className={`flex items-center gap-1 text-xs font-bold ${save.thirst < 25 ? 'text-rose-400' : 'text-sky-300'}`}>
                    💧
                    <span className="w-10 h-1.5 rounded bg-white/15 overflow-hidden block">
                      <span className="block h-full bg-sky-400" style={{ width: `${Math.round(save.thirst)}%` }} />
                    </span>
                    <span className="text-[11px]">{Math.round(save.thirst)}%</span>
                  </span>
                  <span className={`flex items-center gap-1 text-xs font-bold ${save.energy < 25 ? 'text-rose-400' : 'text-violet-300'}`}>
                    😴
                    <span className="w-10 h-1.5 rounded bg-white/15 overflow-hidden block">
                      <span className="block h-full bg-violet-400" style={{ width: `${Math.round(save.energy)}%` }} />
                    </span>
                    <span className="text-[11px]">{Math.round(save.energy)}%</span>
                  </span>
                </button>

                <span className="rounded-xl bg-[#091420]/90 border border-emerald-400/35 px-2.5 py-1 text-[11px] font-extrabold text-emerald-200 tabular-nums">
                  🧺 {hud.fishBagCount}/{hud.fishBagMax} · ~{hud.fishBagTotalValue} ₽
                </span>

                <span className="hidden md:inline-block rounded-xl bg-[#091420]/85 border border-white/12 px-2.5 py-1 text-[11px] font-bold text-sky-200">
                  📍 {currentLoc.n}
                </span>

                {save.sonar > 0 && (
                  <span className="hidden lg:inline-block rounded-xl bg-[#091420]/85 border border-cyan-400/30 px-2.5 py-1 text-[11px] font-bold text-cyan-200 tabular-nums">
                    📡 {hud.depthMeters.toFixed(1)} м{save.sonar >= 2 ? ` · Трофей ${Math.round(hud.bigFishChance * 100)}%` : ''}
                  </span>
                )}
              </div>

              {/* Quick Food & Drink Bar + Status Alerts */}
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_CONSUMABLES.filter((id) => (save.inv[id] || 0) > 0)
                  .slice(0, 4)
                  .map((id) => {
                    const item = FOODS[id];
                    const icon = item.n.split(' ')[0];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onEatFood(id)}
                        title={`${item.n} (${item.d})`}
                        className="rounded-lg bg-[#091420]/88 hover:bg-[#13263a] border border-white/15 px-2 py-1 text-[11px] font-bold text-slate-100 cursor-pointer tabular-nums"
                      >
                        {icon} {save.inv[id]}
                      </button>
                    );
                  })}

                {hud.staminaRegenBoost > 0 && (
                  <span className="rounded-lg bg-emerald-500/20 border border-emerald-400/45 px-2 py-0.5 text-[11px] font-extrabold text-emerald-200 tabular-nums">
                    ⚡ Реген +{Math.ceil(hud.staminaRegenBoost)}с
                  </span>
                )}

                {hud.tiredDebuff && (
                  <span className="rounded-lg bg-rose-500/85 border border-rose-300 px-2 py-0.5 text-[11px] font-extrabold text-white">
                    ⚠️ Голод/жажда &lt;25% — усталость!
                  </span>
                )}

                {hud.isSwimming && (
                  <span className="rounded-lg bg-cyan-500/85 border border-cyan-200 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950 tabular-nums">
                    🫧 Кислород: {Math.round(hud.oxygen)}%
                  </span>
                )}
              </div>

              <div className="text-xs font-semibold text-amber-200/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] px-1 max-w-[92vw] truncate">
                🎯 {quest.t} ({Math.min(save.questProg, quest.need)}/{quest.need}) · +{quest.rew} ₽
                {save.streak >= 2 && (
                  <span className="ml-2 text-orange-300 font-bold">
                    · 🔥 x{comboMul.toFixed(1)}
                  </span>
                )}
              </div>

              {hud.noiseLevel > 0.22 && (
                <div className="rounded-xl bg-[#161318]/92 border border-rose-400/45 px-2.5 py-1 text-[11px] font-bold text-rose-200 w-fit tabular-nums">
                  🤫 Шум: {Math.round(hud.noiseLevel * 100)}%
                </div>
              )}
            </>
          )}
        </div>

        {/* Top-Right Cluster */}
        {!hud.inShop && !hud.inHouse && (
          <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              data-testid="cycle-weather-btn"
              onClick={onCycleWeather}
              aria-label={`Сменить погоду, сейчас ${weather.name}`}
              title={`Погода: ${weather.name}`}
              className="rounded-xl bg-[#091420]/90 border border-white/15 px-3 py-1.5 text-xs font-bold hover:border-white/30 cursor-pointer"
            >
              {weather.icon}
              <span className="ml-1">{weather.name}</span>
            </button>
            <button
              type="button"
              data-testid="skip-time-btn"
              onClick={onSkipTime}
              aria-label="Перемотать время на 3 часа"
              title="Перемотать +3 часа"
              className="rounded-xl bg-[#091420]/90 border border-white/15 px-2.5 py-1.5 text-xs font-bold hover:border-white/30 cursor-pointer"
            >
              ⏩ +3ч
            </button>
            <button
              type="button"
              data-testid="open-map-btn"
              onClick={onOpenMap}
              aria-label="Локации и сезоны"
              className="rounded-xl bg-[#091420]/90 border border-white/15 px-3 py-1.5 text-xs font-bold hover:border-white/30 cursor-pointer"
            >
              🗺️<span className="ml-1">Водоёмы</span>
            </button>
            <button
              type="button"
              data-testid="open-shop-btn"
              onClick={onOpenShop}
              aria-label="Открыть магазин снастей"
              className="rounded-xl bg-amber-400/20 border border-amber-300/50 text-amber-100 px-3 py-1.5 text-xs font-bold hover:bg-amber-400/30 cursor-pointer"
            >
              🛒<span className="ml-1">Лавка</span>
            </button>
            <button
              type="button"
              data-testid="open-house-btn"
              onClick={onOpenHouse}
              aria-label="Дом рыбака"
              className="rounded-xl bg-sky-400/20 border border-sky-300/50 text-sky-100 px-3 py-1.5 text-xs font-bold hover:bg-sky-400/30 cursor-pointer"
            >
              🏠<span className="ml-1">Дом</span>
            </button>
            <button
              type="button"
              data-testid="open-tent-btn"
              onClick={onOpenTent}
              aria-label="Палатка у костра"
              title="Палатка и привал"
              className="rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 px-2.5 py-1.5 text-xs font-bold hover:bg-emerald-500/30 cursor-pointer"
            >
              ⛺
            </button>
            <button
              type="button"
              data-testid="open-col-btn"
              onClick={onOpenCollection}
              aria-label="Коллекция рыб"
              className="rounded-xl bg-[#091420]/90 border border-white/15 px-2.5 py-1.5 text-xs font-bold hover:border-white/30 cursor-pointer"
            >
              🏆
            </button>
            <button
              type="button"
              onClick={onOpenPhone}
              aria-label="Телефон"
              data-testid="open-phone-btn"
              className="rounded-xl bg-[#091420]/90 border border-white/15 px-2.5 py-1.5 text-xs font-bold hover:border-white/30 cursor-pointer"
            >
              📱{save.silentMode ? '🔕' : ''}
            </button>
            <button
              type="button"
              onClick={onOpenBag}
              aria-label="Рюкзак с припасами"
              className="rounded-xl bg-[#091420]/90 border border-white/15 px-2.5 py-1.5 text-xs font-bold hover:border-white/30 cursor-pointer"
            >
              🎒
            </button>
          </div>
        )}
      </div>

      {/* Compact FPS & GPU Performance Monitor */}
      {save.showPerfMonitor && (
        <div
          data-testid="perf-monitor-overlay"
          className="fixed right-2.5 top-[72px] sm:top-auto sm:bottom-3.5 sm:left-3.5 sm:right-auto z-10 pointer-events-none rounded-xl bg-[#07111c]/90 border border-white/15 px-2.5 py-1.5 shadow-lg font-mono text-[11px] font-bold tabular-nums flex items-center gap-2.5 text-slate-200"
        >
          <span
            className={
              hud.perfStats.fps >= 52
                ? 'text-emerald-300'
                : hud.perfStats.fps >= 36
                ? 'text-amber-300'
                : 'text-rose-400'
            }
          >
            {hud.perfStats.fps} FPS
          </span>
          <span className="text-slate-400">{hud.perfStats.frameMs.toFixed(1)} ms</span>
          <span className="text-sky-300">{hud.perfStats.drawCalls} DC</span>
          {hud.perfStats.autoDowngradeLevel > 0 && (
            <span className="text-amber-300">⚡-{hud.perfStats.autoDowngradeLevel}</span>
          )}
        </div>
      )}

      {/* Mosquito Distraction */}
      {hud.mosquitoVisible && !hud.inShop && !hud.inHouse && (
        <button
          type="button"
          onClick={onSwatMosquito}
          style={{ left: `${hud.mosquitoPos.left}%`, top: `${hud.mosquitoPos.top}%` }}
          className="fixed z-20 animate-buzz rounded-full bg-[#131d28]/95 border border-rose-400/70 px-3.5 py-2 text-xs font-bold text-white shadow-xl cursor-pointer"
        >
          🦟 Отогнать комара!
        </button>
      )}

      {/* Tension Bar during Fight */}
      {hud.phase === 'fight' && (
        <div
          className={`fixed right-3 sm:right-4 top-1/4 sm:top-1/3 h-[30vh] w-4 sm:w-5 rounded-full bg-[#091420]/92 border overflow-hidden z-10 pointer-events-none shadow-lg ${
            hud.tension > 0.84
              ? 'border-rose-400 shadow-[0_0_16px_rgba(244,63,94,0.75)]'
              : 'border-white/20'
          }`}
        >
          <div className="absolute inset-x-0 bottom-[28%] h-[56%] bg-emerald-400/25" />
          <div
            className="absolute inset-x-0 bottom-0 rounded-full transition-all duration-75"
            style={{
              height: `${Math.min(100, Math.round(hud.tension * 100))}%`,
              backgroundColor:
                hud.tension > 0.84 || hud.tension < 0.2
                  ? '#ff6b5a'
                  : '#7dff9a',
            }}
          />
        </div>
      )}

      {/* Fight Telemetry Pill: Stamina + Counter-Lean Prompt */}
      {hud.phase === 'fight' && (
        <div className="fixed left-1/2 top-28 sm:top-20 -translate-x-1/2 z-10 pointer-events-none flex flex-col items-center gap-1.5 w-[min(90vw,340px)]">
          <div
            className={`w-full rounded-xl border px-3 py-1.5 text-center shadow-lg ${
              hud.fightStage === 'jump'
                ? 'bg-rose-500/90 border-rose-300 text-white'
                : hud.tension > 0.84
                ? 'bg-[#2a0e16]/95 border-rose-400/80 text-white'
                : 'bg-[#091420]/90 border-white/15 text-white'
            }`}
          >
            <div className="text-xs font-extrabold">
              {hud.tension > 0.84 && hud.fightStage !== 'jump' ? '🔥 ОПАСНОЕ НАТЯЖЕНИЕ · ' : ''}
              {fightPrompt}
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-[11px] font-bold text-slate-300 tabular-nums">
              <span>Сила рыбы</span>
              <div className="flex-1 h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-100"
                  style={{
                    width: `${Math.round(hud.fishStamina * 100)}%`,
                    background: 'linear-gradient(90deg, #34d399, #facc15, #fb7185)',
                  }}
                />
              </div>
              {hud.fishStamina < 0.35 && (
                <span className="text-[10px] font-extrabold text-emerald-300">Устала</span>
              )}
              <span>{Math.round(hud.fishStamina * 100)}%</span>
            </div>
          </div>

          <div className="relative w-44 h-2 rounded-full bg-[#091420]/90 border border-white/15 overflow-hidden">
            <div className="absolute left-1/2 top-0 bottom-0 w-0.5 -translate-x-1/2 bg-white/35" />
            <div
              className="absolute top-0 bottom-0 w-3 -translate-x-1/2 rounded-full bg-sky-400"
              style={{ left: `${50 + hud.rodLean * 44}%` }}
            />
          </div>
        </div>
      )}

      {/* PC Bottom Action Dock & Proximity Interactables (shore, house, and walkable shop) */}
      {!isMobileScheme && (
        <div
          className={`fixed inset-x-0 ${
            hud.inHouse ? 'bottom-56' : hud.inShop ? 'bottom-56' : 'bottom-0 pb-5'
          } z-10 px-4 flex flex-col items-center gap-2 pointer-events-none`}
        >
          {hud.nearInteractable && (
            <button
              type="button"
              data-testid="interact-prompt"
              onClick={onInteract}
              className="pointer-events-auto rounded-2xl bg-amber-400 hover:bg-amber-300 border-2 border-white px-4 py-2 text-left shadow-2xl cursor-pointer flex items-center gap-3"
            >
              <span className="rounded-lg bg-slate-950 text-amber-300 px-2 py-0.5 text-xs font-extrabold">
                [E]
              </span>
              <div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-950 leading-tight">
                  {hud.nearInteractable.title}
                </div>
                <div className="text-[11px] text-slate-800 leading-tight">
                  {hud.nearInteractable.subtitle}
                </div>
              </div>
            </button>
          )}

          {!hud.inHouse && !hud.inShop && (
            hud.isSwimming ? (
              <div className="flex flex-col items-center gap-2">
                <div className="rounded-xl bg-[#091420]/92 border border-cyan-300/45 px-3.5 py-1.5 text-xs font-bold text-cyan-100 shadow-lg">
                  {hud.isDiving
                    ? '🫧 Подводное погружение · Отпусти [Space/C], чтобы всплыть'
                    : '🏊 Плавание · [WASD] плыть · [Space/C] нырнуть · [F] выйти на берег'}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onPointerDown={() => onSetDive(true)}
                    onPointerUp={() => onSetDive(false)}
                    onPointerCancel={() => onSetDive(false)}
                    className={`pointer-events-auto h-12 px-5 rounded-full font-display font-extrabold text-sm shadow-xl cursor-pointer ${
                      hud.isDiving ? 'bg-cyan-300 text-slate-950' : 'bg-teal-400 hover:bg-teal-300 text-slate-950'
                    }`}
                  >
                    🫧 Нырять [Space/C]
                  </button>
                  <button
                    type="button"
                    onClick={onToggleSwim}
                    className="pointer-events-auto h-12 px-4 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs shadow-xl cursor-pointer"
                  >
                    🏖️ На берег [F]
                  </button>
                </div>
              </div>
            ) : (
              <>
                {hud.sneezeTimer > 0 && (
                  <button
                    type="button"
                    data-testid="suppress-sneeze-btn"
                    onClick={onSuppressSneeze}
                    className="pointer-events-auto rounded-full bg-amber-400 hover:bg-amber-300 border-2 border-white px-4 py-2 text-xs sm:text-sm font-extrabold text-slate-950 shadow-2xl cursor-pointer animate-bounce"
                  >
                    🤧 ЗАДЕРЖАТЬ ЧИХ [Q] · {hud.sneezeTimer.toFixed(1)}с
                  </button>
                )}

                {hud.radarText && (hud.phase === 'wait' || hud.phase === 'nibble' || hud.phase === 'bite') && (
                  <div
                    className="rounded-xl bg-[#081622]/92 border border-sky-400/40 px-3.5 py-1.5 text-xs font-bold shadow-lg"
                    style={{ color: hud.radarColor }}
                  >
                    {hud.radarText}
                  </div>
                )}

                {hud.hint && (
                  <div
                    className={`rounded-xl border px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-center max-w-xl shadow ${
                      hud.phase === 'bite'
                        ? 'bg-rose-500/92 border-rose-300 text-white font-extrabold'
                        : hud.phase === 'nibble'
                        ? 'bg-amber-500/90 border-amber-300 text-slate-950 font-bold'
                        : 'bg-[#091420]/90 border-white/15 text-slate-100'
                    }`}
                  >
                    {!hud.isOnPier && hud.phase === 'idle'
                      ? hud.canSwimToggle
                        ? '🚶 Берег у кромки воды · Подойди к постройкам [E], нажми [F] чтобы поплавать, или вернись на пирс'
                        : '🚶 Прогулка по берегу · Подойди к лавке/дому/палатке [E] или вернись на пирс для заброса'
                      : hud.hint}
                  </div>
                )}

                {hud.phase === 'charge' && (
                  <div className="flex items-center gap-2.5">
                    <div className="w-60 sm:w-72 h-2.5 rounded-full bg-[#091420]/92 border border-white/20 overflow-hidden">
                      <div
                        className="h-full"
                        style={{
                          width: `${Math.round(hud.castPower * 100)}%`,
                          background: 'linear-gradient(90deg, #44ff88, #ffdd44, #ff5544)',
                        }}
                      />
                    </div>
                    <span className="rounded-lg bg-[#091420]/92 border border-white/15 px-2 py-0.5 text-xs font-extrabold text-sky-300 tabular-nums">
                      {hud.castPreviewDist.toFixed(0)} м
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2 w-full max-w-lg justify-center">
                  {hud.canSwimToggle && hud.phase === 'idle' && (
                    <button
                      type="button"
                      onClick={onToggleSwim}
                      className="pointer-events-auto h-13 px-3 rounded-full border border-cyan-300/55 bg-cyan-500/25 text-cyan-100 text-xs font-extrabold whitespace-nowrap shadow-lg cursor-pointer hover:bg-cyan-500/40"
                    >
                      🏊 Плыть [F]
                    </button>
                  )}

                  {(hud.phase === 'idle' || hud.phase === 'wait') && (
                    <button
                      type="button"
                      onClick={onUseChum}
                      title={`${FOODS[hud.activeChum]?.n ?? 'Прикормка'} (сменить в 🎒)`}
                      className="pointer-events-auto h-13 px-3 rounded-full border border-amber-300/45 bg-[#1b2416]/92 text-amber-200 text-xs font-extrabold whitespace-nowrap shadow-lg cursor-pointer hover:bg-[#24301c] tabular-nums"
                    >
                      🌾 {save.inv[hud.activeChum] || 0}
                    </button>
                  )}

                  {hud.phase === 'wait' && (
                    <button
                      type="button"
                      disabled={hud.twitchCooldown > 0}
                      onClick={onTwitchLure}
                      className={`pointer-events-auto h-13 px-3.5 rounded-full border text-xs font-extrabold whitespace-nowrap shadow-lg transition-colors ${
                        hud.twitchCooldown > 0
                          ? 'bg-[#0c1926]/80 border-white/10 text-slate-500 cursor-default'
                          : 'bg-sky-500/25 border-sky-300/55 text-sky-100 hover:bg-sky-500/40 cursor-pointer'
                      }`}
                    >
                      🪝 Твич {hud.twitchCooldown > 0 ? `${hud.twitchCooldown.toFixed(1)}` : '[R]'}
                    </button>
                  )}

                  {hud.phase === 'fight' && (
                    <button
                      type="button"
                      onClick={() => onLeanRod(-1)}
                      aria-label="Отвести удилище влево"
                      className="pointer-events-auto h-14 px-3.5 rounded-full border border-sky-300/45 bg-[#0a1c2e]/92 text-white text-sm font-extrabold shadow-lg cursor-pointer active:scale-95"
                    >
                      ⬅️ A
                    </button>
                  )}

                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onCastPress();
                    }}
                    onPointerUp={onCastRelease}
                    onPointerCancel={onCastRelease}
                    className={`pointer-events-auto flex-1 max-w-[230px] h-14 rounded-full font-display font-extrabold text-base sm:text-lg shadow-xl cursor-pointer transition-transform active:scale-[0.98] ${
                      hud.phase === 'bite'
                        ? 'bg-amber-300 text-slate-950'
                        : hud.phase === 'fight' && hud.fightStage === 'jump'
                        ? 'bg-rose-400 text-slate-950'
                        : !hud.isOnPier && hud.phase === 'idle'
                        ? 'bg-slate-600 text-slate-200'
                        : 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                    }`}
                  >
                    {mainBtnText}
                  </button>

                  {hud.phase === 'fight' && (
                    <button
                      type="button"
                      onClick={() => onLeanRod(1)}
                      aria-label="Отвести удилище вправо"
                      className="pointer-events-auto h-14 px-3.5 rounded-full border border-sky-300/45 bg-[#0a1c2e]/92 text-white text-sm font-extrabold shadow-lg cursor-pointer active:scale-95"
                    >
                      D ➡️
                    </button>
                  )}
                </div>
              </>
            )
          )}
        </div>
      )}

      {/* Mobile Floating Alerts + Dedicated Touch Controls (including walkable shop!) */}
      {isMobileScheme && (
        <>
          {!hud.inHouse && !hud.inShop && (
            <div className="fixed inset-x-0 bottom-36 z-10 px-4 flex flex-col items-center gap-1.5 pointer-events-none">
              {hud.sneezeTimer > 0 && (
                <button
                  type="button"
                  data-testid="suppress-sneeze-btn"
                  onClick={onSuppressSneeze}
                  className="pointer-events-auto rounded-full bg-amber-400 border-2 border-white px-4 py-2 text-xs font-extrabold text-slate-950 shadow-2xl cursor-pointer animate-bounce"
                >
                  🤧 ЗАДЕРЖАТЬ ЧИХ · {hud.sneezeTimer.toFixed(1)}с
                </button>
              )}
              {hud.radarText && (hud.phase === 'wait' || hud.phase === 'nibble' || hud.phase === 'bite') && (
                <div
                  className="rounded-xl bg-[#081622]/92 border border-sky-400/40 px-3 py-1 text-[11px] font-bold shadow-lg"
                  style={{ color: hud.radarColor }}
                >
                  {hud.radarText}
                </div>
              )}
              {hud.phase === 'charge' && (
                <div className="flex items-center gap-2">
                  <div className="w-44 h-2.5 rounded-full bg-[#091420]/92 border border-white/20 overflow-hidden">
                    <div
                      className="h-full"
                      style={{
                        width: `${Math.round(hud.castPower * 100)}%`,
                        background: 'linear-gradient(90deg, #44ff88, #ffdd44, #ff5544)',
                      }}
                    />
                  </div>
                  <span className="rounded-lg bg-[#091420]/92 border border-white/15 px-2 py-0.5 text-[11px] font-extrabold text-sky-300 tabular-nums">
                    {hud.castPreviewDist.toFixed(0)} м
                  </span>
                </div>
              )}
              {(hud.phase === 'bite' || hud.phase === 'nibble') && hud.hint && (
                <div
                  className={`rounded-xl border px-3 py-1 text-xs font-extrabold shadow ${
                    hud.phase === 'bite'
                      ? 'bg-rose-500/92 border-rose-300 text-white'
                      : 'bg-amber-500/90 border-amber-300 text-slate-950'
                  }`}
                >
                  {hud.hint}
                </div>
              )}
            </div>
          )}

          <MobileControls
            save={save}
            hud={hud}
            onMoveStick={onMoveStick}
            onCastPress={onCastPress}
            onCastRelease={onCastRelease}
            onLeanRod={onLeanRod}
            onUseChum={onUseChum}
            onTwitchLure={onTwitchLure}
            onToggleCamera={onToggleCamera}
            onInteract={onInteract}
            onToggleSwim={onToggleSwim}
            onSetDive={onSetDive}
          />
        </>
      )}
    </>
  );
};
