export type FishingPhase =
  | 'idle'
  | 'charge'
  | 'fly'
  | 'wait'
  | 'nibble'
  | 'bite'
  | 'fight'
  | 'land'
  | 'shop'
  | 'house';

export type FightStage = 'reel' | 'jump';

export type GraphicsPreset = 'off' | 'rt' | 'pt';

export type GfxQuality = 'low' | 'medium' | 'high' | 'ultra' | 'max' | 'custom';

export type ShadowQuality = 'off' | 'low' | 'medium' | 'high'; // off / 512 / 1024 / 2048
export type WaterReflectionMode = 'basic' | 'sky' | 'planar';
export type AoMode = 'off' | 'low' | 'high';
export type AntiAliasMode = 'off' | 'fxaa' | 'smaa';
export type ColorGradeId = 'natural' | 'warm' | 'nordic' | 'summer' | 'vintage';

/** Frame-rate cap: 30 (battery saver), 60 (default, cooler GPU) or 0 = uncapped (120+ Hz monitors). */
export type FpsLimit = 0 | 30 | 60;

/** Every live-tunable graphics option. Persisted in the save (localStorage) and applied without reloading the scene. */
export interface GfxSettings {
  /** 0.70 – 1.75, relative render resolution (1.15 = default) */
  renderScale: number;
  shadows: ShadowQuality;
  waterReflections: WaterReflectionMode;
  /** planar reflection render-target side in px (256 Medium · 320 High · 512 Ultra · 768 Max) */
  reflectionRes: 256 | 320 | 384 | 512 | 768;
  ao: AoMode;
  /** N8AO intensity 0.0 – 1.5 */
  aoIntensity: number;
  /** grass & reed density, 0.2 – 1.0 */
  vegetation: number;
  /** bloom intensity 0.0 – 0.8 */
  bloom: number;
  aa: AntiAliasMode;
  grading: ColorGradeId;
  /** exposure multiplier 0.6 – 1.5 */
  exposure: number;
  /** saturation multiplier 0.5 – 1.5 */
  saturation: number;
  /** image sharpening strength 0.0 – 1.0 (contrast-adaptive sharpen after anti-aliasing) */
  sharpness: number;
}

export type ControlMode = 'auto' | 'mobile' | 'pc';

export type CameraView = 'first' | 'third';

export type InteractableId =
  | 'shop'
  | 'house'
  | 'tent'
  | 'house_exit'
  | 'house_pc'
  | 'house_bed'
  | 'house_kitchen'
  | 'house_tv'
  | 'shop_counter'
  | 'shop_rods'
  | 'shop_reels'
  | 'shop_food'
  | 'shop_gear'
  | 'shop_exit';

export interface InteractablePrompt {
  id: InteractableId;
  title: string;
  subtitle: string;
  keyHint: string;
}

export interface InspectFishState {
  speciesIdx: number;
  weight: number;
  isRecord: boolean;
  fromCatch: boolean;
}

export type ShopCategory =
  | 'rod'
  | 'line'
  | 'reel'
  | 'bait'
  | 'float'
  | 'sonar'
  | 'boat'
  | 'bag'
  | 'food';

export type HouseItemId = 'bed' | 'pc' | 'kitchen' | 'trophyWall' | 'tv';

export type FoodId =
  | 'bread'
  | 'burger'
  | 'steak'
  | 'stew'
  | 'grilledFish'
  | 'water'
  | 'tea'
  | 'coffee'
  | 'energy'
  | 'chum'
  | 'chumCarp'
  | 'chumPredator'
  | 'chumBottom';

export interface CatchRecord {
  n: number;
  rec: number;
}

export interface CaughtBasketItem {
  id: string;
  speciesIdx: number;
  weight: number;
  locIdx: number;
  isRecord: boolean;
  sellPrice: number;
}

export interface HouseState {
  level: number;
  items: Record<HouseItemId, number>;
  pcForecastBoost: number;
  pcLastUsedAt: number;
}

