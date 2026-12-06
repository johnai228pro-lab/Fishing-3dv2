import React, { useState } from 'react';
import type { ControlMode, GfxQuality, GraphicsPreset, SaveState } from '../game/types';

interface GraphicsModalProps {
  save: SaveState;
  initialTab?: 'gfx' | 'controls';
  onSelectGfxMode: (mode: GraphicsPreset) => void;
  onSelectGfxQuality: (q: GfxQuality) => void;
  onToggleGodRays: () => void;
  onToggleBloom: () => void;
  onSelectControlMode: (mode: ControlMode) => void;
  onToggleCamera: () => void;
  onClose: () => void;
}

const MODES: Array<{ id: GraphicsPreset; label: string; desc: string }> = [
  { id: 'rt', label: '✨ RT MAX', desc: 'Реальные отражения воды и тени' },
  { id: 'pt', label: '☀️ PT GI', desc: 'Трассировка отскока света + глубина' },
  { id: 'off', label: '⚡ Базовая', desc: 'Лёгкий режим без RT' },
];

const QUALITIES: Array<{ id: GfxQuality; label: string; desc: string }> = [
  { id: 'low', label: 'Низкая', desc: '256px · 1024 тени · AgX · макс. FPS' },
  { id: 'medium', label: 'Средняя', desc: '512px PBR · SMAA · 512 RT · AgX' },
  { id: 'ultra', label: 'Ультра', desc: '1024px PBR · N8AO · 1024 RT · MSAA' },
  { id: 'max', label: 'Максимум', desc: '2048px PBR · 1536 RT · макс. детали' },
];

const CONTROL_MODES: Array<{ id: ControlMode; label: string; desc: string }> = [
  { id: 'auto', label: '⚙️ Авто', desc: 'По размеру экрана' },
  { id: 'mobile', label: '📱 Телефон', desc: 'Стик + сенсор' },
  { id: 'pc', label: '🖥️ ПК', desc: 'WASD + мышь' },
];

