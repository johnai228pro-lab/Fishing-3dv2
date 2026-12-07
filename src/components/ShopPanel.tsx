import React, { useEffect, useState } from 'react';
import { FOODS, SHOP_CATALOG, SPECIES } from '../game/data';
import type { FoodId, HudSnapshot, SaveState, ShopCategory } from '../game/types';

interface ShopPanelProps {
  save: SaveState;
  hud: HudSnapshot;
  expandSignal: number;
  focusCounterSignal: number;
  onSelectTab: (tab: ShopCategory) => void;
  onBuyGear: (cat: Exclude<ShopCategory, 'food'>) => void;
  onBuyFood: (id: FoodId) => void;
  onSellAllFish: () => void;
  onSellFishItem: (fishId: string) => void;
  onToggleCamera: () => void;
  onExitShop: () => void;
}

const TABS: Array<[ShopCategory, string]> = [
  ['rod', '🎣 Удилища'],
  ['line', '🧵 Леска'],
  ['reel', '⚙️ Катушки'],
  ['bait', '🪱 Наживка'],
  ['float', '🎈 Поплавки'],
  ['sonar', '📡 Эхолот'],
  ['boat', '⛵ Лодка'],
  ['bag', '🎒 Садок'],
  ['food', '🥪 Припасы'],
];

