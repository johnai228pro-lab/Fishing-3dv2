import React, { useEffect, useState } from 'react';

interface LoadingOverlayProps {
  visible: boolean;
  engineReady?: boolean;
  onFinished?: () => void;
}

const STAGES = [
  { at: 0, label: 'Наполняем озеро и сосновый берег…' },
  { at: 28, label: 'Настраиваем HDR-конвейер, N8AO и свет…' },
  { at: 58, label: 'Собираем модель рыбака и плавучесть волн…' },
  { at: 84, label: 'Компилируем шейдеры и открываем причал…' },
] as const;

export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({
  visible,
  engineReady = true,
  onFinished,
}) => {
  const [progress, setProgress] = useState(8);
  const [fading, setFading] = useState(false);
  const readyRef = React.useRef(engineReady);
  readyRef.current = engineReady;

  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let fadeTimer = 0;
    const start = performance.now();
    const minDuration = 1200;
    const maxWait = 4500;

    const step = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / minDuration);
      const eased = 1 - Math.pow(1 - t, 3);
      const canFinish = (t >= 1 && readyRef.current) || elapsed >= maxWait;
      const nextPct = canFinish ? 100 : Math.min(92, Math.round(8 + eased * 84));
      setProgress(nextPct);
      if (!canFinish) {
        raf = requestAnimationFrame(step);
      } else {
        setFading(true);
        fadeTimer = window.setTimeout(() => {
          onFinished?.();
        }, 300);
      }
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(fadeTimer);
    };
  }, [visible, onFinished]);

  if (!visible) return null;

  let stageLabel: string = STAGES[0].label;
  for (const s of STAGES) {
    if (progress >= s.at) stageLabel = s.label;
  }

  return (
    <div
      data-testid="loading-overlay"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-5 transition-opacity duration-300 overflow-hidden ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'linear-gradient(180deg, #0b223b 0%, #19456b 38%, #f59b63 62%, #0c2b44 63%, #061320 100%)',
      }}
    >
      {/* Panoramic Animated Lake Horizon Backdrop */}
      <svg
        viewBox="0 0 1200 600"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="splashSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#07192e" />
            <stop offset="55%" stopColor="#1b4d78" />
            <stop offset="100%" stopColor="#f5a265" />
          </linearGradient>
          <radialGradient id="splashSun" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff7c2" stopOpacity="1" />
            <stop offset="45%" stopColor="#ffba6a" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#ff8844" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="splashWater" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1c4a6b" />
            <stop offset="45%" stopColor="#0e2c44" />
            <stop offset="100%" stopColor="#05111e" />
          </linearGradient>
        </defs>

        <rect width="1200" height="360" fill="url(#splashSky)" />
        {/* Warm Morning Sun & Volumetric Beams */}
        <circle cx="600" cy="310" r="190" fill="url(#splashSun)" />
        <polygon points="600,310 380,60 470,60" fill="#ffe7a6" opacity="0.08" />
        <polygon points="600,310 730,60 830,60" fill="#ffe7a6" opacity="0.08" />
        <polygon points="600,310 535,30 665,30" fill="#fff3c4" opacity="0.11" />

        {/* Mountain Ridge & Pine Silhouettes */}
        <path
          d="M0 360 L0 285 Q180 210 350 280 Q530 230 710 295 Q920 205 1200 285 L1200 360 Z"
          fill="#0b2337"
        />
        <path
          d="M0 360 L0 318 L45 270 L90 318 L135 260 L185 322 L235 275 L280 330 L920 330 L975 268 L1035 325 L1090 258 L1150 320 L1200 280 L1200 360 Z"
          fill="#071826"
        />

        {/* Water Surface + Sun Reflection Path */}
        <rect y="355" width="1200" height="245" fill="url(#splashWater)" />
        <ellipse cx="600" cy="390" rx="135" ry="18" fill="#ffc87d" opacity="0.32" />
        <ellipse cx="600" cy="445" rx="95" ry="16" fill="#ffae63" opacity="0.22" />
        <ellipse cx="600" cy="510" rx="68" ry="14" fill="#ff9d57" opacity="0.14" />

        {/* Animated Foreground Waves */}
        <path
          className="animate-wave-slow"
          d="M-120 400 Q0 386 120 400 T360 400 T600 400 T840 400 T1080 400 T1320 400 L1320 600 L-120 600 Z"
          fill="rgba(32, 128, 178, 0.28)"
        />
        <path
          className="animate-wave-fast"
          d="M-120 445 Q0 432 120 445 T360 445 T600 445 T840 445 T1080 445 T1320 445 L1320 600 L-120 600 Z"
          fill="rgba(10, 54, 86, 0.55)"
        />

        {/* Drifting Birds */}
        <path d="M410 170 Q422 158 434 170 Q446 158 458 170" stroke="#0d2336" strokeWidth="3" fill="none" />
        <path d="M490 142 Q500 132 510 142 Q520 132 530 142" stroke="#0d2336" strokeWidth="2.5" fill="none" />
      </svg>

      {/* Center Card */}
      <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#07131f]/88 border border-white/18 p-6 sm:p-7 shadow-[0_28px_80px_rgba(0,0,0,0.75)] flex flex-col items-center text-center">
        <div className="relative w-24 h-24 mb-4 flex items-center justify-center">
          <svg
            viewBox="0 0 120 120"
            className="w-full h-full drop-shadow-[0_10px_28px_rgba(76,224,255,0.35)]"
            aria-hidden="true"
          >
            <circle cx="60" cy="60" r="54" fill="#081a2b" stroke="#5ad8ff" strokeWidth="3" />
            <g className="animate-bobber">
              <line x1="60" y1="24" x2="60" y2="78" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
              <ellipse cx="60" cy="57" rx="8" ry="11" fill="#ff543c" />
              <path d="M52 58 A8 11 0 0 0 68 58 Z" fill="#f8fafc" />
            </g>
            <path d="M18 76 Q38 68 60 76 T102 76" stroke="#4ce0ff" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M26 86 Q44 80 60 86 T94 86" stroke="#2ca5cc" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </svg>
        </div>

        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          РЫБАЛКА 3D
        </h1>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-200/90 mt-1.5 mb-6">
          Path Tracing · 1/3 Лицо · Открытый Берег
        </p>

        {/* Progress Bar */}
        <div className="w-full rounded-full h-3 bg-white/12 border border-white/15 overflow-hidden p-[2px]">
          <div
            className="h-full rounded-full transition-all duration-100"
            style={{
              width: `${progress}%`,
              background: 'linear-gradient(90deg, #38bdf8 0%, #67e8f9 48%, #fde047 100%)',
            }}
          />
        </div>

        <div className="w-full flex items-center justify-between gap-3 mt-3 text-xs">
          <span className="text-slate-200 text-left truncate">{stageLabel}</span>
          <span className="font-extrabold text-sky-300 tabular-nums shrink-0">{progress}%</span>
        </div>
      </div>
    </div>
  );
};