export const GraphicsModal: React.FC<GraphicsModalProps> = ({
  save,
  initialTab = 'gfx',
  onSelectGfxMode,
  onSelectGfxQuality,
  onToggleGodRays,
  onToggleBloom,
  onSelectControlMode,
  onToggleCamera,
  onClose,
}) => {
  const [tab, setTab] = useState<'gfx' | 'controls'>(initialTab);

  return (
    <div
      className="fixed inset-0 z-30 bg-black/75 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        data-testid="graphics-modal"
        className="w-full max-w-lg rounded-2xl bg-[#0e1b29] border border-white/15 p-3.5 sm:p-5 shadow-2xl space-y-3.5 sm:space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">
              ⚙️ Настройки игры
            </h2>
            <p className="text-xs text-slate-400">
              Пресеты качества, свет PT/RT, управление и камера
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 min-h-[38px] text-xs font-bold text-white cursor-pointer"
          >
            Закрыть
          </button>
        </div>

        {/* Top Switcher Tabs: Graphics vs Controls */}
        <div role="tablist" className="grid grid-cols-2 gap-2 rounded-xl bg-black/30 p-1 border border-white/10">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'gfx'}
            data-settings-tab="gfx"
            onClick={() => setTab('gfx')}
            className={`rounded-lg py-2 min-h-[38px] text-xs font-extrabold cursor-pointer transition-colors ${
              tab === 'gfx' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            🎨 Графика и свет
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'controls'}
            data-settings-tab="controls"
            onClick={() => setTab('controls')}
            className={`rounded-lg py-2 min-h-[38px] text-xs font-extrabold cursor-pointer transition-colors ${
              tab === 'controls' ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            🎮 Управление (ПК / Телефон)
          </button>
        </div>

        {tab === 'gfx' ? (
          <div className="space-y-3.5 sm:space-y-4">
            <div>
              <div className="text-xs font-bold text-slate-300 mb-1.5">Режим освещения и отражений</div>
              <div className="grid grid-cols-3 gap-2">
                {MODES.map((m) => {
                  const active = save.gfxMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectGfxMode(m.id)}
                      className={`rounded-xl p-2 sm:p-2.5 text-left border cursor-pointer transition-colors min-h-[54px] ${
                        active
                          ? m.id === 'pt'
                            ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                            : 'bg-sky-400/20 border-sky-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{m.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{m.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-300 mb-1.5">Пресет качества (PBR, N8AO, вода, HDR AgX)</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {QUALITIES.map((q) => {
                  const active = save.gfxQuality === q.id;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      data-quality={q.id}
                      onClick={() => onSelectGfxQuality(q.id)}
                      className={`rounded-xl p-2 sm:p-2.5 text-left border cursor-pointer transition-colors min-h-[54px] ${
                        active
                          ? 'bg-emerald-400/20 border-emerald-400 text-emerald-100'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{q.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{q.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                data-testid="toggle-godrays"
                onClick={onToggleGodRays}
                className="w-full flex items-center justify-between rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 px-3.5 py-2.5 min-h-[48px] text-left cursor-pointer"
              >
                <div>
                  <div className="text-xs font-extrabold text-white">☀️ Объёмные лучи (God Rays)</div>
                  <div className="text-[11px] text-slate-400">Лучи солнца на небе и тёплый конус от фонаря</div>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold shrink-0 ${
                    save.godRays ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {save.godRays ? 'ВКЛ' : 'ВЫКЛ'}
                </span>
              </button>

              <button
                type="button"
                data-testid="toggle-bloom"
                onClick={onToggleBloom}
                className="w-full flex items-center justify-between rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 px-3.5 py-2.5 min-h-[48px] text-left cursor-pointer"
              >
                <div>
                  <div className="text-xs font-extrabold text-white">✨ Свечение бликов (HDR Bloom + SMAA)</div>
                  <div className="text-[11px] text-slate-400">Избирательный Bloom (солнце, луна, фонари) без пересвета воды</div>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold shrink-0 ${
                    save.bloom ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {save.bloom ? 'ВКЛ' : 'ВЫКЛ'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div data-testid="controls-tab-panel" className="space-y-4">
            <div>
              <div className="text-xs font-bold text-slate-300 mb-1.5">Раскладка управления</div>
              <div className="grid grid-cols-3 gap-2">
                {CONTROL_MODES.map((c) => {
                  const active = save.controlMode === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-control-mode={c.id}
                      onClick={() => onSelectControlMode(c.id)}
                      className={`rounded-xl p-2.5 text-left border cursor-pointer transition-colors ${
                        active
                          ? 'bg-sky-400/20 border-sky-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{c.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{c.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              data-testid="settings-toggle-camera"
              onClick={onToggleCamera}
              className="w-full flex items-center justify-between rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 px-3.5 py-2.5 text-left cursor-pointer"
            >
              <div>
                <div className="text-xs font-extrabold text-white">👁️ Вид камеры [V]</div>
                <div className="text-[11px] text-slate-400">От 1-го лица (с рук) или 3-е лицо (персонаж в мире и доме)</div>
              </div>
              <span className="rounded-xl bg-sky-400 text-slate-950 px-2.5 py-1 text-[11px] font-extrabold">
                {save.cameraView === 'third' ? '3-е лицо' : '1-е лицо'}
              </span>
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-1.5">
                <div className="text-xs font-extrabold text-sky-300">🖥️ Управление на ПК</div>
                <ul className="text-[11px] text-slate-300 space-y-1 leading-snug">
                  <li><b>W A S D / Стрелки</b> — ходьба по пирсу, берегу и дому</li>
                  <li><b>Shift</b> — быстрый бег · <b>Мышь</b> — обзор 360°</li>
                  <li><b>V</b> — переключить 1-е / 3-е лицо</li>
                  <li><b>E</b> — войти в дом, лавку, палатку или к ПК/кровати</li>
                  <li><b>Пробел</b> — заброс, подсечка, тянуть рыбу</li>
                  <li><b>A / D</b> (при клёве) — отвод удилища · <b>R</b> — твич · <b>Q</b> — чих</li>
                </ul>
              </div>

              <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-1.5">
                <div className="text-xs font-extrabold text-emerald-300">📱 Управление на Телефоне</div>
                <ul className="text-[11px] text-slate-300 space-y-1 leading-snug">
                  <li><b>Левый стик</b> — свободная ходьба и бег по миру и дому</li>
                  <li><b>Свайп по экрану</b> — поворот камеры на 360°</li>
                  <li><b>Большая кнопка справа</b> — заброс, подсечка, подмотка</li>
                  <li><b>Кнопки ⬅️ / ➡️</b> — отвод удилища при вываживании</li>
                  <li><b>Кнопка [E]</b> — действие рядом с лавкой, домом, палаткой</li>
                  <li><b>👁️ 1-е / 3-е</b> — быстрая смена вида камеры</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-extrabold py-2.5 text-sm cursor-pointer"
        >
          Применить и вернуться
        </button>
      </div>
    </div>
  );
};