export const ShopPanel: React.FC<ShopPanelProps> = ({
  save,
  hud,
  expandSignal,
  focusCounterSignal,
  onSelectTab,
  onBuyGear,
  onBuyFood,
  onSellAllFish,
  onSellFishItem,
  onToggleCamera,
  onExitShop,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<'catalog' | 'counter'>('catalog');
  const tab = hud.shopTab;

  useEffect(() => {
    if (expandSignal > 0) {
      setCollapsed(false);
      setViewMode('catalog');
    }
  }, [expandSignal]);

  useEffect(() => {
    if (focusCounterSignal > 0) {
      setCollapsed(false);
      setViewMode('counter');
    }
  }, [focusCounterSignal]);

  if (collapsed) {
    return (
      <div
        data-testid="shop-panel"
        className="fixed inset-x-0 top-14 sm:top-16 z-20 px-3 sm:px-5 flex flex-wrap items-center justify-between gap-2 pointer-events-none"
      >
        <div className="rounded-xl bg-[#0e1b2a]/94 border border-amber-300/25 px-3 py-1.5 text-xs font-bold text-slate-200 pointer-events-auto shadow-xl">
          🚶 Зал лавки Артура · WASD / стик · Подойди к стенду или прилавку [E]
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleCamera}
            className="rounded-xl bg-[#0e1b2a]/94 hover:bg-[#172b42] border border-white/20 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer shadow-lg"
          >
            {hud.cameraView === 'third' ? '👤 3-е' : '👁️ 1-е'}
          </button>
          {save.fishBag.length > 0 && (
            <button
              type="button"
              data-testid="shop-quick-counter-btn"
              onClick={() => {
                setViewMode('counter');
                setCollapsed(false);
              }}
              className="rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold cursor-pointer shadow-lg tabular-nums"
            >
              🐟 Сдать улов ({hud.fishBagTotalValue} ₽)
            </button>
          )}
          <button
            type="button"
            data-testid="expand-shop-btn"
            onClick={() => {
              setViewMode('catalog');
              setCollapsed(false);
            }}
            className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold cursor-pointer shadow-lg"
          >
            🛒 Витрина снастей
          </button>
          <button
            type="button"
            data-testid="exit-shop-btn"
            onClick={onExitShop}
            className="rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold cursor-pointer shadow-lg"
          >
            На пирс
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="shop-panel"
      className="fixed inset-x-0 bottom-0 z-20 p-2 sm:p-4 pointer-events-none flex justify-center"
    >
      <div className="pointer-events-auto w-full max-w-2xl rounded-2xl bg-[#0c1622]/96 border border-white/15 p-2.5 sm:p-4 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2 sm:mb-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-lg font-extrabold text-amber-200 truncate">
              Лавка Капитана Артура
            </h2>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Сверни витрину, чтобы свободно гулять по залу или продай свежий улов у прилавка
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="shop-walk-btn"
              onClick={() => setCollapsed(true)}
              className="rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/45 text-amber-100 text-xs font-extrabold px-2.5 py-2 min-h-[38px] cursor-pointer"
            >
              🚶 Погулять
            </button>
            <button
              type="button"
              data-testid="exit-shop-btn"
              onClick={onExitShop}
              className="rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3 py-2 min-h-[38px] cursor-pointer"
            >
              На пирс
            </button>
          </div>
        </div>

        {/* Mode Switcher: Counter (Fish Selling) vs Tackle Showcase */}
        <div className="grid grid-cols-2 gap-1.5 mb-2">
          <button
            type="button"
            data-testid="shop-mode-catalog"
            onClick={() => setViewMode('catalog')}
            className={`rounded-xl py-2 px-3 text-xs font-extrabold border cursor-pointer transition-colors ${
              viewMode === 'catalog'
                ? 'bg-sky-400 text-slate-950 border-sky-300'
                : 'bg-[#172636] text-slate-200 border-white/10 hover:bg-[#1f3348]'
            }`}
          >
            🛒 Снасти, лодки и припасы
          </button>
          <button
            type="button"
            data-testid="shop-mode-counter"
            onClick={() => setViewMode('counter')}
            className={`rounded-xl py-2 px-3 text-xs font-extrabold border cursor-pointer transition-colors tabular-nums ${
              viewMode === 'counter'
                ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                : 'bg-[#172636] text-slate-200 border-white/10 hover:bg-[#1f3348]'
            }`}
          >
            🐟 Прилавок Артура ({hud.fishBagCount}/{hud.fishBagMax} · {hud.fishBagTotalValue} ₽)
          </button>
        </div>

        {viewMode === 'counter' ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-500/12 border border-emerald-400/35 p-2.5 sm:p-3">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-emerald-200">
                  Приём свежего улова · Капитан Артур
                </div>
                <div className="text-[11px] text-slate-300 tabular-nums">
                  В садке: {hud.fishBagCount} из {hud.fishBagMax} рыб · Общая оценка: {hud.fishBagTotalValue} ₽
                </div>
              </div>
              <button
                type="button"
                data-testid="sell-all-fish-btn"
                disabled={save.fishBag.length === 0}
                onClick={onSellAllFish}
                className={`shrink-0 rounded-xl px-4 py-2 min-h-[40px] text-xs font-extrabold tabular-nums transition-colors ${
                  save.fishBag.length > 0
                    ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 cursor-pointer'
                    : 'bg-white/10 text-slate-500 cursor-default'
                }`}
              >
                {save.fishBag.length > 0 ? `Продать всё · +${hud.fishBagTotalValue} ₽` : 'Садок пуст'}
              </button>
            </div>

            {save.fishBag.length === 0 ? (
              <div className="rounded-xl bg-white/5 border border-white/10 p-4 text-center text-xs text-slate-400">
                Садок сейчас пуст. Поймай рыбу на озере, реке или море, сохрани её в садок и принеси сюда Артуру!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 sm:max-h-52 overflow-y-auto pr-1">
                {save.fishBag.map((fish) => {
                  const sp = SPECIES[fish.speciesIdx];
                  return (
                    <div
                      key={fish.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white/5 border border-white/10 px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">
                          {sp?.n ?? 'Рыба'} {fish.isRecord ? '🏆' : ''}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {fish.weight.toFixed(1)} кг · {sp ? '★'.repeat(sp.rar) : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSellFishItem(fish.id)}
                        className="shrink-0 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs px-3 py-1.5 min-h-[34px] tabular-nums cursor-pointer"
                      >
                        +{fish.sellPrice} ₽
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2 max-h-40 sm:max-h-52 overflow-y-auto pr-1 mt-1">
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
                      <div className="text-[11px] sm:text-xs text-slate-300 mt-0.5 line-clamp-2">{def.desc}</div>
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
          </>
        )}
      </div>
    </div>
  );
};
