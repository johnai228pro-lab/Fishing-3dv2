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

export type GfxQuality = 'low' | 'medium' | 'ultra' | 'max';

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
  | 'house_tv';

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

export type ShopCategory = 'rod' | 'reel' | 'bait' | 'float' | 'sonar' | 'food';

export type HouseItemId = 'bed' | 'pc' | 'kitchen' | 'trophyWall' | 'tv';

export type FoodId =
  | 'bread'
  | 'burger'
  | 'steak'
  | 'water'
  | 'coffee'
  | 'energy'
  | 'chum';

export interface CatchRecord {
  n: number;
  rec: number;
}

export interface HouseState {
  level: number;
  items: Record<HouseItemId, number>;
  pcForecastBoost: number;
}

export interface SaveState {
  money: number;
  xp: number;
  rod: number;
  reel: number;
  bait: number;
  float: number;
  sonar: number;
  caught: Record<string, CatchRecord>;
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
}
