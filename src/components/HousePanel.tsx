import React, { useEffect, useState } from 'react';
import { HOUSE_ITEMS, HOUSE_LEVELS } from '../game/data';
import { computeHouseBonuses, getPcCooldownRemainingSec } from '../game/rules';
import type { HouseItemId, HudSnapshot, SaveState } from '../game/types';

interface HousePanelProps {
  save: SaveState;
  hud: HudSnapshot;
  expandSignal: number;
  onUpgradeHouse: () => void;
  onBuyHouseItem: (id: HouseItemId) => void;
  onUsePc: () => void;
  onCookAtHouse: () => void;
  onSleepAtHouse: () => void;
  onToggleCamera: () => void;
  onExitHouse: () => void;
}

export const HousePanel: React.FC<HousePanelProps> = ({
  save,
  hud,
  expandSignal,
  onUpgradeHouse,
  onBuyHouseItem,
  onUsePc,
  onCookAtHouse,
  onSleepAtHouse,
  onToggleCamera,
  onExitHouse,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (expandSignal > 0) setCollapsed(false);
  }, [expandSignal]);

  const pcCooldownSec = getPcCooldownRemainingSec(save.house, nowMs);

  useEffect(() => {
    if (pcCooldownSec <= 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [pcCooldownSec, save.house.pcLastUsedAt]);

  const levelDef = HOUSE_LEVELS[save.house.level] ?? HOUSE_LEVELS[0];
  const nextLevelDef = HOUSE_LEVELS[save.house.level + 1];
  const bonuses = computeHouseBonuses(save.house);

  if (collapsed) {
    return (
      <div
        data-testid="house-panel"
        className="fixed inset-x-0 top-16 z-20 px-3 sm:px-5 flex flex-wrap items-center justify-between gap-2 pointer-events-none"
      >
        <div className="rounded-xl bg-[#0e1b2a]/92 border border-white/15 px-3 py-1.5 text-xs font-bold text-slate-200 pointer-events-auto shadow-xl">
          🚶 Прогулка по дому · WASD / стик · {hud.cameraView === 'third' ? '3-е лицо' : '1-е лицо'}
        </div>
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleCamera}
            className="rounded-xl bg-[#0e1b2a]/92 hover:bg-[#172b42] border border-white/20 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer shadow-lg"
          >
            {hud.cameraView === 'third' ? '👤 3-е' : '👁️ 1-е'}
          </button>
          <button
            type="button"
            data-testid="expand-house-btn"
            onClick={() => setCollapsed(false)}
            className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold cursor-pointer shadow-lg"
          >
            🛋️ Ремонт и мебель
          </button>
          <button
            type="button"
            data-testid="exit-house-btn"
            onClick={onExitHouse}
            className="rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold cursor-pointer shadow-lg"
          >
            🎣 На пирс
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="house-panel"
      className="fixed inset-x-0 bottom-0 z-20 p-2 sm:p-4 bg-gradient-to-t from-[#08111b] via-[#0c1826]/95 to-transparent pointer-events-none"
    >
      <div className="max-w-5xl mx-auto rounded-2xl bg-[#0e1b2a]/95 border border-white/15 p-2.5 sm:p-4 shadow-2xl pointer-events-auto space-y-2 sm:space-y-2.5">
        {/* Top Row: House Title, Passive Bonuses, Actions & Walk Mode */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm sm:text-lg font-extrabold text-white truncate">
                🏠 {levelDef.title} (Ур. {save.house.level + 1}/{HOUSE_LEVELS.length})
              </h2>
              <span className="rounded-lg bg-sky-400/20 border border-sky-400/40 px-2 py-0.5 text-[11px] font-bold text-sky-200 tabular-nums shrink-0">
                💰 {save.money} ₽
              </span>
            </div>
            <p className="text-[11px] text-slate-300 hidden sm:block">
              Бонусы дома: Опыт x{bonuses.xpMultiplier.toFixed(2)} · Экономия сил{' '}
              {Math.round((1 - bonuses.energyDecayMul) * 100)}%
              {save.house.pcForecastBoost > 0
                ? ` · 💻 Клёв +28% (${Math.ceil(save.house.pcForecastBoost)}с)`
                : ''}
              {pcCooldownSec > 0 ? ` · ⏳ ПК КД ${pcCooldownSec}с` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              data-testid="walk-house-btn"
              onClick={() => setCollapsed(true)}
              className="rounded-xl bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/50 px-2.5 py-1.5 min-h-[36px] text-xs font-extrabold text-emerald-100 cursor-pointer"
            >
              🚶 Гулять
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              className="rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-2.5 py-1.5 min-h-[36px] text-xs font-extrabold text-white cursor-pointer"
            >
              {hud.cameraView === 'third' ? '👤 3-е' : '👁️ 1-е'}
            </button>
            {save.house.items.pc > 0 && (
              <button
                type="button"
                data-testid="house-use-pc"
                disabled={pcCooldownSec > 0}
                onClick={() => {
                  setNowMs(Date.now());
                  onUsePc();
                }}
                className={`rounded-xl border px-2.5 py-1.5 min-h-[36px] text-xs font-extrabold tabular-nums ${
                  pcCooldownSec > 0
                    ? 'bg-white/8 border-white/10 text-slate-400 cursor-not-allowed'
                    : 'bg-sky-500/25 hover:bg-sky-500/40 border-sky-400/50 text-sky-100 cursor-pointer'
                }`}
              >
                {pcCooldownSec > 0 ? `⏳ ПК ${pcCooldownSec}с` : '💻 ПК'}
              </button>
            )}
            {save.house.items.kitchen > 0 && (
              <button
                type="button"
                data-testid="house-cook"
                onClick={onCookAtHouse}
                className="rounded-xl bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/50 px-2.5 py-1.5 min-h-[36px] text-xs font-extrabold text-amber-100 cursor-pointer"
              >
                🍳 Поесть
              </button>
            )}
            <button
              type="button"
              data-testid="house-sleep"
              onClick={onSleepAtHouse}
              className="rounded-xl bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/50 px-2.5 py-1.5 min-h-[36px] text-xs font-extrabold text-indigo-100 cursor-pointer"
            >
              🛌 Сон
            </button>
            <button
              type="button"
              data-testid="exit-house-btn"
              onClick={onExitHouse}
              className="rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 px-3 py-1.5 min-h-[36px] text-xs font-extrabold cursor-pointer"
            >
              🎣 Пирс
            </button>
          </div>
        </div>

        {/* Construction + Interior Furniture Cards (horizontal snap-scroll on mobile, grid on desktop) */}
        <div className="flex overflow-x-auto snap-x snap-mandatory gap-2 pb-1 sm:grid sm:grid-cols-3 lg:grid-cols-6 sm:overflow-visible sm:pb-0">
          {/* House Construction / Shell Upgrade */}
          <div className="min-w-[164px] snap-start shrink-0 sm:min-w-0 rounded-xl bg-[#162739] border border-amber-300/35 p-2 sm:p-2.5 flex flex-col justify-between gap-1.5">
            <div>
              <div className="text-xs font-extrabold text-amber-200 truncate">🧱 Постройка дома</div>
              <div className="text-[11px] text-white font-bold mt-0.5 leading-tight truncate">
                {nextLevelDef ? nextLevelDef.title : 'Макс. терем!'}
              </div>
              <div className="text-[10px] text-slate-400 leading-tight mt-0.5 line-clamp-2">
                {nextLevelDef ? nextLevelDef.desc : levelDef.desc}
              </div>
            </div>
            <button
              type="button"
              data-testid="upgrade-house-btn"
              disabled={!nextLevelDef || save.money < nextLevelDef.cost}
              onClick={onUpgradeHouse}
              className={`w-full rounded-lg py-2 px-2 min-h-[40px] text-[11px] font-extrabold tabular-nums ${
                !nextLevelDef
                  ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                  : save.money >= nextLevelDef.cost
                  ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                  : 'bg-white/10 text-slate-400 cursor-default'
              }`}
            >
              {nextLevelDef ? `Построить · ${nextLevelDef.cost} ₽` : '✓ Построен'}
            </button>
          </div>

          {/* 5 Interior Furniture & Decor Upgrades */}
          {HOUSE_ITEMS.map((item) => {
            const tier = save.house.items[item.id] || 0;
            const maxTier = item.costs.length;
            const nextCost = tier < maxTier ? item.costs[tier] : null;
            const currentLabel = tier === 0 ? 'Не куплено' : item.tierNames[tier - 1];
            const canBuy = nextCost !== null && save.money >= nextCost;
            return (
              <div
                key={item.id}
                className="min-w-[164px] snap-start shrink-0 sm:min-w-0 rounded-xl bg-white/5 border border-white/10 p-2 sm:p-2.5 flex flex-col justify-between gap-1.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-1 text-xs font-extrabold text-white">
                    <span className="truncate">
                      {item.icon} {item.title}
                    </span>
                    <span className="text-[10px] text-sky-300 tabular-nums shrink-0">
                      {tier}/{maxTier}
                    </span>
                  </div>
                  <div className="text-[10px] text-emerald-300 font-semibold mt-0.5 truncate">
                    {currentLabel}
                  </div>
                  <div className="text-[10px] text-slate-400 leading-tight mt-0.5 line-clamp-2">
                    {item.bonusLabel}
                  </div>
                </div>
                <button
                  type="button"
                  data-house-buy={item.id}
                  disabled={nextCost === null || !canBuy}
                  onClick={() => onBuyHouseItem(item.id)}
                  className={`w-full rounded-lg py-2 px-2 min-h-[40px] text-[11px] font-extrabold tabular-nums ${
                    nextCost === null
                      ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                      : canBuy
                      ? 'bg-sky-400 hover:bg-sky-300 text-slate-950 cursor-pointer'
                      : 'bg-white/10 text-slate-400 cursor-default'
                  }`}
                >
                  {nextCost === null
                    ? '✓ Макс.'
                    : `${tier === 0 ? 'Купить' : 'Улучшить'} · ${nextCost} ₽`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
