import React from 'react';
import { FOODS, SHOP_CATALOG } from '../game/data';
import type { FoodId, HudSnapshot, SaveState, ShopCategory } from '../game/types';

interface ShopPanelProps {
  save: SaveState;
  hud: HudSnapshot;
  onSelectTab: (tab: ShopCategory) => void;
  onBuyGear: (cat: Exclude<ShopCategory, 'food'>) => void;
  onBuyFood: (id: FoodId) => void;
  onExitShop: () => void;
}

const TABS: Array<[ShopCategory, string]> = [
  ['rod', 'Удилища'],
  ['reel', 'Катушки'],
  ['bait', 'Наживка'],
  ['float', 'Поплавки'],
  ['sonar', 'Эхолот'],
  ['food', 'Припасы'],
];

export const ShopPanel: React.FC<ShopPanelProps> = ({
  save,
  hud,
  onSelectTab,
  onBuyGear,
  onBuyFood,
  onExitShop,
}) => {
  const tab = hud.shopTab;

  return (
    <div
      data-testid="shop-panel"
      className="fixed inset-x-0 bottom-0 z-20 p-2 sm:p-4 pointer-events-none flex justify-center"
    >
      <div className="pointer-events-auto w-full max-w-2xl rounded-2xl bg-[#0c1622]/94 border border-white/15 p-2.5 sm:p-4 shadow-2xl">
        <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-lg font-extrabold text-amber-200 truncate">
              Лавка Капитана Артура
            </h2>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Тяни по экрану, чтобы рассмотреть снасть на подиуме
            </p>
          </div>
          <button
            type="button"
            data-testid="exit-shop-btn"
            onClick={onExitShop}
            className="shrink-0 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3 py-2 min-h-[38px] cursor-pointer"
          >
            На пирс
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1.5 sm:pb-2">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`px-2.5 sm:px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-[#1a293a] text-slate-200 hover:bg-[#23374d]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'food' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2 max-h-36 sm:max-h-52 overflow-y-auto pr-1 mt-1">
            {(Object.entries(FOODS) as Array<[FoodId, (typeof FOODS)[FoodId]]>).map(
              ([id, item]) => (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white/5 border border-white/10 px-2.5 py-1.5 sm:px-3 sm:py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {item.n}{' '}
                      <span className="text-slate-400">({save.inv[id] || 0})</span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{item.d}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onBuyFood(id)}
                    className="shrink-0 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-extrabold text-xs px-3 py-2 min-h-[38px] tabular-nums cursor-pointer"
                  >
                    {item.c} ₽
                  </button>
                </div>
              )
            )}
          </div>
        ) : (
          (() => {
            const def = SHOP_CATALOG[tab];
            const lv = save[tab] || 0;
            const maxLv = def.costs.length;
            const nextCost = def.costs[lv];
            const currentName = def.tiers[lv] ?? def.tiers[def.tiers.length - 1];
            const nextName = def.tiers[lv + 1];

            return (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 rounded-xl bg-white/5 border border-white/10 p-2.5 sm:p-3 mt-1">
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                    {def.title}: {currentName}{' '}
                    <span className="text-sky-300 text-xs font-bold">
                      (ур. {lv + 1}/{maxLv + 1})
                    </span>
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-300 mt-0.5 line-clamp-1">{def.desc}</div>
                  {nextName && (
                    <div className="text-[11px] sm:text-xs text-amber-200 mt-0.5 truncate">
                      След.: {nextName}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="shop-buy-btn"
                  disabled={lv >= maxLv}
                  onClick={() => onBuyGear(tab)}
                  className={`shrink-0 rounded-xl px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-extrabold tabular-nums transition-colors ${
                    lv >= maxLv
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 cursor-default'
                      : 'bg-sky-400 hover:bg-sky-300 text-slate-950 cursor-pointer'
                  }`}
                >
                  {lv >= maxLv ? 'Макс. уровень' : `Улучшить · ${nextCost} ₽`}
                </button>
              </div>
            );
          })()
        )}
      </div>
    </div>
  );
};
