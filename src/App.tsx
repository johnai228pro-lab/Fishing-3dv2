import { useEffect, useRef, useState } from 'react';
import { FishInspectOverlay } from './components/FishInspectOverlay';
import { GameHud } from './components/GameHud';
import { GraphicsModal } from './components/GraphicsModal';
import { HousePanel } from './components/HousePanel';
import { LoadingOverlay } from './components/LoadingOverlay';
import { Modals } from './components/Modals';
import { ShopPanel } from './components/ShopPanel';
import { TentModal } from './components/TentModal';
import { TitleOverlay } from './components/TitleOverlay';
import { FishingEngine } from './engine/FishingEngine';
import { DEFAULT_SAVE } from './game/data';
import { loadSaveState, resolveControlScheme } from './game/rules';
import type { HudSnapshot, SaveState } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  screen: 'title',
  phase: 'idle',
  cameraView: 'first',
  isOnPier: true,
  playerSpeed: 0,
  nearInteractable: null,
  inspectFish: null,
  fightStage: 'reel',
  fishStamina: 1,
  fishPullDir: 0,
  rodLean: 0,
  castPower: 0,
  castPreviewDist: 0,
  tension: 0.2,
  lineDistance: 0,
  twitchCooldown: 0,
  noiseLevel: 0,
  sneezeTimer: 0,
  hour: 8.4,
  weatherIdx: 0,
  weatherName: 'Ясно',
  windStrength: 0.12,
  inShop: false,
  inHouse: false,
  isSwimming: false,
  isDiving: false,
  canSwimToggle: false,
  oxygen: 100,
  tiredDebuff: false,
  staminaRegenBoost: 0,
  fishBagCount: 0,
  fishBagMax: 6,
  fishBagTotalValue: 0,
  activeChum: 'chum',
  depthMeters: 2.2,
  bigFishChance: 0.12,
  shopTab: 'rod',
  chumBoost: 0,
  inHotspot: false,
  mosquitoVisible: false,
  mosquitoPos: { left: 45, top: 35 },
  radarText: null,
  radarColor: '#6fe3ff',
  hint: '',
  mainLabel: 'ЗАБРОС',
  pendingCatch: null,
  notifications: [],
  incomingCall: null,
  toast: null,
  perfStats: {
    fps: 60,
    frameMs: 16.7,
    drawCalls: 0,
    autoDowngradeLevel: 0,
  },
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FishingEngine | null>(null);
  const hudRef = useRef<HudSnapshot>(INITIAL_HUD);

  const [save, setSave] = useState<SaveState>(() => loadSaveState());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [activeModal, setActiveModal] = useState<'map' | 'col' | 'bag' | 'phone' | 'tent' | 'gfx' | null>(null);
  const [settingsTab, setSettingsTab] = useState<'gfx' | 'controls'>('gfx');
  const [houseExpandSignal, setHouseExpandSignal] = useState(0);
  const [shopExpandSignal, setShopExpandSignal] = useState(0);
  const [shopFocusCounterSignal, setShopFocusCounterSignal] = useState(0);
  const [viewportWidth, setViewportWidth] = useState<number>(() => window.innerWidth);
  const [hasTouch, setHasTouch] = useState<boolean>(
    () => 'ontouchstart' in window || navigator.maxTouchPoints > 0
  );
  const [engineReady, setEngineReady] = useState(false);
  const [showLoader, setShowLoader] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') !== '1';
  });

  useEffect(() => {
    const onResize = () => {
      setViewportWidth(window.innerWidth);
      setHasTouch('ontouchstart' in window || navigator.maxTouchPoints > 0);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const initial = loadSaveState();
    const engine = new FishingEngine(mountEl, initial, (nextSave, nextHud) => {
      hudRef.current = nextHud;
      setSave(nextSave);
      setHud(nextHud);
    });
    engineRef.current = engine;
    let cancelled = false;
    void engine.precompile().finally(() => {
      if (!cancelled) setEngineReady(true);
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startGame();
    } else {
      document.body.dataset.state = 'title';
    }

    const heldKeys = new Set<string>();
    const syncWalkKeys = () => {
      const mx =
        (heldKeys.has('KeyD') || heldKeys.has('ArrowRight') ? 1 : 0) -
        (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft') ? 1 : 0);
      const my =
        (heldKeys.has('KeyW') || heldKeys.has('ArrowUp') ? 1 : 0) -
        (heldKeys.has('KeyS') || heldKeys.has('ArrowDown') ? 1 : 0);
      const sprint = heldKeys.has('ShiftLeft') || heldKeys.has('ShiftRight');
      engine.setMoveInput(mx, my, sprint);
    };

    let dragPos: { x: number; y: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target === mountEl || (e.target as HTMLElement)?.tagName === 'CANVAS') {
        dragPos = { x: e.clientX, y: e.clientY };
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (dragPos) {
        engine.lookDelta(e.clientX - dragPos.x, e.clientY - dragPos.y);
        dragPos = { x: e.clientX, y: e.clientY };
      }
    };
    const onPointerUp = () => {
      dragPos = null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (hudRef.current.inspectFish) {
          engine.closeFishInspect();
          return;
        }
        setActiveModal(null);
        return;
      }

      if (e.code === 'Space' || e.code === 'Enter') {
        if (document.body.dataset.state === 'title') {
          e.preventDefault();
          engine.startGame();
          return;
        }
      }
      if (e.code === 'Space' && !e.repeat) {
        if (hudRef.current.isSwimming) {
          e.preventDefault();
          engine.setDiveInput(true);
        } else if (!hudRef.current.inShop && !hudRef.current.inHouse) {
          e.preventDefault();
          engine.castPress();
        }
      }
      if (e.code === 'KeyC' && !e.repeat && hudRef.current.isSwimming) {
        engine.setDiveInput(true);
      }
      if (e.code === 'KeyF' && !e.repeat && document.body.dataset.state === 'playing') {
        engine.toggleSwimEntry();
      }
      if (e.code === 'KeyR' && !e.repeat) {
        engine.twitchLure();
      }
      if (e.code === 'KeyQ' && !e.repeat) {
        engine.suppressSneeze();
      }
      if (e.code === 'KeyV' && !e.repeat && document.body.dataset.state === 'playing') {
        engine.toggleCameraView();
      }
      if (e.code === 'KeyE' && !e.repeat && document.body.dataset.state === 'playing') {
        const res = engine.interact();
        if (res === 'tent') setActiveModal('tent');
        if (res === 'house_tv') setHouseExpandSignal((n) => n + 1);
        if (res === 'shop_counter') setShopFocusCounterSignal((n) => n + 1);
        if (res === 'shop_rods' || res === 'shop_reels' || res === 'shop_food' || res === 'shop_gear' || res === 'shop') {
          setShopExpandSignal((n) => n + 1);
        }
      }

      if (hudRef.current.phase === 'fight') {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          engine.leanRod(-1);
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          engine.leanRod(1);
        }
        return;
      }

      if (
        e.code === 'KeyW' ||
        e.code === 'KeyS' ||
        e.code === 'KeyA' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight'
      ) {
        heldKeys.add(e.code);
        syncWalkKeys();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (hudRef.current.isSwimming) {
          engine.setDiveInput(false);
        } else {
          engine.castRelease();
        }
      }
      if (e.code === 'KeyC') {
        engine.setDiveInput(false);
      }
      if (heldKeys.delete(e.code)) {
        syncWalkKeys();
      }
    };
    const onBlur = () => {
      dragPos = null;
      heldKeys.clear();
      syncWalkKeys();
      engine.setDiveInput(false);
      engine.castRelease();
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const currentSave = save ?? DEFAULT_SAVE;
  const isMobileScheme =
    resolveControlScheme(currentSave.controlMode, viewportWidth, hasTouch) === 'mobile';

  const triggerInteract = () => {
    const res = engineRef.current?.interact();
    if (res === 'tent') setActiveModal('tent');
    if (res === 'house_tv') setHouseExpandSignal((n) => n + 1);
    if (res === 'shop_counter') setShopFocusCounterSignal((n) => n + 1);
    if (res === 'shop_rods' || res === 'shop_reels' || res === 'shop_food' || res === 'shop_gear' || res === 'shop') {
      setShopExpandSignal((n) => n + 1);
    }
  };

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#06101a]"
      data-control-scheme={isMobileScheme ? 'mobile' : 'pc'}
      data-camera-view={hud.cameraView}
    >
      {/* Dynamic Startup Preloader */}
      <LoadingOverlay
        visible={showLoader}
        engineReady={engineReady}
        onFinished={() => setShowLoader(false)}
      />

      {/* Isolated WebGL Viewport Container */}
      <div
        ref={mountRef}
        data-testid="fishing-canvas-container"
        className="fixed inset-0 w-full h-full touch-none"
      />

      {/* Atmospheric Vignette & Low-Energy Drowsy Overlay */}
      <div
        className="fixed inset-0 pointer-events-none z-[1]"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, transparent 56%, rgba(2,8,16,0.48) 100%)',
        }}
      />
      <div
        className="fixed inset-0 pointer-events-none z-[1] transition-opacity duration-300"
        style={{
          background: 'radial-gradient(circle, transparent 30%, rgba(0,0,0,0.9) 95%)',
          opacity: currentSave.energy < 20 ? (1 - currentSave.energy / 20) * 0.8 : 0,
        }}
      />
      {/* Hunger / Thirst Fatigue Edge Overlay */}
      <div
        className="fixed inset-0 pointer-events-none z-[1] transition-opacity duration-500"
        style={{
          background: 'radial-gradient(circle at 50% 50%, transparent 55%, rgba(190,32,52,0.42) 100%)',
          opacity: hud.tiredDebuff && !hud.inShop && !hud.inHouse ? 0.85 : 0,
        }}
      />
      {/* Underwater Diving Vignette */}
      <div
        className="fixed inset-0 pointer-events-none z-[1] transition-opacity duration-300"
        style={{
          background: 'radial-gradient(circle at 50% 45%, rgba(14,116,144,0.18) 25%, rgba(6,44,68,0.68) 100%)',
          opacity: hud.isDiving ? 1 : 0,
        }}
      />
      {/* Rain Lens Drops */}
      <div
        className="fixed inset-0 pointer-events-none z-[1] transition-opacity duration-700 overflow-hidden"
        style={{ opacity: hud.weatherIdx >= 2 && !hud.inShop && !hud.inHouse && !hud.inspectFish ? 1 : 0 }}
      >
        {[
          [12, 18, 12],
          [28, 62, 16],
          [44, 24, 10],
          [67, 74, 14],
          [82, 32, 11],
          [90, 58, 15],
        ].map(([l, t, sz], i) => (
          <div
            key={i}
            className="lens-drop"
            style={{ left: `${l}%`, top: `${t}%`, width: sz, height: sz * 1.18 }}
          />
        ))}
      </div>

      {/* Title Screen */}
      {hud.screen === 'title' && (
        <TitleOverlay
          save={currentSave}
          onSelectLocation={(i) => engineRef.current?.selectLocation(i)}
          onSelectSeason={(i) => engineRef.current?.selectSeason(i)}
          onSelectGfxMode={(mode) => engineRef.current?.setGraphicsPreset(mode)}
          onSelectGfxQuality={(q) => engineRef.current?.setGraphicsQuality(q)}
          onToggleGodRays={() => engineRef.current?.toggleGodRays()}
          onSelectControlMode={(m) => engineRef.current?.setControlMode(m)}
          onStart={() => {
            setShowLoader(false);
            engineRef.current?.startGame();
          }}
        />
      )}

      {/* Playing HUD */}
      {hud.screen === 'playing' && (
        <GameHud
          save={currentSave}
          hud={hud}
          isMobileScheme={isMobileScheme}
          onSelectGfxMode={(mode) => engineRef.current?.setGraphicsPreset(mode)}
          onOpenGraphics={() => {
            setSettingsTab('gfx');
            setActiveModal('gfx');
          }}
          onOpenControls={() => {
            setSettingsTab('controls');
            setActiveModal('gfx');
          }}
          onToggleCamera={() => engineRef.current?.toggleCameraView()}
          onToggleSound={() => engineRef.current?.toggleSound()}
          onCycleWeather={() => engineRef.current?.cycleWeather()}
          onSkipTime={() => engineRef.current?.skipTime()}
          onOpenMap={() => setActiveModal('map')}
          onOpenShop={() => {
            setActiveModal(null);
            setShopExpandSignal((n) => n + 1);
            engineRef.current?.enterShop();
          }}
          onOpenHouse={() => {
            setActiveModal(null);
            engineRef.current?.enterHouse();
          }}
          onOpenTent={() => setActiveModal('tent')}
          onOpenCollection={() => setActiveModal('col')}
          onOpenPhone={() => setActiveModal('phone')}
          onOpenBag={() => setActiveModal('bag')}
          onCastPress={() => engineRef.current?.castPress()}
          onCastRelease={() => engineRef.current?.castRelease()}
          onUseChum={() => engineRef.current?.useChum()}
          onTwitchLure={() => engineRef.current?.twitchLure()}
          onSuppressSneeze={() => engineRef.current?.suppressSneeze()}
          onLeanRod={(dir) => engineRef.current?.leanRod(dir)}
          onSwatMosquito={() => engineRef.current?.swatMosquito()}
          onMoveStick={(x, y, sprint) => engineRef.current?.setMoveInput(x, y, sprint)}
          onInteract={triggerInteract}
          onEatFood={(id) => engineRef.current?.eatFood(id)}
          onToggleSwim={() => engineRef.current?.toggleSwimEntry()}
          onSetDive={(active) => engineRef.current?.setDiveInput(active)}
        />
      )}

      {/* 3D Fish Inspection Overlay */}
      {hud.inspectFish && (
        <FishInspectOverlay
          save={currentSave}
          inspect={hud.inspectFish}
          onRotate={(dx, dy) => engineRef.current?.rotateInspect(dx, dy)}
          onZoom={(delta) => engineRef.current?.zoomInspect(delta)}
          onClose={() => engineRef.current?.closeFishInspect()}
        />
      )}

      {/* Shop Overlay */}
      {hud.inShop && (
        <ShopPanel
          save={currentSave}
          hud={hud}
          expandSignal={shopExpandSignal}
          focusCounterSignal={shopFocusCounterSignal}
          onSelectTab={(t) => engineRef.current?.setShopTab(t)}
          onBuyGear={(cat) => engineRef.current?.buyGear(cat)}
          onBuyFood={(id) => engineRef.current?.buyFood(id)}
          onSellAllFish={() => engineRef.current?.sellAllFish()}
          onSellFishItem={(id) => engineRef.current?.sellFishItem(id)}
          onToggleCamera={() => engineRef.current?.toggleCameraView()}
          onExitShop={() => engineRef.current?.exitShop()}
        />
      )}

      {/* House Interior Panel */}
      {hud.inHouse && (
        <HousePanel
          save={currentSave}
          hud={hud}
          expandSignal={houseExpandSignal}
          onUpgradeHouse={() => engineRef.current?.upgradeHouse()}
          onBuyHouseItem={(id) => engineRef.current?.buyHouseItem(id)}
          onUsePc={() => engineRef.current?.useHousePc()}
          onCookAtHouse={() => engineRef.current?.cookAtHouse()}
          onSleepAtHouse={() => engineRef.current?.sleepAtHouse()}
          onToggleCamera={() => engineRef.current?.toggleCameraView()}
          onExitHouse={() => engineRef.current?.exitHouse()}
        />
      )}

      {/* Tent / Campsite Modal */}
      {activeModal === 'tent' && (
        <TentModal
          save={currentSave}
          hud={hud}
          onTentRest={(mode) => engineRef.current?.tentRest(mode)}
          onCookFish={() => engineRef.current?.cookCampfireFish()}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* PC Graphics & Controls Settings Modal */}
      {activeModal === 'gfx' && (
        <GraphicsModal
          save={currentSave}
          initialTab={settingsTab}
          onSelectGfxMode={(mode) => engineRef.current?.setGraphicsPreset(mode)}
          onSelectGfxQuality={(q) => engineRef.current?.setGraphicsQuality(q)}
          onToggleGodRays={() => engineRef.current?.toggleGodRays()}
          onToggleAuto60Fps={() => engineRef.current?.toggleAuto60Fps()}
          onTogglePerfMonitor={() => engineRef.current?.togglePerfMonitor()}
          onChangeGfx={(patch) => engineRef.current?.setGraphicsSettings(patch)}
          onChangeFpsLimit={(limit) => engineRef.current?.setFpsLimit(limit)}
          onSelectControlMode={(m) => engineRef.current?.setControlMode(m)}
          onToggleCamera={() => engineRef.current?.toggleCameraView()}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Game Modals */}
      <Modals
        save={currentSave}
        hud={hud}
        activeModal={
          activeModal === 'map' || activeModal === 'col' || activeModal === 'bag' || activeModal === 'phone'
            ? activeModal
            : null
        }
        onCloseModal={() => setActiveModal(null)}
        onSelectLocation={(i) => engineRef.current?.selectLocation(i)}
        onSelectSeason={(i) => engineRef.current?.selectSeason(i)}
        onEatFood={(id) => engineRef.current?.eatFood(id)}
        onSleep={() => engineRef.current?.sleepUntilMorning()}
        onToggleSilentMode={() => engineRef.current?.toggleSilentMode()}
        onTriggerBossCall={() => engineRef.current?.triggerTestCall()}
        onResolveCatch={(action) => engineRef.current?.resolveCatch(action)}
        onSelectChum={(id) => engineRef.current?.selectChum(id)}
        onUseChum={(id) => engineRef.current?.useChum(id)}
        onInspectFish={(spIdx, w, fromCatch) => engineRef.current?.openFishInspect(spIdx, w, fromCatch)}
        onDismissNotification={(id) => engineRef.current?.dismissNotification(id)}
        onClearCall={() => engineRef.current?.clearCall()}
      />
    </div>
  );
}
