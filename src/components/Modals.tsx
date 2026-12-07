import React, { useEffect, useRef, useState } from 'react';
import { FOODS, LOCATIONS, SEASONS, SPECIES, WEATHER_MODES } from '../game/data';
import { getLevel } from '../game/rules';
import type { FoodId, HudSnapshot, SaveState } from '../game/types';

interface ModalsProps {
  save: SaveState;
  hud: HudSnapshot;
  activeModal: 'map' | 'col' | 'bag' | 'phone' | null;
  onCloseModal: () => void;
  onSelectLocation: (idx: number) => void;
  onSelectSeason: (idx: number) => void;
  onEatFood: (id: FoodId) => void;
  onSleep: () => void;
  onToggleSilentMode: () => void;
  onTriggerBossCall: () => void;
  onResolveCatch: (action: 'keep' | 'release' | 'takeLoot') => void;
  onSelectChum: (id: FoodId) => void;
  onUseChum: (id?: FoodId) => void;
  onInspectFish: (speciesIdx: number, weight: number, fromCatch: boolean) => void;
  onDismissNotification: (id: number) => void;
  onClearCall: () => void;
}

type PhoneTab = 'home' | 'chat' | 'forecast' | 'calls' | 'bank' | 'sleep';
type ContactId = 'arthur' | 'max' | 'mom';

interface ChatBubble {
  from: 'them' | 'me';
  text: string;
  time: string;
}

const INITIAL_CHATS: Record<ContactId, { name: string; role: string; avatar: string; color: string; msgs: ChatBubble[] }> = {
  arthur: {
    name: 'Капитан Артур',
    role: 'Лавка у причала',
    avatar: '⚓',
    color: 'from-amber-500 to-orange-600',
    msgs: [
      { from: 'them', text: 'Салют, дружище! Привёз свежую прикормку и глубинный эхолот.', time: '08:12' },
      { from: 'them', text: 'Если щука или сом дёрнут в сторону — отводи удилище в противоположную (A/D), сразу устанут.', time: '08:13' },
    ],
  },
  max: {
    name: 'Макс (Рыбак)',
    role: 'На резиновой лодке',
    avatar: '🎣',
    color: 'from-sky-500 to-blue-600',
    msgs: [
      { from: 'them', text: 'У дальней гряды прямо сейчас гуляет крупная форель!', time: '08:25' },
      { from: 'them', text: 'Попробуй подтвичить поплавок кнопкой R — на движение берёт вдвое злее.', time: '08:26' },
    ],
  },
  mom: {
    name: 'Мама',
    role: 'Дом',
    avatar: '☕',
    color: 'from-rose-400 to-pink-600',
    msgs: [
      { from: 'them', text: 'Не забудь попить воды и надеть тёплую куртку к вечеру у озера!', time: '07:50' },
    ],
  },
};

const QUICK_REPLIES: Record<ContactId, Array<{ prompt: string; reply: string }>> = {
  arthur: [
    { prompt: 'Что посоветуешь купить?', reply: 'Бери сначала катушку и эхолот — потянешь трофея и найдёшь косяк!' },
    { prompt: 'Спасибо, зайду позже!', reply: 'Жду в лавке, чайник у печи всегда горячий.' },
  ],
  max: [
    { prompt: 'На какой глубине берёт?', reply: 'Бросай метров на 18–26 в солнечную рябь или косяк!' },
    { prompt: 'Удачи на воде!', reply: 'Ни хвоста, ни чешуи!' },
  ],
  mom: [
    { prompt: 'Всё хорошо, скоро вернусь!', reply: 'Хорошего клёва, сынок ❤️' },
  ],
};