export interface SaveState {
  money: number;
  xp: number;
  rod: number;
  line: number;
  reel: number;
  bait: number;
  float: number;
  sonar: number;
  boat: number;
  bag: number;
  caught: Record<string, CatchRecord>;
  fishBag: CaughtBasketItem[];
  activeChum: FoodId;
  inv: Record<FoodId, number>;
  hunger: number;
  thirst: number;
  energy: number;
  lic: number[];
  loc: number;
  season: number;
  rt: boolean;
  gfxMode: GraphicsPreset;
  gfxQuality: GfxQuality;
  /** currently applied graphics options (preset values or the player's own) */
  gfx: GfxSettings;
  /** last «Своя» configuration, restored when the player picks the custom preset again */
  gfxCustom: GfxSettings | null;
  /** frame limiter; independent of the quality presets, so switching a preset never resets it */
  fpsLimit: FpsLimit;
  /** automatically disables heavy passes (N8AO -> GodRays -> SMAA) if 2s avg FPS < 50 */
  auto60Fps: boolean;
  /** displays compact FPS, frame time (ms) and Draw Calls overlay */
  showPerfMonitor: boolean;
  godRays: boolean;
  bloom: boolean;
  silentMode: boolean;
  sound: boolean;
  controlMode: ControlMode;
  cameraView: CameraView;
  questIdx: number;
  questProg: number;
  streak: number;
  house: HouseState;
}

export interface FishSpecies {
  n: string;
  w: [number, number];
  p: number;
  rar: number;
  dep: [number, number];
  act: (hour: number) => number;
  min: number;
  loc?: number;
  col: string;
  belly: string;
  spot: boolean;
  fact: string;
}

export interface FoodItem {
  n: string;
  h: number;
  t: number;
  e: number;
  c: number;
  d: string;
  isChum?: boolean;
  chumGroup?: 'all' | 'carp' | 'predator' | 'bottom';
  buffSec?: number;
}

export interface LocationDef {
  n: string;
  d: string;
  lic: number;
  wc: number;
  mul: Record<string, number>;
  p: number;
  wb: number;
  sea?: boolean;
}

export interface SeasonDef {
  n: string;
  e: string;
  land: number;
  tree: number;
  hill: number;
  leaf: number;
}

export interface QuestDef {
  t: string;
  need: number;
  rew: number;
  check: (sp: FishSpecies, weight: number) => number;
}

export interface LootDef {
  n: string;
  d: string;
  m: number;
  item: FoodId | null;
}

export interface HouseLevelDef {
  title: string;
  desc: string;
  cost: number;
  energySaveBonus: number;
}

export interface HouseItemDef {
  id: HouseItemId;
  icon: string;
  title: string;
  desc: string;
  costs: number[];
  tierNames: string[];
  bonusLabel: string;
}

export interface HudSnapshot {
  screen: 'title' | 'playing';
  phase: FishingPhase;
  cameraView: CameraView;
  isOnPier: boolean;
  playerSpeed: number;
  nearInteractable: InteractablePrompt | null;
  inspectFish: InspectFishState | null;
  fightStage: FightStage;
  fishStamina: number;
  fishPullDir: -1 | 0 | 1;
  rodLean: number;
  castPower: number;
  castPreviewDist: number;
  tension: number;
  lineDistance: number;
  twitchCooldown: number;
  noiseLevel: number;
  sneezeTimer: number;
  hour: number;
  weatherIdx: number;
  weatherName: string;
  windStrength: number;
  inShop: boolean;
  inHouse: boolean;
  isSwimming: boolean;
  isDiving: boolean;
  canSwimToggle: boolean;
  oxygen: number;
  tiredDebuff: boolean;
  staminaRegenBoost: number;
  fishBagCount: number;
  fishBagMax: number;
  fishBagTotalValue: number;
  activeChum: FoodId;
  depthMeters: number;
  bigFishChance: number;
  shopTab: ShopCategory;
  chumBoost: number;
  inHotspot: boolean;
  mosquitoVisible: boolean;
  mosquitoPos: { left: number; top: number };
  radarText: string | null;
  radarColor: string;
  hint: string;
  mainLabel: string;
  pendingCatch: {
    kind: 'fish';
    speciesIdx: number;
    weight: number;
    newRecord: boolean;
    sellPrice: number;
    releaseXp: number;
    comboMul: number;
  } | {
    kind: 'loot';
    loot: LootDef;
  } | null;
  notifications: Array<{ id: number; icon: string; title: string; body: string }>;
  incomingCall: { caller: string; line: string } | null;
  toast: string | null;
  perfStats: {
    fps: number;
    frameMs: number;
    drawCalls: number;
    autoDowngradeLevel: number;
  };
}
