import React, { useState } from 'react';
import type {
  AntiAliasMode,
  AoMode,
  ColorGradeId,
  ControlMode,
  FpsLimit,
  GfxQuality,
  GfxSettings,
  GraphicsPreset,
  SaveState,
  ShadowQuality,
  WaterReflectionMode,
} from '../game/types';

interface GraphicsModalProps {
  save: SaveState;
  initialTab?: 'gfx' | 'controls';
  onSelectGfxMode: (mode: GraphicsPreset) => void;
  onSelectGfxQuality: (q: GfxQuality) => void;
  onToggleGodRays: () => void;
  onToggleAuto60Fps: () => void;
  onTogglePerfMonitor: () => void;
  /** live-applies individual options (no scene reload); switches the preset to «Своя» */
  onChangeGfx: (patch: Partial<GfxSettings>) => void;
  /** frame limiter (saved to localStorage with the profile); does not touch the quality preset */
  onChangeFpsLimit: (limit: FpsLimit) => void;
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
  { id: 'low', label: 'Низкая', desc: '0.85x · тени 512 · без AO · макс. FPS' },
  { id: 'medium', label: 'Средняя', desc: '1.0x моб / 1.15x · отражения 256 · FXAA' },
  { id: 'high', label: 'Высокая', desc: '1.2x · тени 2048 · контактные тени' },
  { id: 'ultra', label: 'Ультра', desc: '1.2x · N8AO · FXAA · отражения 512' },
  { id: 'max', label: 'Максимум', desc: '1.2x · N8AO · SMAA · отражения 768' },
  { id: 'custom', label: 'Своя', desc: 'Ваши ползунки ниже' },
];

const FPS_OPTIONS: Array<{ id: string; label: string }> = [
  { id: '30', label: '30 FPS · экономия батареи' },
  { id: '60', label: '60 FPS · рекомендуется' },
  { id: '0', label: 'Без лимита · для 120+ Гц' },
];

const SHADOW_OPTIONS: Array<{ id: ShadowQuality; label: string }> = [
  { id: 'off', label: 'Выкл' },
  { id: 'low', label: 'Низкое 512' },
  { id: 'medium', label: 'Среднее 1024' },
  { id: 'high', label: 'Высокое 2048' },
];

const REFLECTION_OPTIONS: Array<{ id: WaterReflectionMode; label: string }> = [
  { id: 'basic', label: 'Базовые блики' },
  { id: 'sky', label: 'Отражение неба' },
  { id: 'planar', label: 'Реальные планарные отражения' },
];

const REFLECTION_RES_OPTIONS: Array<{ id: '256' | '320' | '512' | '768'; label: string }> = [
  { id: '256', label: '256×256' },
  { id: '320', label: '320×320' },
  { id: '512', label: '512×512' },
  { id: '768', label: '768×768' },
];

const AO_OPTIONS: Array<{ id: AoMode; label: string }> = [
  { id: 'off', label: 'Выкл' },
  { id: 'low', label: 'Низкое' },
  { id: 'high', label: 'Высокое' },
];

const AA_OPTIONS: Array<{ id: AntiAliasMode; label: string }> = [
  { id: 'off', label: 'Выкл' },
  { id: 'fxaa', label: 'FXAA' },
  { id: 'smaa', label: 'SMAA' },
];

const GRADE_OPTIONS: Array<{ id: ColorGradeId; label: string }> = [
  { id: 'natural', label: 'Естественный' },
  { id: 'warm', label: 'Кинематографичный тёплый' },
  { id: 'nordic', label: 'Холодный север (Dredge)' },
  { id: 'summer', label: 'Сочное лето' },
  { id: 'vintage', label: 'Винтажная плёнка' },
];

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  disabled?: boolean;
  testId?: string;
}