const FishIllustration: React.FC<{ color: string; belly: string; spot: boolean }> = ({
  color,
  belly,
  spot,
}) => (
  <svg viewBox="0 0 160 72" className="w-full h-16 rounded-lg bg-[#0d1c2b]">
    <defs>
      <linearGradient id={`fg-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} />
        <stop offset="100%" stopColor={belly} />
      </linearGradient>
    </defs>
    <g transform="translate(82,36)">
      <path d="M-38,0 L-60,-15 L-52,0 L-60,15 Z" fill={color} />
      <path d="M-8,-14 L10,-25 L16,-13 Z" fill={color} opacity="0.85" />
      <ellipse cx="0" cy="0" rx="44" ry="16" fill={`url(#fg-${color.replace('#', '')})`} />
      {spot &&
        [-22, -10, 2, 14].map((x) => (
          <circle key={x} cx={x} cy="-3" r="2.2" fill="rgba(0,0,0,0.28)" />
        ))}
      <circle cx="28" cy="-4" r="4.5" fill="#ffffff" />
      <circle cx="29" cy="-4" r="2.4" fill="#0d141c" />
    </g>
  </svg>
);

export const Modals: React.FC<ModalsProps> = ({
  save,
  hud,
  activeModal,
  onCloseModal,
  onSelectLocation,
  onSelectSeason,
  onEatFood,
  onSleep,
  onToggleSilentMode,
  onTriggerBossCall,
  onResolveCatch,
  onSelectChum,
  onUseChum,
  onInspectFish,
  onDismissNotification,
  onClearCall,
}) => {
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('home');
  const [activeContact, setActiveContact] = useState<ContactId>('arthur');
  const [chats, setChats] = useState(INITIAL_CHATS);
  const [unreadBadge, setUnreadBadge] = useState(3);
  const [callAnswered, setCallAnswered] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeModal === 'phone' && phoneTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeModal, phoneTab, activeContact, chats]);

  const timeStr = `${String(Math.floor(hud.hour)).padStart(2, '0')}:${String(
    Math.floor((hud.hour % 1) * 60)
  ).padStart(2, '0')}`;

  const currentLoc = LOCATIONS[save.loc] ?? LOCATIONS[0];
  const windMs = Math.max(1, Math.round(hud.windStrength * 12));
  const activeFishNow = SPECIES.filter((sp) => Boolean(sp.loc) === Boolean(currentLoc.sea))
    .map((sp) => ({ sp, score: sp.act(hud.hour) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const handleQuickReply = (prompt: string, reply: string) => {
    setChats((prev) => ({
      ...prev,
      [activeContact]: {
        ...prev[activeContact],
        msgs: [
          ...prev[activeContact].msgs,
          { from: 'me', text: prompt, time: timeStr },
          { from: 'them', text: reply, time: timeStr },
        ],
      },
    }));
  };

  return (
    <>
      {/* iOS-Style Push Notification Banners */}
      <div className="fixed left-3 right-3 top-24 z-20 flex flex-col gap-1.5 items-center pointer-events-none">
        {hud.notifications.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => onDismissNotification(n.id)}
            className="pointer-events-auto animate-slide-down flex items-center gap-3 w-full max-w-md rounded-[22px] bg-[#16191e]/95 border border-white/15 text-white px-4 py-2.5 text-left shadow-2xl cursor-pointer"
          >
            <span className="w-9 h-9 rounded-xl bg-sky-500/25 flex items-center justify-center text-lg shrink-0">
              {n.icon}
            </span>
            <div className="text-xs min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold truncate">{n.title}</span>
                <span className="text-[10px] text-slate-400">сейчас</span>
              </div>
              <div className="text-slate-300 truncate">{n.body}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Toast */}
      {hud.toast && (
        <div
          className={`fixed ${
            hud.inShop || hud.inHouse ? 'bottom-64' : 'bottom-44'
          } sm:bottom-auto sm:top-[76px] left-1/2 -translate-x-1/2 z-30 rounded-xl bg-[#08121e]/95 border border-white/20 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-2xl pointer-events-none text-center max-w-sm`}
        >
          {hud.toast}
        </div>
      )}

      {/* Pending Catch / Loot Card */}
      {hud.pendingCatch && !hud.inspectFish && (
        <div className="fixed inset-0 z-30 bg-black/72 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-gradient-to-b from-[#16283a] to-[#0c1724] border border-white/15 p-5 text-center shadow-2xl">
            {hud.pendingCatch.kind === 'loot' ? (
              <>
                <h2 className="font-display text-xl font-extrabold text-white">
                  {hud.pendingCatch.loot.n}
                </h2>
                <div className="font-display text-4xl font-extrabold text-amber-300 my-2 tabular-nums">
                  +{hud.pendingCatch.loot.m} ₽
                </div>
                <p className="text-sm text-slate-300 mb-4">{hud.pendingCatch.loot.d}</p>
                <button
                  type="button"
                  onClick={() => onResolveCatch('takeLoot')}
                  className="w-full rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-extrabold py-3 cursor-pointer"
                >
                  Забрать находку!
                </button>
              </>
            ) : (
              (() => {
                const c = hud.pendingCatch;
                const sp = SPECIES[c.speciesIdx];
                return (
                  <>
                    <h2 className="font-display text-2xl font-extrabold text-white">{sp.n}</h2>
                    <div className="my-2">
                      <FishIllustration color={sp.col} belly={sp.belly} spot={sp.spot} />
                    </div>
                    <div className="font-display text-4xl font-extrabold text-sky-300 tabular-nums">
                      {c.weight.toFixed(1)} кг
                    </div>
                    <p className="text-xs font-bold text-amber-300 mt-1">
                      {'★'.repeat(sp.rar)}
                      {c.newRecord ? ' · 🏆 Новый рекорд!' : ''}
                      {save.streak >= 2 ? ` · 🔥 Комбо x${c.comboMul.toFixed(1)}` : ''}
                    </p>
                    <p className="text-xs text-slate-300 mt-2 mb-3">{sp.fact}</p>
                    <div className="space-y-2">
                      <button
                        type="button"
                        data-testid="catch-inspect-btn"
                        onClick={() => onInspectFish(c.speciesIdx, c.weight, true)}
                        className="w-full rounded-xl bg-amber-400/20 hover:bg-amber-400/32 border border-amber-300/45 text-amber-100 font-extrabold py-2.5 cursor-pointer"
                      >
                        🔍 Осмотреть в 3D (360°)
                      </button>
                      <button
                        type="button"
                        data-testid="catch-keep-btn"
                        disabled={hud.fishBagCount >= hud.fishBagMax}
                        onClick={() => onResolveCatch('keep')}
                        className={`w-full rounded-xl font-extrabold py-3 tabular-nums ${
                          hud.fishBagCount < hud.fishBagMax
                            ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 cursor-pointer'
                            : 'bg-white/10 text-slate-400 cursor-default'
                        }`}
                      >
                        {hud.fishBagCount < hud.fishBagMax
                          ? `🧺 Положить в садок (${hud.fishBagCount}/${hud.fishBagMax}) · ~${c.sellPrice} ₽ у Артура`
                          : `🧺 Садок полон (${hud.fishBagCount}/${hud.fishBagMax}) — отпусти или продай в лавке`}
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveCatch('release')}
                        className="w-full rounded-xl bg-[#223344] hover:bg-[#2c4258] text-white font-bold py-2.5 cursor-pointer tabular-nums"
                      >
                        Отпустить · +{c.releaseXp} XP
                      </button>
                    </div>
                  </>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* Map & Season Modal */}
      {activeModal === 'map' && (
        <div
          className="fixed inset-0 z-30 bg-black/72 flex items-center justify-center p-4"
          onClick={onCloseModal}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#101e2d] border border-white/15 p-5 shadow-2xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-xl font-extrabold text-white mb-3">
              Водоёмы и время года
            </h2>
            <div className="space-y-2">
              {LOCATIONS.map((l, i) => {
                const active = save.loc === i;
                const unlocked = save.lic.includes(i);
                return (
                  <button
                    key={l.n}
                    type="button"
                    onClick={() => onSelectLocation(i)}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left border cursor-pointer ${
                      active
                        ? 'bg-sky-400/20 border-sky-400 text-white'
                        : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-bold">{l.n}</div>
                      <div className="text-xs text-slate-400">{l.d}</div>
                    </div>
                    <span className="text-xs font-bold shrink-0 text-amber-300 tabular-nums">
                      {active ? '✔' : unlocked ? 'выбрать' : `🎫 ${l.lic} ₽`}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="text-xs font-bold text-slate-300 mt-4 mb-2">Время года</div>
            <div className="grid grid-cols-4 gap-1.5">
              {SEASONS.map((s, i) => (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => onSelectSeason(i)}
                  className={`rounded-xl py-2 px-1 text-xs font-bold cursor-pointer ${
                    save.season === i
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-[#1f3042] text-white hover:bg-[#2a4056]'
                  }`}
                >
                  {s.e} {s.n}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onCloseModal}
              className="w-full mt-4 rounded-xl bg-sky-400 text-slate-950 font-extrabold py-2.5 cursor-pointer"
            >
              Продолжить рыбалку
            </button>
          </div>
        </div>
      )}

      {/* Trophy Collection Modal */}
      {activeModal === 'col' && !hud.inspectFish && (
        <div
          className="fixed inset-0 z-30 bg-black/72 flex items-center justify-center p-4"
          onClick={onCloseModal}
        >
          <div
            data-testid="collection-modal"
            className="w-full max-w-lg rounded-2xl bg-[#101e2d] border border-white/15 p-5 shadow-2xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-display text-xl font-extrabold text-white">
                  🏆 Коллекция рыб ({Object.keys(save.caught).length}/{SPECIES.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Всего поймано:{' '}
                  {Object.values(save.caught).reduce((acc, x) => acc + (x.n || 0), 0)} шт
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseModal}
                className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                Закрыть
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {SPECIES.map((sp, spIdx) => {
                const rec = save.caught[sp.n];
                return (
                  <div
                    key={sp.n}
                    className={`rounded-xl border border-white/10 bg-white/5 p-2.5 text-center flex flex-col justify-between ${
                      rec ? '' : 'opacity-65'
                    }`}
                  >
                    <div>
                      <FishIllustration color={sp.col} belly={sp.belly} spot={sp.spot} />
                      <div className="text-sm font-extrabold text-white mt-1.5">
                        {rec ? sp.n : sp.n}
                      </div>
                      <div className="text-[11px] text-slate-300 tabular-nums">
                        {rec ? `${rec.n} шт · макс ${rec.rec.toFixed(1)} кг` : 'Ещё не поймана'}
                      </div>
                      <div className="text-[11px] text-amber-300 mt-0.5">{'★'.repeat(sp.rar)}</div>
                    </div>
                    <button
                      type="button"
                      data-inspect-species={spIdx}
                      onClick={() =>
                        onInspectFish(spIdx, rec ? rec.rec : (sp.w[0] + sp.w[1]) * 0.45, false)
                      }
                      className="mt-2 w-full rounded-lg bg-sky-400/20 hover:bg-sky-400/35 border border-sky-400/40 py-1.5 text-[11px] font-extrabold text-sky-100 cursor-pointer"
                    >
                      🔍 Осмотреть 3D
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Backpack / Supplies Modal */}
      {activeModal === 'bag' && (
        <div
          className="fixed inset-0 z-30 bg-black/72 flex items-center justify-center p-4"
          onClick={onCloseModal}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#101e2d] border border-white/15 p-5 shadow-2xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-xl font-extrabold text-white mb-2">
              🎒 Рюкзак и припасы
            </h2>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3 text-xs font-bold text-slate-200 mb-3 space-y-1">
              <div className="tabular-nums">
                🍔 Сытость: {Math.round(save.hunger)}% · 💧 Жажда: {Math.round(save.thirst)}% · 😴 Бодрость: {Math.round(save.energy)}%
              </div>
              {hud.staminaRegenBoost > 0 && (
                <div className="text-emerald-300 tabular-nums">
                  ⚡ Восстановление сил активно: ещё {Math.ceil(hud.staminaRegenBoost)}с
                </div>
              )}
              {hud.tiredDebuff && (
                <div className="text-rose-400">
                  ⚠️ Голод/жажда &lt;25% — бег и подмотка замедлены!
                </div>
              )}
            </div>

            {/* Kept Fish Basket Summary */}
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 p-3 mb-3">
              <div className="flex items-center justify-between text-xs font-extrabold text-emerald-200 tabular-nums">
                <span>🧺 Садок для улова: {hud.fishBagCount}/{hud.fishBagMax}</span>
                <span>~{hud.fishBagTotalValue} ₽</span>
              </div>
              <div className="text-[11px] text-slate-300 mt-1">
                {save.fishBag.length === 0
                  ? 'Пока пусто. Пойманную рыбу можно сдать лично в лавке Артура или пожарить у костра.'
                  : save.fishBag
                      .slice(0, 5)
                      .map((f) => `${SPECIES[f.speciesIdx]?.n ?? 'Рыба'} (${f.weight.toFixed(1)} кг)`)
                      .join(', ') + (save.fishBag.length > 5 ? ` + ещё ${save.fishBag.length - 5}` : '')}
              </div>
            </div>

            <div className="space-y-2">
              {(Object.entries(FOODS) as Array<[FoodId, (typeof FOODS)[FoodId]]>).map(
                ([id, item]) => {
                  const cnt = save.inv[id] || 0;
                  const isSelectedChum = item.isChum && save.activeChum === id;
                  return (
                    <div
                      key={id}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${
                        isSelectedChum
                          ? 'bg-amber-500/12 border-amber-400/45'
                          : 'bg-white/5 border-white/10'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {item.n} ({cnt} шт)
                        </div>
                        <div className="text-[11px] text-slate-400">{item.d}</div>
                      </div>
                      {item.isChum ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSelectChum(id)}
                            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer ${
                              isSelectedChum
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-white/10 text-slate-200 hover:bg-white/20'
                            }`}
                          >
                            {isSelectedChum ? 'Активна' : 'Выбрать'}
                          </button>
                          <button
                            type="button"
                            disabled={cnt <= 0}
                            onClick={() => {
                              onUseChum(id);
                              onCloseModal();
                            }}
                            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold ${
                              cnt > 0
                                ? 'bg-emerald-400 text-slate-950 cursor-pointer'
                                : 'bg-white/10 text-slate-500 cursor-default'
                            }`}
                          >
                            Бросить
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={cnt <= 0}
                          onClick={() => onEatFood(id)}
                          className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                            cnt > 0
                              ? 'bg-sky-400 text-slate-950 cursor-pointer'
                              : 'bg-white/10 text-slate-500 cursor-default'
                          }`}
                        >
                          Употребить
                        </button>
                      )}
                    </div>
                  );
                }
              )}
            </div>
            <button
              type="button"
              onClick={onCloseModal}
              className="w-full mt-4 rounded-xl bg-[#223344] text-white font-bold py-2.5 cursor-pointer"
            >
              Закрыть
            </button>
          </div>
        </div>
      )}

      {/* iPhone Smartphone Modal (Titanium Frame, Dynamic Island, iOS Apps) */}
      {activeModal === 'phone' && (
        <div
          className="fixed inset-0 z-30 bg-black/78 flex items-center justify-center p-4"
          onClick={onCloseModal}
        >
          <div
            className="relative w-full max-w-[338px] select-none"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Hardware Side Buttons */}
            <div className="absolute -left-[3px] top-24 w-[3px] h-7 rounded-l bg-[#626872]" />
            <div className="absolute -left-[3px] top-36 w-[3px] h-11 rounded-l bg-[#626872]" />
            <div className="absolute -left-[3px] top-50 w-[3px] h-11 rounded-l bg-[#626872]" />
            <div className="absolute -right-[3px] top-36 w-[3px] h-16 rounded-r bg-[#626872]" />

            {/* Titanium Bezel */}
            <div className="rounded-[48px] p-[3px] bg-gradient-to-b from-[#8b909a] via-[#414650] to-[#6a707a] shadow-[0_30px_70px_rgba(0,0,0,0.88)]">
              <div className="rounded-[45px] p-[9px] bg-[#07090d]">
                {/* iPhone OLED Screen */}
                <div
                  data-testid="iphone-screen"
                  className="relative rounded-[36px] overflow-hidden flex flex-col justify-between min-h-[580px] text-white"
                  style={{
                    background:
                      phoneTab === 'sleep'
                        ? 'linear-gradient(175deg, #0b0d1e 0%, #191538 52%, #090b16 100%)'
                        : phoneTab === 'home' || phoneTab === 'forecast'
                        ? 'linear-gradient(165deg, #0d2e4c 0%, #16507d 38%, #0a2035 74%, #06101c 100%)'
                        : '#0c0d11',
                  }}
                >
                  {/* iOS Status Bar + Dynamic Island */}
                  <div className="relative flex items-center justify-between px-6 pt-3 pb-2 text-[11px] font-bold">
                    <span className="tabular-nums tracking-tight">{timeStr}</span>

                    {/* Dynamic Island Pill */}
                    <div className="w-[104px] h-[25px] bg-black rounded-full border border-white/10 flex items-center justify-between px-2.5 shadow-inner">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          save.silentMode ? 'bg-amber-400' : 'bg-emerald-400/80'
                        }`}
                      />
                      <span className="text-[9px] font-bold text-slate-300">
                        {save.silentMode ? '🔕 Тихо' : ''}
                      </span>
                      <span className="w-3 h-3 rounded-full bg-[#0c1628] border border-sky-400/35 flex items-center justify-center">
                        <span className="w-1 h-1 rounded-full bg-sky-300/75" />
                      </span>
                    </div>

                    {/* Signal + 5G + Battery */}
                    <div className="flex items-center gap-1.5">
                      <span className="flex items-end gap-[1.5px] h-2.5">
                        <i className="block w-[2px] h-1 bg-white rounded-xs" />
                        <i className="block w-[2px] h-1.5 bg-white rounded-xs" />
                        <i className="block w-[2px] h-2 bg-white rounded-xs" />
                        <i className="block w-[2px] h-2.5 bg-white rounded-xs" />
                      </span>
                      <span className="text-[10px] font-extrabold">5G</span>
                      <span className="w-5 h-2.5 rounded-[3px] border border-white/60 p-[1px] flex items-center">
                        <span className="h-full w-[88%] rounded-[1px] bg-emerald-400" />
                      </span>
                    </div>
                  </div>

                  {/* Screen Content */}
                  <div className="flex-1 px-4 py-2 flex flex-col justify-between overflow-y-auto">
                    {phoneTab === 'home' && (
                      <div className="space-y-4">
                        {/* Weather & Bite Widget */}
                        <button
                          type="button"
                          onClick={() => setPhoneTab('forecast')}
                          className="w-full text-left rounded-[22px] bg-[#0c233a]/80 border border-white/15 p-3.5 shadow-lg cursor-pointer hover:bg-[#102d4a]"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="text-[11px] font-semibold text-sky-200/80">
                                📍 {currentLoc.n}
                              </div>
                              <div className="text-2xl font-display font-extrabold tracking-tight mt-0.5">
                                {hud.weatherName}
                              </div>
                              <div className="text-[11px] text-slate-300 mt-0.5">
                                Ветер {windMs} м/с · Клёв сейчас:{' '}
                                <span className="text-emerald-300 font-bold">
                                  {activeFishNow[0]?.sp.n ?? 'Окунь'}
                                </span>
                              </div>
                            </div>
                            <div className="text-4xl leading-none">
                              {WEATHER_MODES[hud.weatherIdx].icon}
                            </div>
                          </div>
                        </button>

                        {/* iOS App Grid (Squircle Icons) */}
                        <div className="grid grid-cols-4 gap-x-3 gap-y-4 px-1">
                          <button
                            type="button"
                            data-phone-app="chat"
                            onClick={() => {
                              setUnreadBadge(0);
                              setPhoneTab('chat');
                            }}
                            className="relative flex flex-col items-center gap-1 cursor-pointer"
                          >
                            {unreadBadge > 0 && (
                              <span className="absolute -top-1 right-0 z-10 w-5 h-5 rounded-full bg-[#ff3b30] text-[10px] font-extrabold flex items-center justify-center shadow">
                                {unreadBadge}
                              </span>
                            )}
                            <span className="w-[54px] h-[54px] rounded-[15px] bg-gradient-to-b from-[#5ef077] to-[#23bd44] flex items-center justify-center text-2xl shadow-lg border border-white/20">
                              💬
                            </span>
                            <span className="text-[11px] font-medium">Сообщения</span>
                          </button>

                          <button
                            type="button"
                            data-phone-app="forecast"
                            onClick={() => setPhoneTab('forecast')}
                            className="flex flex-col items-center gap-1 cursor-pointer"
                          >
                            <span className="w-[54px] h-[54px] rounded-[15px] bg-gradient-to-b from-[#49b6ff] to-[#1a72d6] flex items-center justify-center text-2xl shadow-lg border border-white/20">
                              🌊
                            </span>
                            <span className="text-[11px] font-medium">РыбПрогноз</span>
                          </button>

                          <button
                            type="button"
                            data-phone-app="bank"
                            onClick={() => setPhoneTab('bank')}
                            className="flex flex-col items-center gap-1 cursor-pointer"
                          >
                            <span className="w-[54px] h-[54px] rounded-[15px] bg-gradient-to-b from-[#2e3440] to-[#12161d] flex items-center justify-center text-2xl shadow-lg border border-amber-300/35">
                              💳
                            </span>
                            <span className="text-[11px] font-medium">Wallet</span>
                          </button>

                          <button
                            type="button"
                            data-phone-app="sleep"
                            onClick={() => setPhoneTab('sleep')}
                            className="flex flex-col items-center gap-1 cursor-pointer"
                          >
                            <span className="w-[54px] h-[54px] rounded-[15px] bg-gradient-to-b from-[#7a64ff] to-[#4a34c4] flex items-center justify-center text-2xl shadow-lg border border-white/20">
                              🌙
                            </span>
                            <span className="text-[11px] font-medium">Сон</span>
                          </button>

                          <button
                            type="button"
                            data-phone-app="calls"
                            onClick={() => setPhoneTab('calls')}
                            className="flex flex-col items-center gap-1 cursor-pointer"
                          >
                            <span className="w-[54px] h-[54px] rounded-[15px] bg-gradient-to-b from-[#4ee86c] to-[#1ea63a] flex items-center justify-center text-2xl shadow-lg border border-white/20">
                              📞
                            </span>
                            <span className="text-[11px] font-medium">Телефон</span>
                          </button>
                        </div>

                        {/* Health / Angler Status & Silent Mode Card */}
                        <div className="rounded-[20px] bg-[#0a1b2c]/85 border border-white/12 p-3 space-y-2.5">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                            <span>❤️ Здоровье рыбака</span>
                            <span className="tabular-nums text-sky-300">Ур. {getLevel(save.xp)}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-[11px] font-bold tabular-nums">
                            <div className="rounded-xl bg-white/6 px-2 py-1.5 text-amber-300">
                              🍔 {Math.round(save.hunger)}%
                            </div>
                            <div className="rounded-xl bg-white/6 px-2 py-1.5 text-sky-300">
                              💧 {Math.round(save.thirst)}%
                            </div>
                            <div className="rounded-xl bg-white/6 px-2 py-1.5 text-violet-300">
                              😴 {Math.round(save.energy)}%
                            </div>
                          </div>

                          {/* Silent Mode Toggle */}
                          <button
                            type="button"
                            data-testid="phone-silent-toggle"
                            onClick={onToggleSilentMode}
                            className="w-full flex items-center justify-between rounded-xl bg-white/6 hover:bg-white/12 px-2.5 py-2 text-left cursor-pointer"
                          >
                            <span className="text-[11px] font-bold text-white">
                              {save.silentMode ? '🔕 Беззвучный (рыба спокойна)' : '🔔 Звонки и пуши со звуком'}
                            </span>
                            <span
                              className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors ${
                                save.silentMode ? 'bg-[#30d158] justify-end' : 'bg-white/25 justify-start'
                              }`}
                            >
                              <span className="w-4 h-4 rounded-full bg-white shadow" />
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* iOS Messages App */}
                    {phoneTab === 'chat' && (
                      <div className="flex flex-col h-full gap-2.5">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setPhoneTab('home')}
                            className="text-xs font-bold text-[#0a84ff] cursor-pointer"
                          >
                            ‹ Домой
                          </button>
                          <div className="text-xs font-extrabold">Сообщения</div>
                          <span className="w-10" />
                        </div>

                        {/* Contact Switcher Pills */}
                        <div className="grid grid-cols-3 gap-1.5">
                          {(Object.keys(chats) as ContactId[]).map((cid) => {
                            const active = activeContact === cid;
                            return (
                              <button
                                key={cid}
                                type="button"
                                onClick={() => setActiveContact(cid)}
                                className={`rounded-xl py-1.5 px-2 text-[11px] font-bold border truncate cursor-pointer ${
                                  active
                                    ? 'bg-[#0a84ff] border-[#4ca8ff] text-white'
                                    : 'bg-[#1c1e24] border-white/10 text-slate-300'
                                }`}
                              >
                                {chats[cid].avatar} {chats[cid].name.split(' ')[0]}
                              </button>
                            );
                          })}
                        </div>

                        {/* Active Contact Header */}
                        <div className="flex items-center gap-2.5 rounded-2xl bg-[#181a20] border border-white/10 px-3 py-2">
                          <span
                            className={`w-8 h-8 rounded-full bg-gradient-to-b ${chats[activeContact].color} flex items-center justify-center text-sm`}
                          >
                            {chats[activeContact].avatar}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{chats[activeContact].name}</div>
                            <div className="text-[10px] text-slate-400">{chats[activeContact].role}</div>
                          </div>
                        </div>

                        {/* Chat Bubbles */}
                        <div className="flex-1 space-y-2 max-h-[275px] overflow-y-auto pr-1">
                          {chats[activeContact].msgs.map((m, idx) => (
                            <div
                              key={idx}
                              className={`flex ${m.from === 'me' ? 'justify-end' : 'justify-start'}`}
                            >
                              <div
                                className={`max-w-[85%] rounded-[18px] px-3 py-2 text-xs leading-snug ${
                                  m.from === 'me'
                                    ? 'bg-[#0a84ff] text-white rounded-br-sm'
                                    : 'bg-[#262930] text-slate-100 rounded-bl-sm'
                                }`}
                              >
                                <div>{m.text}</div>
                                <div className="text-[9px] opacity-60 text-right mt-0.5 tabular-nums">
                                  {m.time}
                                </div>
                              </div>
                            </div>
                          ))}
                          <div ref={chatEndRef} />
                        </div>

                        {/* Quick Replies */}
                        <div className="space-y-1.5 pt-1">
                          {QUICK_REPLIES[activeContact].map((qr) => (
                            <button
                              key={qr.prompt}
                              type="button"
                              onClick={() => handleQuickReply(qr.prompt, qr.reply)}
                              className="w-full rounded-full border border-[#0a84ff]/50 bg-[#0a84ff]/15 hover:bg-[#0a84ff]/28 py-1.5 px-3 text-[11px] font-semibold text-sky-200 cursor-pointer text-left truncate"
                            >
                              ↳ {qr.prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Weather / Bite Forecast App */}
                    {phoneTab === 'forecast' && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setPhoneTab('home')}
                            className="text-xs font-bold text-sky-300 cursor-pointer"
                          >
                            ‹ Домой
                          </button>
                          <div className="text-xs font-extrabold">РыбПрогноз</div>
                          <span className="w-10" />
                        </div>

                        <div className="rounded-2xl bg-[#0e2a45]/90 border border-white/15 p-3.5 text-center">
                          <div className="text-xs text-sky-200">{currentLoc.n}</div>
                          <div className="text-3xl my-1">{WEATHER_MODES[hud.weatherIdx].icon}</div>
                          <div className="text-base font-extrabold">{hud.weatherName}</div>
                          <div className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
                            Ветер {windMs} м/с · Волна {hud.weatherIdx >= 2 ? 'сильная' : 'умеренная'}
                          </div>
                        </div>

                        <div className="text-[11px] font-bold text-sky-200/85 px-1">
                          Активная рыба в этот час ({timeStr}):
                        </div>
                        <div className="space-y-1.5">
                          {activeFishNow.map(({ sp, score }) => (
                            <div
                              key={sp.n}
                              className="flex items-center justify-between rounded-xl bg-[#0a1e33]/85 border border-white/10 px-3 py-2 text-xs"
                            >
                              <div>
                                <div className="font-bold">{sp.n}</div>
                                <div className="text-[10px] text-slate-400">
                                  Глубина {Math.round(sp.dep[0] * 100)}–{Math.round(sp.dep[1] * 100)}%
                                </div>
                              </div>
                              <span
                                className={`font-extrabold tabular-nums ${
                                  score >= 1.2
                                    ? 'text-emerald-300'
                                    : score >= 0.8
                                    ? 'text-sky-300'
                                    : 'text-slate-400'
                                }`}
                              >
                                {score >= 1.2 ? '🔥 Жор' : score >= 0.8 ? 'Активна' : 'Слабо'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* iOS Phone App */}
                    {phoneTab === 'calls' && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setPhoneTab('home')}
                            className="text-xs font-bold text-[#0a84ff] cursor-pointer"
                          >
                            ‹ Домой
                          </button>
                          <div className="text-xs font-extrabold">Недавние</div>
                          <span className="w-10" />
                        </div>

                        <div className="rounded-2xl bg-[#181a20] border border-white/10 divide-y divide-white/10">
                          <div className="p-3 flex items-center justify-between text-xs">
                            <div>
                              <div className="font-bold text-rose-400">Начальник</div>
                              <div className="text-[11px] text-slate-400">Пропущенный · 09:41</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                onCloseModal();
                                onTriggerBossCall();
                              }}
                              className="rounded-full bg-[#30d158] text-slate-950 font-extrabold px-3 py-1.5 text-xs cursor-pointer"
                            >
                              Позвонить
                            </button>
                          </div>
                          <div className="p-3 flex items-center justify-between text-xs">
                            <div>
                              <div className="font-bold text-white">Капитан Артур</div>
                              <div className="text-[11px] text-slate-400">Исходящий · Вчера</div>
                            </div>
                            <span className="text-[11px] text-slate-400">2 мин</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Apple Wallet / Bank Card */}
                    {phoneTab === 'bank' && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setPhoneTab('home')}
                            className="text-xs font-bold text-[#0a84ff] cursor-pointer"
                          >
                            ‹ Wallet
                          </button>
                          <div className="text-xs font-extrabold">Рыбак-Банк</div>
                          <span className="w-10" />
                        </div>

                        <div
                          className="rounded-[22px] p-4 border border-amber-300/30 shadow-xl space-y-4"
                          style={{
                            background:
                              'linear-gradient(135deg, #273242 0%, #161d28 52%, #0e131b 100%)',
                          }}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-display font-extrabold tracking-wider text-amber-200">
                              RYBAK TITANIUM
                            </span>
                            <span className="text-slate-400">MIR · NFC</span>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Доступный баланс</div>
                            <div className="text-3xl font-display font-extrabold text-white tabular-nums mt-0.5">
                              {save.money} ₽
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums pt-1 border-t border-white/10">
                            <span>•••• 4829</span>
                            <span>
                              Ур. {getLevel(save.xp)} · {save.xp} XP
                            </span>
                          </div>
                        </div>

                        <div className="rounded-2xl bg-[#181a20] border border-white/10 p-3 text-xs text-slate-300 space-y-1">
                          <div className="font-bold text-white">Статистика улова</div>
                          <div>Видов в коллекции: {Object.keys(save.caught).length}/{SPECIES.length}</div>
                          <div>Комбо-серия без сходов: {save.streak}</div>
                        </div>
                      </div>
                    )}

                    {/* iOS Sleep Focus */}
                    {phoneTab === 'sleep' && (
                      <div className="space-y-4 my-auto text-center">
                        <div className="w-16 h-16 rounded-full bg-indigo-500/25 border border-indigo-400/40 flex items-center justify-center text-3xl mx-auto">
                          🌙
                        </div>
                        <div>
                          <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                            Фокус: Сон
                          </div>
                          <div className="text-2xl font-display font-extrabold mt-1">
                            Будильник 07:12
                          </div>
                          <p className="text-xs text-slate-300 mt-2 px-2">
                            Бодрость сейчас: <b className="text-white tabular-nums">{Math.round(save.energy)}%</b>.
                            Сон у костра восстановит силы на 100% до утренней зорьки.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onSleep();
                            onCloseModal();
                          }}
                          className="w-full rounded-2xl bg-[#5e5ce6] hover:bg-[#6e6cf0] text-white font-extrabold py-3 text-xs shadow-lg cursor-pointer"
                        >
                          Лечь спать до рассвета
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhoneTab('home')}
                          className="w-full rounded-2xl bg-white/10 py-2.5 text-xs font-bold cursor-pointer"
                        >
                          Назад
                        </button>
                      </div>
                    )}

                    {/* iOS Dock Bar + Home Indicator */}
                    <div className="pt-3 space-y-2.5">
                      {phoneTab === 'home' && (
                        <div className="rounded-[24px] bg-white/10 border border-white/10 px-4 py-2 flex items-center justify-around">
                          <button
                            type="button"
                            onClick={() => setPhoneTab('calls')}
                            aria-label="Быстрый вызов"
                            className="w-11 h-11 rounded-[13px] bg-gradient-to-b from-[#4ee86c] to-[#1ea63a] flex items-center justify-center text-xl shadow cursor-pointer"
                          >
                            📞
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setUnreadBadge(0);
                              setPhoneTab('chat');
                            }}
                            aria-label="Быстрый чат"
                            className="w-11 h-11 rounded-[13px] bg-gradient-to-b from-[#5ef077] to-[#23bd44] flex items-center justify-center text-xl shadow cursor-pointer"
                          >
                            💬
                          </button>
                          <button
                            type="button"
                            onClick={() => setPhoneTab('forecast')}
                            aria-label="Прогноз клёва"
                            className="w-11 h-11 rounded-[13px] bg-gradient-to-b from-[#49b6ff] to-[#1a72d6] flex items-center justify-center text-xl shadow cursor-pointer"
                          >
                            🌊
                          </button>
                          <button
                            type="button"
                            onClick={() => setPhoneTab('bank')}
                            aria-label="Кошелёк"
                            className="w-11 h-11 rounded-[13px] bg-gradient-to-b from-[#2e3440] to-[#12161d] border border-amber-300/30 flex items-center justify-center text-xl shadow cursor-pointer"
                          >
                            💳
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        aria-label="Закрыть телефон"
                        onClick={onCloseModal}
                        className="block w-28 h-[5px] bg-white/70 hover:bg-white rounded-full mx-auto cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* iOS Incoming Call Screen */}
      {hud.incomingCall && (
        <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-[300px] rounded-[36px] border-2 border-[#4d535e] bg-gradient-to-b from-[#1a2230] to-[#0a0f18] p-6 text-center shadow-2xl">
            <div className="text-[11px] uppercase tracking-widest text-slate-400">
              РыбакМобайл · 5G
            </div>
            <div className="w-20 h-20 rounded-full bg-gradient-to-b from-slate-600 to-slate-800 border border-white/15 flex items-center justify-center text-4xl mx-auto my-4 shadow-inner">
              {callAnswered ? '🗣️' : '📞'}
            </div>
            <h2 className="font-display text-2xl font-extrabold text-white">
              {hud.incomingCall.caller}
            </h2>
            <p className="text-sm text-slate-300 mt-2 mb-6 leading-snug">
              {callAnswered ? hud.incomingCall.line : 'Входящий аудиовызов…'}
            </p>
            {!callAnswered ? (
              <div className="flex items-center justify-around">
                <button
                  type="button"
                  onClick={() => {
                    setCallAnswered(false);
                    onClearCall();
                  }}
                  className="w-16 h-16 rounded-full bg-[#ff3b30] hover:bg-[#ff5147] text-white text-xl font-bold shadow-lg cursor-pointer"
                  aria-label="Сбросить вызов"
                >
                  ✕
                </button>
                <button
                  type="button"
                  onClick={() => setCallAnswered(true)}
                  className="w-16 h-16 rounded-full bg-[#30d158] hover:bg-[#42df6a] text-slate-950 text-xl font-bold shadow-lg cursor-pointer"
                  aria-label="Ответить на вызов"
                >
                  📞
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCallAnswered(false);
                  onClearCall();
                }}
                className="w-16 h-16 rounded-full bg-[#ff3b30] text-white text-xl font-bold mx-auto shadow-lg cursor-pointer"
                aria-label="Завершить разговор"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