const SliderRow: React.FC<SliderRowProps> = ({ label, value, min, max, step, format, onChange, disabled, testId }) => (
  <div className={disabled ? 'opacity-45' : ''}>
    <div className="flex items-center justify-between text-[11px] mb-0.5">
      <span className="font-bold text-slate-300">{label}</span>
      <span className="font-extrabold text-sky-300 tabular-nums">{format(value)}</span>
    </div>
    <input
      type="range"
      data-testid={testId}
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-7 accent-sky-400 cursor-pointer disabled:cursor-not-allowed"
    />
  </div>
);

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
  cols?: string;
  testId?: string;
}

function Segmented<T extends string>({ label, value, options, onChange, cols = 'grid-cols-2', testId }: SegmentedProps<T>) {
  return (
    <div>
      <div className="text-[11px] font-bold text-slate-300 mb-1">{label}</div>
      <div className={`grid ${cols} gap-1.5`} data-testid={testId}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            data-option={o.id}
            onClick={() => onChange(o.id)}
            className={`rounded-lg px-2 py-1.5 min-h-[34px] text-[11px] font-bold leading-tight border cursor-pointer transition-colors ${
              value === o.id
                ? 'bg-sky-400/25 border-sky-400 text-white'
                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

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
  onToggleAuto60Fps,
  onTogglePerfMonitor,
  onChangeGfx,
  onChangeFpsLimit,
  onSelectControlMode,
  onToggleCamera,
  onClose,
}) => {
  const [tab, setTab] = useState<'gfx' | 'controls'>(initialTab);
  const g = save.gfx;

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
              <div className="text-xs font-bold text-slate-300 mb-1.5">Пресет качества</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
              <p className="text-[10px] text-slate-500 mt-1.5">
                На «Ультра» и «Максимум» на смартфонах снимаются лимиты Render Scale и отражений воды. Любой ползунок ниже применяется сразу в профиль «Своя».
              </p>
            </div>

            <section className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2.5">
              <div className="text-xs font-extrabold text-emerald-300">⏱️ FPS и адаптивная оптимизация</div>
              <Segmented
                label="Ограничение частоты кадров"
                testId="gfx-fps-limit"
                value={String(save.fpsLimit)}
                options={FPS_OPTIONS.map((o) => ({ id: o.id, label: o.label }))}
                cols="grid-cols-1 sm:grid-cols-3"
                onChange={(v) => onChangeFpsLimit(v === '30' ? 30 : v === '0' ? 0 : 60)}
              />
              <button
                type="button"
                data-testid="toggle-auto-60fps"
                onClick={onToggleAuto60Fps}
                className="w-full flex items-center justify-between rounded-xl bg-black/25 hover:bg-black/35 border border-white/10 px-3 py-2 min-h-[44px] text-left cursor-pointer"
              >
                <div className="pr-2">
                  <div className="text-xs font-extrabold text-white">⚡ Авто-удержание 60 FPS</div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    При падении ниже 50 FPS на лету отключает N8AO → God Rays → SMAA
                  </div>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold shrink-0 ${
                    save.auto60Fps ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {save.auto60Fps ? 'ВКЛ' : 'ВЫКЛ'}
                </span>
              </button>
              <button
                type="button"
                data-testid="toggle-perf-monitor"
                onClick={onTogglePerfMonitor}
                className="w-full flex items-center justify-between rounded-xl bg-black/25 hover:bg-black/35 border border-white/10 px-3 py-2 min-h-[44px] text-left cursor-pointer"
              >
                <div className="pr-2">
                  <div className="text-xs font-extrabold text-white">📊 Счётчик FPS и GPU</div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    Компактный оверлей: FPS, время кадра (ms) и Draw Calls
                  </div>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold shrink-0 ${
                    save.showPerfMonitor ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {save.showPerfMonitor ? 'ВКЛ' : 'ВЫКЛ'}
                </span>
              </button>
            </section>

            <section className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-3">
              <div className="text-xs font-extrabold text-sky-300">🖼️ Изображение</div>
              <SliderRow
                label="Масштаб разрешения (Render Scale)"
                testId="gfx-render-scale"
                value={g.renderScale}
                min={0.7}
                max={1.2}
                step={0.05}
                format={(v) => `${v.toFixed(2)}x`}
                onChange={(v) => onChangeGfx({ renderScale: v })}
              />
              <Segmented
                label="Сглаживание"
                testId="gfx-aa"
                value={g.aa}
                options={AA_OPTIONS}
                cols="grid-cols-3"
                onChange={(v) => onChangeGfx({ aa: v })}
              />
              <SliderRow
                label="Резкость"
                testId="gfx-sharpness"
                value={g.sharpness}
                min={0}
                max={1}
                step={0.05}
                format={(v) => (v < 0.01 ? 'Выкл' : `${Math.round(v * 100)}%`)}
                onChange={(v) => onChangeGfx({ sharpness: v })}
              />
              <SliderRow
                label="Интенсивность свечения (Bloom)"
                testId="gfx-bloom"
                value={g.bloom}
                min={0}
                max={0.8}
                step={0.01}
                format={(v) => (v <= 0.005 ? 'Выкл' : v.toFixed(2))}
                onChange={(v) => onChangeGfx({ bloom: v })}
              />
            </section>

            <section className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-3">
              <div className="text-xs font-extrabold text-sky-300">🌗 Свет, тени и вода</div>
              <Segmented
                label="Качество теней"
                testId="gfx-shadows"
                value={g.shadows}
                options={SHADOW_OPTIONS}
                cols="grid-cols-2"
                onChange={(v) => onChangeGfx({ shadows: v })}
              />
              <Segmented
                label="Отражения в воде"
                testId="gfx-reflections"
                value={g.waterReflections}
                options={REFLECTION_OPTIONS}
                cols="grid-cols-1 sm:grid-cols-3"
                onChange={(v) => onChangeGfx({ waterReflections: v })}
              />
              <Segmented
                label="Разрешение отражений воды"
                testId="gfx-reflection-res"
                value={String(g.reflectionRes === 384 ? 512 : g.reflectionRes)}
                options={REFLECTION_RES_OPTIONS}
                cols="grid-cols-2 sm:grid-cols-4"
                onChange={(v) => onChangeGfx({ reflectionRes: Number(v) as GfxSettings['reflectionRes'] })}
              />
              <Segmented
                label="Контактные тени (N8AO)"
                testId="gfx-ao"
                value={g.ao}
                options={AO_OPTIONS}
                cols="grid-cols-3"
                onChange={(v) => onChangeGfx({ ao: v })}
              />
              <SliderRow
                label="Интенсивность контактных теней"
                testId="gfx-ao-intensity"
                value={g.aoIntensity}
                min={0}
                max={1.5}
                step={0.05}
                disabled={g.ao === 'off'}
                format={(v) => v.toFixed(2)}
                onChange={(v) => onChangeGfx({ aoIntensity: v })}
              />
              <SliderRow
                label="Плотность травы и камыша"
                testId="gfx-vegetation"
                value={g.vegetation}
                min={0.2}
                max={1}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => onChangeGfx({ vegetation: v })}
              />
            </section>

            <section className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-3">
              <div className="text-xs font-extrabold text-amber-300">🎞️ Цветокоррекция</div>
              <Segmented
                label="Шаблон (Color Grading)"
                testId="gfx-grading"
                value={g.grading}
                options={GRADE_OPTIONS}
                cols="grid-cols-1 sm:grid-cols-2"
                onChange={(v) => onChangeGfx({ grading: v })}
              />
              <SliderRow
                label="Яркость (Экспозиция)"
                testId="gfx-exposure"
                value={g.exposure}
                min={0.6}
                max={1.5}
                step={0.02}
                format={(v) => `${v.toFixed(2)}x`}
                onChange={(v) => onChangeGfx({ exposure: v })}
              />
              <SliderRow
                label="Насыщенность"
                testId="gfx-saturation"
                value={g.saturation}
                min={0.5}
                max={1.5}
                step={0.02}
                format={(v) => `${v.toFixed(2)}x`}
                onChange={(v) => onChangeGfx({ saturation: v })}
              />
            </section>

            <div>
              <div className="text-xs font-bold text-slate-300 mb-1.5">Режим освещения (глобальный)</div>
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
