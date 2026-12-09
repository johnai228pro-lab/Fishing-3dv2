import {
  BAG_CAP,
  BOAT_BONUS,
  DEFAULT_SAVE,
  FOODS,
  GFX_PRESETS,
  HOUSE_ITEMS,
  HOUSE_LEVELS,
  LINE_CAP,
  LOCATIONS,
  MOBILE_BALANCED_GFX,
  PC_COOLDOWN_MS,
  QUESTS,
  ROD_CAP,
  SEASON_MUL,
  SPECIES,
} from './data';
import type {
  CameraView,
  CaughtBasketItem,
  ControlMode,
  FoodId,
  FpsLimit,
  GfxQuality,
  GfxSettings,
  GraphicsPreset,
  HouseItemId,
  HouseState,
  InteractablePrompt,
  SaveState,
} from './types';

export interface WaveSurfaceSample {
  height: number;
  slopeX: number;
  slopeZ: number;
  pitch: number;
  roll: number;
}

export function computeWaveSurface(
  x: number,
  z: number,
  t: number,
  wind: number
): WaveSurfaceSample {
  const amp = 0.045 + Math.max(0, wind) * 0.24;
  const p1 = x * 0.25 + t * 1.35;
  const p2 = z * 0.31 - t * 1.08;
  const p3 = (x - z) * 0.36 + t * 2.05;

  const height =
    amp * (Math.sin(p1) * 0.52 + Math.cos(p2) * 0.44 + Math.sin(p3) * 0.24);
  const slopeX = amp * (0.25 * 0.52 * Math.cos(p1) + 0.36 * 0.24 * Math.cos(p3));
  const slopeZ = amp * (-0.31 * 0.44 * Math.sin(p2) - 0.36 * 0.24 * Math.cos(p3));

  return {
    height,
    slopeX,
    slopeZ,
    pitch: Math.atan(slopeZ),
    roll: -Math.atan(slopeX),
  };
}

export function stepBuoyancy(
  current: number,
  vel: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number
): { pos: number; vel: number } {
  const stepDt = Math.min(0.05, Math.max(0.0001, dt));
  const accel = (target - current) * stiffness - vel * damping;
  const nextVel = vel + accel * stepDt;
  const nextPos = current + nextVel * stepDt;
  return { pos: nextPos, vel: nextVel };
}

export function computeRodCounterBonus(
  rodLean: number,
  fishPullDir: -1 | 0 | 1
): number {
  if (fishPullDir === 0) return 0;
  // Leaning the rod opposite the fish's surge direction gives mechanical leverage
  if (rodLean * fishPullDir < -0.05) {
    return Math.min(1, Math.abs(rodLean));
  }
  return 0;
}

export function getMaxLineCapacity(rodTier: number, lineTier = 0): number {
  const rodCap = ROD_CAP[rodTier] ?? ROD_CAP[0];
  const lineCap = LINE_CAP[lineTier] ?? LINE_CAP[0];
  return Math.round(Math.max(rodCap, rodCap * 0.65 + lineCap * 0.6));
}

export function getFishBagCapacity(bagTier: number): number {
  return BAG_CAP[bagTier] ?? BAG_CAP[0];
}

export interface FightStepInput {
  dt: number;
  tension: number;
  fishStamina: number;
  lineDist: number;
  castDist: number;
  fishWeight: number;
  rodTier: number;
  lineTier?: number;
  reelTier: number;
  reeling: boolean;
  pulling: boolean;
  isJumping: boolean;
  fishPullDir: -1 | 0 | 1;
  rodLean: number;
  tiredPenalty: number;
  breakT: number;
  slackT: number;
}

export interface FightStepOutput {
  tension: number;
  fishStamina: number;
  lineDist: number;
  breakT: number;
  slackT: number;
  counterBonus: number;
  outcome: 'ongoing' | 'break' | 'slack' | 'landed';
}

export function stepFightPhysics(input: FightStepInput): FightStepOutput {
  const dt = Math.min(0.05, Math.max(0.001, input.dt));
  const cap = getMaxLineCapacity(input.rodTier, input.lineTier ?? 0);
  const weightRatio = Math.min(1.25, input.fishWeight / Math.max(1, cap));
  const counterBonus = computeRodCounterBonus(input.rodLean, input.fishPullDir);
  const staminaScale = 0.45 + 0.55 * Math.max(0, Math.min(1, input.fishStamina));

  const jumpTension = input.isJumping ? (input.reeling ? 0.46 : 0.14) : 0;
  const pullTension = input.pulling ? (0.18 + 0.36 * weightRatio) * staminaScale : 0;
  const reelTension = input.reeling ? (input.isJumping ? 0.52 : 0.42) : 0.04;
  const dragRelief = Math.min(0.09, input.reelTier * 0.025);
  const counterRelief = counterBonus * 0.22 + (input.pulling ? dragRelief : 0);

  const targetTension = Math.max(
    0.02,
    reelTension + pullTension + jumpTension - counterRelief
  );
  const tension =
    input.tension + (targetTension - input.tension) * Math.min(1, dt * 5.2);

  let fishStamina = input.fishStamina;
  if (tension >= 0.28 && tension <= 0.84) {
    const drainRate = 0.085 + counterBonus * 0.09 + (input.reeling ? 0.05 : 0);
    fishStamina = Math.max(0, fishStamina - drainRate * dt);
  } else if (tension < 0.14) {
    fishStamina = Math.min(1, fishStamina + 0.03 * dt);
  }

  let lineDist = input.lineDist;
  const fatigueBoost = 1 + (1 - fishStamina) * 0.7;
  if (input.reeling && !input.isJumping) {
    const pullResist = input.pulling ? 0.34 : 1.05;
    lineDist -=
      3.5 *
      (1 + input.reelTier * 0.32) *
      input.tiredPenalty *
      fatigueBoost *
      pullResist *
      (1 + counterBonus * 0.35) *
      dt;
  } else if (input.pulling) {
    lineDist += dt * (0.75 + weightRatio * 1.15) * staminaScale * (1 - counterBonus * 0.45);
  }
  lineDist = Math.min(lineDist, input.castDist + 4);

  let breakT = input.breakT;
  if (tension > 0.96) {
    breakT += dt;
  } else {
    breakT = Math.max(0, breakT - dt * 1.4);
  }

  let slackT = input.slackT;
  if (tension < 0.08) {
    slackT += dt;
  } else {
    slackT = 0;
  }

  let outcome: FightStepOutput['outcome'] = 'ongoing';
  if (breakT > 0.45) {
    outcome = 'break';
  } else if (slackT > 2.2) {
    outcome = 'slack';
  } else if (lineDist <= 2.5 || (fishStamina <= 0.01 && lineDist <= 4.2)) {
    outcome = 'landed';
  }

  return {
    tension,
    fishStamina,
    lineDist,
    breakT,
    slackT,
    counterBonus,
    outcome,
  };
}

export interface QualityProfile {
  textureSize: 256 | 512 | 1024 | 2048;
  shadowMapSize: 1024 | 2048 | 4096 | 8192;
  pixelRatioCap: number;
  waterDetail: number;
  reflectionMaxRes: number;
  reflectionScale: number;
  bloomAllowed: boolean;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  exposure: number;
  godRaysAllowed: boolean;
  vignetteOpacity: number;
  aaEnabled: boolean;
  label: string;
}

export function getQualityProfile(quality: GfxQuality, ptEnabled = false): QualityProfile {
  if (quality === 'high' || quality === 'custom') {
    // «Высокая»: 1024 shadows come from GfxSettings; textures stay 512 so Android WebView memory is safe.
    return {
      textureSize: 512,
      shadowMapSize: 2048,
      pixelRatioCap: 1.2,
      waterDetail: 0.85,
      reflectionMaxRes: 1024,
      reflectionScale: 0.9,
      bloomAllowed: true,
      bloomStrength: ptEnabled ? 0.13 : 0.1,
      bloomThreshold: 1.5,
      bloomRadius: 0.3,
      exposure: ptEnabled ? 1.0 : 0.97,
      godRaysAllowed: true,
      vignetteOpacity: 0.3,
      aaEnabled: true,
      label: quality === 'custom' ? 'Своя (ручная настройка)' : 'Высокая (512px PBR · 2048px тени)',
    };
  }
  if (quality === 'low') {
    return {
      textureSize: 256,
      shadowMapSize: 1024,
      pixelRatioCap: 1.0,
      waterDetail: 0.35,
      reflectionMaxRes: 512,
      reflectionScale: 0.5,
      bloomAllowed: false,
      bloomStrength: 0,
      bloomThreshold: 1.05,
      bloomRadius: 0.3,
      exposure: 0.94,
      godRaysAllowed: false,
      vignetteOpacity: 0,
      aaEnabled: false,
      label: 'Низкая (256px · макс. FPS)',
    };
  }
  if (quality === 'max') {
    return {
      textureSize: 2048,
      shadowMapSize: 4096,
      pixelRatioCap: 1.2,
      waterDetail: 1.0,
      reflectionMaxRes: 2048,
      reflectionScale: 1.0,
      bloomAllowed: true,
      bloomStrength: ptEnabled ? 0.15 : 0.12,
      bloomThreshold: 1.45,
      bloomRadius: 0.32,
      exposure: ptEnabled ? 1.02 : 0.98,
      godRaysAllowed: true,
      vignetteOpacity: 0.34,
      aaEnabled: true,
      label: 'Максимум (2048px PBR · 768px RT)',
    };
  }
  if (quality === 'ultra') {
    return {
      textureSize: 1024,
      shadowMapSize: ptEnabled ? 4096 : 2048,
      pixelRatioCap: 1.2,
      waterDetail: 1.0,
      reflectionMaxRes: 1536,
      reflectionScale: 1.0,
      bloomAllowed: true,
      bloomStrength: ptEnabled ? 0.15 : 0.12,
      bloomThreshold: 1.45,
      bloomRadius: 0.32,
      exposure: ptEnabled ? 1.02 : 0.98,
      godRaysAllowed: true,
      vignetteOpacity: 0.34,
      aaEnabled: true,
      label: 'Ультра (1024px PBR · 512px RT)',
    };
  }
  return {
    textureSize: 512,
    shadowMapSize: 2048,
    pixelRatioCap: 1.2,
    waterDetail: 0.72,
    reflectionMaxRes: 1024,
    reflectionScale: 0.85,
    bloomAllowed: true,
    bloomStrength: ptEnabled ? 0.11 : 0.09,
    bloomThreshold: 1.55,
    bloomRadius: 0.28,
    exposure: ptEnabled ? 0.99 : 0.96,
    godRaysAllowed: true,
    vignetteOpacity: 0.28,
    aaEnabled: true,
    label: 'Средняя (512px PBR · 2048px тени)',
  };
}

export function computeRainbowVisibility(
  sunHeight: number,
  weatherIdx: number,
  postRainTimer: number
): number {
  if (weatherIdx >= 2 || sunHeight <= 0.1 || postRainTimer <= 0) return 0;
  const sunFade = Math.min(1, (sunHeight - 0.1) / 0.35);
  const rainFade = Math.min(1, postRainTimer / 8);
  return Math.max(0, Math.min(0.68, sunFade * rainFade * 0.68));
}

export function computeWindSwayAngle(t: number, wind: number, phase = 0): number {
  const amp = 0.025 + Math.min(1.4, Math.max(0, wind)) * 0.11;
  return (Math.sin(t * 2.1 + phase) + Math.sin(t * 4.3 + phase * 1.7) * 0.25) * amp;
}

export function nextGraphicsPreset(current: GraphicsPreset): GraphicsPreset {
  if (current === 'rt') return 'pt';
  if (current === 'pt') return 'off';
  return 'rt';
}

export function getLevel(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 40)) + 1;
}

export function getComboMultiplier(streak: number): number {
  return 1 + Math.min(Math.max(0, streak), 8) * 0.1;
}

export function computeCastDistance(power: number, rodTier: number): number {
  const clampedPower = Math.max(0, Math.min(1, power));
  return 6 + clampedPower * (22 + Math.max(0, rodTier) * 8);
}

export function computeWindDrift(
  dist: number,
  windDir: number,
  windStrength: number
): number {
  return windDir * windStrength * dist * 0.12;
}

export function computeFishWeights(params: {
  locIdx: number;
  seasonIdx: number;
  rodTier: number;
  dist: number;
  hour: number;
  weatherIdx: number;
  chumBoost: number;
  chumKind?: FoodId;
  boatTier?: number;
  inHotspot: boolean;
}): number[] {
  const loc = LOCATIONS[params.locIdx] ?? LOCATIONS[0];
  const depth = Math.min(
    1,
    Math.max(0, (params.dist - 6) / (22 + params.rodTier * 8))
  );
  const seasonMul = SEASON_MUL[params.seasonIdx] ?? SEASON_MUL[1];
  const boatTrophyBonus = BOAT_BONUS[params.boatTier ?? 0] ?? 0;
  const chumGroup = params.chumBoost > 0 ? FOODS[params.chumKind ?? 'chum']?.chumGroup ?? 'all' : null;

  return SPECIES.map((sp) => {
    if (params.rodTier < sp.min) return 0;
    if (Boolean(sp.loc) !== Boolean(loc.sea)) return 0;
    let weight =
      sp.act(params.hour) *
      (depth >= sp.dep[0] && depth <= sp.dep[1] ? 1 : 0.2) *
      (params.weatherIdx >= 2 ? 1.3 : 1) *
      (loc.mul[sp.n] ?? 1) *
      (seasonMul[sp.n] ?? 1);
    if ((params.chumBoost > 0 || params.inHotspot) && sp.rar >= 2) {
      weight *= 1.6 + boatTrophyBonus;
    } else if (boatTrophyBonus > 0 && sp.rar >= 3) {
      weight *= 1 + boatTrophyBonus;
    }
    if (chumGroup === 'carp' && (sp.n === 'Карп' || sp.n === 'Окунь')) {
      weight *= 2.35;
    } else if (
      chumGroup === 'predator' &&
      (sp.n === 'Щука' || sp.n === 'Форель' || sp.n === 'Лосось' || sp.n === 'Тунец')
    ) {
      weight *= 2.35;
    } else if (
      chumGroup === 'bottom' &&
      (sp.n === 'Сом' || sp.n === 'Камбала' || sp.n === 'Палтус')
    ) {
      weight *= 2.45;
    }
    return weight;
  });
}

export function pickSpeciesIndex(
  weights: number[],
  randomValue = Math.random()
): number {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return 0;
  let cursor = Math.min(0.999999, Math.max(0, randomValue)) * total;
  for (let i = 0; i < weights.length; i++) {
    cursor -= weights[i];
    if (cursor <= 0) return i;
  }
  return 0;
}

export function computeSellPrice(params: {
  speciesIdx: number;
  weight: number;
  locIdx: number;
  level: number;
  streak: number;
}): number {
  const sp = SPECIES[params.speciesIdx] ?? SPECIES[0];
  const loc = LOCATIONS[params.locIdx] ?? LOCATIONS[0];
  const comboMul = getComboMultiplier(params.streak);
  return Math.round(
    params.weight * sp.p * loc.p * (1 + 0.03 * params.level) * comboMul
  );
}

export function computeReleaseXp(weight: number, streak: number): number {
  const comboMul = getComboMultiplier(streak);
  return Math.round((15 + weight * 8) * comboMul);
}

export interface NeedDecayOpts {
  sprinting?: boolean;
  fighting?: boolean;
  swimming?: boolean;
  regenBoost?: boolean;
}

export function applyNeedDecay(
  state: Pick<SaveState, 'hunger' | 'thirst' | 'energy'>,
  seasonIdx: number,
  nearCampfire = false,
  opts?: NeedDecayOpts
): { hunger: number; thirst: number; energy: number } {
  const thirstMul = seasonIdx === 1 ? 1.32 : 1;
  const hungerMul = seasonIdx === 3 ? 1.32 : 1;
  const activityMul =
    (opts?.sprinting ? 1.95 : 1) *
    (opts?.fighting ? 2.15 : 1) *
    (opts?.swimming ? 2.35 : 1);
  const regenDelta = opts?.regenBoost ? 0.45 : 0;
  const energyDelta = (nearCampfire ? 0.12 : -0.4 * (opts?.fighting ? 1.65 : opts?.swimming ? 1.55 : 1)) + regenDelta;
  return {
    hunger: Math.max(0, state.hunger - 0.45 * hungerMul * activityMul),
    thirst: Math.max(0, state.thirst - 0.58 * thirstMul * activityMul),
    energy: Math.min(100, Math.max(0, state.energy + energyDelta)),
  };
}

export function consumeFoodItem(
  state: SaveState,
  foodId: FoodId
): { next: SaveState; consumed: boolean; buffSec: number } {
  const item = FOODS[foodId];
  const currentCount = state.inv[foodId] || 0;
  if (!item || item.isChum || currentCount <= 0) {
    return { next: state, consumed: false, buffSec: 0 };
  }
  return {
    consumed: true,
    buffSec: item.buffSec ?? 0,
    next: {
      ...state,
      inv: {
        ...state.inv,
        [foodId]: currentCount - 1,
      },
      hunger: Math.min(100, Math.max(0, state.hunger + item.h)),
      thirst: Math.min(100, Math.max(0, state.thirst + item.t)),
      energy: Math.min(100, Math.max(0, state.energy + item.e)),
    },
  };
}

export function getFishBagTotalValue(fishBag: CaughtBasketItem[]): number {
  let sum = 0;
  for (const item of fishBag) {
    sum += item.sellPrice || 0;
  }
  return sum;
}

export function sellAllFishBasket(state: SaveState): {
  next: SaveState;
  count: number;
  earned: number;
} {
  if (!state.fishBag.length) {
    return { next: state, count: 0, earned: 0 };
  }
  const earned = getFishBagTotalValue(state.fishBag);
  return {
    count: state.fishBag.length,
    earned,
    next: {
      ...state,
      money: state.money + earned,
      fishBag: [],
    },
  };
}

export function sellSingleFishFromBasket(
  state: SaveState,
  fishId: string
): { next: SaveState; sold: CaughtBasketItem | null } {
  const idx = state.fishBag.findIndex((f) => f.id === fishId);
  if (idx < 0) return { next: state, sold: null };
  const sold = state.fishBag[idx];
  const nextBag = state.fishBag.slice();
  nextBag.splice(idx, 1);
  return {
    sold,
    next: {
      ...state,
      money: state.money + sold.sellPrice,
      fishBag: nextBag,
    },
  };
}

export function cookFishAtCampfire(state: SaveState): {
  next: SaveState;
  cooked: boolean;
  usedFromBag: boolean;
  reason?: string;
} {
  if (state.fishBag.length > 0) {
    // Use the lightest non-record fish (or lightest overall) from the basket
    let pickIdx = 0;
    for (let i = 1; i < state.fishBag.length; i++) {
      if (state.fishBag[i].weight < state.fishBag[pickIdx].weight) {
        pickIdx = i;
      }
    }
    const nextBag = state.fishBag.slice();
    nextBag.splice(pickIdx, 1);
    return {
      cooked: true,
      usedFromBag: true,
      next: {
        ...state,
        fishBag: nextBag,
        inv: {
          ...state.inv,
          grilledFish: (state.inv.grilledFish || 0) + 1,
        },
      },
    };
  }
  return {
    cooked: false,
    usedFromBag: false,
    next: state,
    reason: 'В садке нет рыбы! Поймай рыбу и положи в садок, чтобы пожарить на костре.',
  };
}

export function applyCatchToQuest(
  state: Pick<SaveState, 'questIdx' | 'questProg' | 'money' | 'xp'>,
  speciesIdx: number,
  weight: number
): {
  questIdx: number;
  questProg: number;
  money: number;
  xp: number;
  completedReward: number | null;
} {
  const quest = QUESTS[state.questIdx % QUESTS.length];
  const sp = SPECIES[speciesIdx] ?? SPECIES[0];
  const nextProg = state.questProg + quest.check(sp, weight);
  if (nextProg >= quest.need) {
    return {
      questIdx: state.questIdx + 1,
      questProg: 0,
      money: state.money + quest.rew,
      xp: state.xp + 45,
      completedReward: quest.rew,
    };
  }
  return {
    questIdx: state.questIdx,
    questProg: nextProg,
    money: state.money,
    xp: state.xp,
    completedReward: null,
  };
}

export function stepShoreNoise(current: number, dt: number): number {
  return Math.max(0, Math.min(1, current - dt * 0.085));
}

export function addShoreNoise(current: number, spike: number): number {
  return Math.max(0, Math.min(1, current + spike));
}

export function shouldSpookFish(noiseAfterSpike: number, biteRemaining: number): boolean {
  return noiseAfterSpike >= 0.78 || (noiseAfterSpike >= 0.58 && biteRemaining < 2.4);
}

export function computeHouseBonuses(house: HouseState): {
  xpMultiplier: number;
  energyDecayMul: number;
  biteSpeedBoost: number;
} {
  const levelDef = HOUSE_LEVELS[house.level] ?? HOUSE_LEVELS[0];
  const tvReduction = (house.items.tv || 0) * 0.1;
  const energyDecayMul = Math.max(0.45, 1 - levelDef.energySaveBonus - tvReduction);
  const xpMultiplier = 1 + (house.items.trophyWall || 0) * 0.15;
  const biteSpeedBoost = house.pcForecastBoost > 0 ? 1.28 : 1;
  return { xpMultiplier, energyDecayMul, biteSpeedBoost };
}

export function upgradeHouseShell(state: SaveState): {
  next: SaveState;
  upgraded: boolean;
  reason?: string;
} {
  const nextLv = state.house.level + 1;
  const def = HOUSE_LEVELS[nextLv];
  if (!def) {
    return { next: state, upgraded: false, reason: 'Максимальный уровень дома!' };
  }
  if (state.money < def.cost) {
    return { next: state, upgraded: false, reason: 'Не хватает рублей!' };
  }
  return {
    upgraded: true,
    next: {
      ...state,
      money: state.money - def.cost,
      house: {
        ...state.house,
        level: nextLv,
      },
    },
  };
}

export function buyHouseFurniture(
  state: SaveState,
  itemId: HouseItemId
): {
  next: SaveState;
  bought: boolean;
  tierName?: string;
  reason?: string;
} {
  const def = HOUSE_ITEMS.find((x) => x.id === itemId);
  if (!def) return { next: state, bought: false, reason: 'Предмет не найден' };
  const currentTier = state.house.items[itemId] || 0;
  if (currentTier >= def.costs.length) {
    return { next: state, bought: false, reason: 'Уже максимальный уровень!' };
  }
  const cost = def.costs[currentTier];
  if (state.money < cost) {
    return { next: state, bought: false, reason: 'Не хватает рублей!' };
  }
  return {
    bought: true,
    tierName: def.tierNames[currentTier],
    next: {
      ...state,
      money: state.money - cost,
      house: {
        ...state.house,
        items: {
          ...state.house.items,
          [itemId]: currentTier + 1,
        },
      },
    },
  };
}

export function getPcCooldownRemainingSec(house: HouseState, nowMs = Date.now()): number {
  const last = typeof house.pcLastUsedAt === 'number' && Number.isFinite(house.pcLastUsedAt) ? house.pcLastUsedAt : 0;
  if (last <= 0 || last > nowMs + 5000) {
    return last > nowMs + 5000 ? Math.ceil(PC_COOLDOWN_MS / 1000) : 0;
  }
  const remainingMs = Math.max(0, last + PC_COOLDOWN_MS - nowMs);
  return Math.ceil(remainingMs / 1000);
}

export function tryUseHousePc(
  state: SaveState,
  nowMs = Date.now()
): { next: SaveState; used: boolean; bonus: number; cooldownSec: number; reason?: string } {
  const pcTier = state.house.items.pc || 0;
  if (pcTier <= 0) {
    return {
      next: state,
      used: false,
      bonus: 0,
      cooldownSec: 0,
      reason: 'Сначала купите Компьютер (ПК) в интерьер!',
    };
  }
  const cooldownSec = getPcCooldownRemainingSec(state.house, nowMs);
  if (cooldownSec > 0) {
    return {
      next: state,
      used: false,
      bonus: 0,
      cooldownSec,
      reason: `⏳ Компьютер занят анализом! Подождите ${cooldownSec} сек.`,
    };
  }
  const bonus = 35 + pcTier * 25;
  return {
    used: true,
    bonus,
    cooldownSec: Math.ceil(PC_COOLDOWN_MS / 1000),
    next: {
      ...state,
      money: state.money + bonus,
      house: {
        ...state.house,
        pcForecastBoost: 120,
        pcLastUsedAt: nowMs,
      },
    },
  };
}

export function resolveControlScheme(
  mode: ControlMode,
  viewportWidth: number,
  hasTouch: boolean
): 'mobile' | 'pc' {
  if (mode === 'mobile') return 'mobile';
  if (mode === 'pc') return 'pc';
  return viewportWidth < 860 || (hasTouch && viewportWidth < 1100) ? 'mobile' : 'pc';
}

function pushOutOfRect(
  x: number,
  z: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): { x: number; z: number } {
  if (x <= minX || x >= maxX || z <= minZ || z >= maxZ) {
    return { x, z };
  }
  const dLeft = x - minX;
  const dRight = maxX - x;
  const dTop = z - minZ;
  const dBot = maxZ - z;
  const m = Math.min(dLeft, dRight, dTop, dBot);
  if (m === dLeft) return { x: minX, z };
  if (m === dRight) return { x: maxX, z };
  if (m === dTop) return { x, z: minZ };
  return { x, z: maxZ };
}

export function outdoorGroundHeight(x: number, z: number): number {
  if (z < 7.6 && Math.abs(x) <= 1.55) return 0.82;
  if (z < 8.6 && Math.abs(x) <= 1.75) {
    const t = Math.max(0, Math.min(1, (z - 7.6) / 1.0));
    return 0.82 * (1 - t) + 0.45 * t;
  }
  return 0.45 + Math.max(0, (z - 8.6) * 0.018);
}

export function clampOutdoorPosition(
  x: number,
  z: number
): { x: number; z: number; onPier: boolean } {
  // Strictly keep pier walking inside the wooden plank deck & between rope railings (never over water!)
  if (z < 7.85) {
    return {
      x: Math.max(-1.24, Math.min(1.24, x)),
      z: Math.max(1.2, z),
      onPier: true,
    };
  }
  let cx = Math.max(-14.2, Math.min(14.2, x));
  let cz = Math.max(7.85, Math.min(15.6, z));

  // Keep shore clear of Shop kiosk (-6.8, 9.4), Cabin (-12.2, 13.3), Tent (10.2, 11.4), Campfire (8.6, 9.5)
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -8.5, -5.0, 7.85, 11.1));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -14.5, -9.8, 10.6, 15.8));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, 8.7, 12.6, 9.8, 13.6));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, 7.65, 9.55, 8.55, 10.45));

  return {
    x: cx,
    z: cz,
    onPier: cz <= 8.25 && Math.abs(cx) <= 1.35,
  };
}

export function clampHousePosition(x: number, z: number): { x: number; z: number } {
  let cx = Math.max(-5.85, Math.min(5.85, x));
  let cz = Math.max(-4.55, Math.min(4.85, z));
  // Match exact houseScene.ts furniture footprints:
  // Bed (-3.75, -2.5), PC desk (3.2, -4.15), Kitchen (-4.35, -0.15), Sofa/TV (4.15, -1.4)
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -5.2, -2.55, -3.9, -1.2));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, 1.9, 4.7, -5.0, -3.15));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -5.3, -3.35, -1.25, 1.05));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, 2.9, 5.3, -2.55, -0.15));
  return { x: cx, z: cz };
}

export function clampShopPosition(x: number, z: number): { x: number; z: number } {
  let cx = Math.max(-6.8, Math.min(6.8, x));
  let cz = Math.max(-4.9, Math.min(6.05, z));
  // Keep clear of main counter (-3.55..3.55, -2.65..-0.55), side barrels, fridge (5.2..7.2, -4.1..-1.8), fireplace (-6.7..-3.7, -6.5..-4.2)
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -3.55, 3.55, -2.65, -0.55));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -4.75, -3.1, -2.4, -1.05));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, 3.1, 4.75, -2.4, -1.05));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, 5.15, 7.25, -4.15, -1.75));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -6.7, -3.7, -6.5, -4.2));
  // Display racks inside shop hall: left rod rack (-4.8..-3.5, 1.1..2.5), right reel table (2.9..4.3, 0.8..2.2), gear stand (-5.3..-3.9, 3.1..4.5)
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -4.85, -3.45, 1.15, 2.45));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, 2.95, 4.35, 0.85, 2.2));
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -5.3, -3.9, 3.1, 4.5));
  return { x: cx, z: cz };
}

export function findShopInteractable(
  relX: number,
  relZ: number,
  fishBagCount: number,
  fishBagValue: number
): InteractablePrompt | null {
  const candidates: Array<{
    id: InteractablePrompt['id'];
    x: number;
    z: number;
    r: number;
    title: string;
    subtitle: string;
  }> = [
    {
      id: 'shop_counter',
      x: 0,
      z: 0.15,
      r: 2.25,
      title: fishBagCount > 0 ? `Прилавок Артура · Продать улов (${fishBagValue} ₽)` : 'Прилавок Артура',
      subtitle:
        fishBagCount > 0
          ? `Сдать ${fishBagCount} рыб или открыть общий каталог`
          : 'Пообщаться с Артуром и открыть витрину',
    },
    {
      id: 'shop_rods',
      x: -3.2,
      z: 1.8,
      r: 2.0,
      title: 'Стенд: Удилища и Лески',
      subtitle: 'Подобрать прочный бланк и плетёнку',
    },
    {
      id: 'shop_reels',
      x: 2.6,
      z: 1.5,
      r: 2.0,
      title: 'Витрина: Катушки и Эхолоты',
      subtitle: 'Фрикционные катушки и глубокомеры',
    },
    {
      id: 'shop_food',
      x: 4.7,
      z: -1.1,
      r: 2.35,
      title: 'Холодильник: Еда и Прикормка',
      subtitle: 'Термос с чаем, тушёнка, вода и прикормка',
    },
    {
      id: 'shop_gear',
      x: -3.5,
      z: 3.8,
      r: 2.0,
      title: 'Угол туриста: Лодка, Рюкзак, Поплавки',
      subtitle: 'Вместительный садок, лодка и снасти',
    },
    {
      id: 'shop_exit',
      x: 0,
      z: 5.75,
      r: 1.65,
      title: 'Выйти на берег',
      subtitle: 'Вернуться к озеру и причалу',
    },
  ];
  let best: InteractablePrompt | null = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(relX - c.x, relZ - c.z);
    if (d <= c.r && d < bestDist) {
      bestDist = d;
      best = { id: c.id, title: c.title, subtitle: c.subtitle, keyHint: 'E' };
    }
  }
  return best;
}

export function canEnterWaterFromShore(x: number, z: number, seasonIdx: number): boolean {
  if (seasonIdx === 3) return false;
  return Math.abs(x) > 1.75 && z >= 7.5 && z <= 8.55;
}

export function clampSwimPosition(x: number, z: number): { x: number; z: number; exitedWater: boolean } {
  let cx = Math.max(-17.5, Math.min(17.5, x));
  let cz = Math.max(-16.5, Math.min(8.35, z));
  // Keep clear of the pier wooden support footprint when swimming beside it
  ({ x: cx, z: cz } = pushOutOfRect(cx, cz, -1.65, 1.65, 0.75, 7.95));
  const exitedWater = cz >= 8.12 && Math.abs(cx) > 1.75;
  return { x: cx, z: cz, exitedWater };
}

export function findNearestInteractable(
  inHouse: boolean,
  relX: number,
  relZ: number,
  houseItems: HouseState['items']
): InteractablePrompt | null {
  if (inHouse) {
    const candidates: Array<{
      id: InteractablePrompt['id'];
      x: number;
      z: number;
      r: number;
      title: string;
      subtitle: string;
    }> = [
      {
        id: 'house_exit',
        x: 0,
        z: 5.05,
        r: 1.45,
        title: 'Выйти на берег',
        subtitle: 'Вернуться к озеру и причалу',
      },
      {
        id: 'house_pc',
        x: 2.8,
        z: -2.6,
        r: 2.45,
        title: houseItems.pc > 0 ? 'Компьютер рыбака' : 'Место под ПК',
        subtitle:
          houseItems.pc > 0
            ? 'Проверить прогноз клёва и загрузить улов'
            : 'Купить компьютер в меню дома',
      },
      {
        id: 'house_bed',
        x: -2.3,
        z: -2.2,
        r: 2.4,
        title: houseItems.bed > 0 ? 'Кровать — поспать' : 'Угол для сна',
        subtitle:
          houseItems.bed > 0
            ? 'Восстановить 100% бодрости до утра'
            : 'Установить кровать в меню дома',
      },
      {
        id: 'house_kitchen',
        x: -2.9,
        z: 0.25,
        r: 2.3,
        title: houseItems.kitchen > 0 ? 'Кухня — приготовить еду' : 'Кухонный угол',
        subtitle:
          houseItems.kitchen > 0
            ? 'Горячий ужин и кофе (+45 сытость/жажда)'
            : 'Установить плиту в меню дома',
      },
      {
        id: 'house_tv',
        x: 2.55,
        z: -0.95,
        r: 2.3,
        title: 'Обустроить интерьер',
        subtitle: 'Открыть улучшения дома и мебели',
      },
    ];
    let best: InteractablePrompt | null = null;
    let bestDist = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(relX - c.x, relZ - c.z);
      if (d <= c.r && d < bestDist) {
        bestDist = d;
        best = { id: c.id, title: c.title, subtitle: c.subtitle, keyHint: 'E' };
      }
    }
    return best;
  }

  const outdoorCandidates: Array<{
    id: InteractablePrompt['id'];
    x: number;
    z: number;
    r: number;
    title: string;
    subtitle: string;
  }> = [
    {
      id: 'shop',
      x: -6.4,
      z: 11.4,
      r: 2.8,
      title: 'Лавка Капитана Артура',
      subtitle: 'Снасти, прикормка, еда и лицензии',
    },
    {
      id: 'house',
      x: -9.5,
      z: 12.6,
      r: 2.9,
      title: 'Войти в дом рыбака',
      subtitle: 'Прогуляться внутри, ПК, кровать и кухня',
    },
    {
      id: 'tent',
      x: 8.6,
      z: 11.4,
      r: 2.8,
      title: 'Палатка и костёр',
      subtitle: 'Отдохнуть, поспать или перемотать время',
    },
  ];
  let best: InteractablePrompt | null = null;
  let bestDist = Infinity;
  for (const c of outdoorCandidates) {
    const d = Math.hypot(relX - c.x, relZ - c.z);
    if (d <= c.r && d < bestDist) {
      bestDist = d;
      best = { id: c.id, title: c.title, subtitle: c.subtitle, keyHint: 'E' };
    }
  }
  return best;
}

const clampNum = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

let mobileDeviceCache: boolean | null = null;

/** Phone / tablet / Android WebView (Capacitor). A touch laptop with a mouse is not counted. Cached after the first call. */
export function isMobileDevice(): boolean {
  if (mobileDeviceCache !== null) return mobileDeviceCache;
  let res = false;
  try {
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      const coarse =
        typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      res = /Android|iPhone|iPad|iPod|Mobile|Capacitor/i.test(ua) || (navigator.maxTouchPoints > 0 && coarse);
    }
  } catch {
    res = false;
  }
  mobileDeviceCache = res;
  return res;
}

export function sanitizeFpsLimit(v: unknown, fallback: FpsLimit = 60): FpsLimit {
  return v === 0 || v === 30 || v === 60 ? v : fallback;
}

/** Validates untrusted (localStorage) graphics options; anything missing or out of range falls back. */
export function sanitizeGfxSettings(raw: unknown, fallback: GfxSettings): GfxSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof GfxSettings, unknown>>;
  const pick = <T extends string>(v: unknown, allowed: readonly T[], fb: T): T =>
    typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fb;
  const res =
    r.reflectionRes === 256 ||
    r.reflectionRes === 320 ||
    r.reflectionRes === 384 ||
    r.reflectionRes === 512 ||
    r.reflectionRes === 768
      ? r.reflectionRes
      : fallback.reflectionRes;
  return {
    renderScale: clampNum(r.renderScale, 0.7, 1.2, fallback.renderScale),
    shadows: pick(r.shadows, ['off', 'low', 'medium', 'high'] as const, fallback.shadows),
    waterReflections: pick(r.waterReflections, ['basic', 'sky', 'planar'] as const, fallback.waterReflections),
    reflectionRes: res,
    ao: pick(r.ao, ['off', 'low', 'high'] as const, fallback.ao),
    aoIntensity: clampNum(r.aoIntensity, 0, 1.5, fallback.aoIntensity),
    vegetation: clampNum(r.vegetation, 0.2, 1, fallback.vegetation),
    bloom: clampNum(r.bloom, 0, 0.8, fallback.bloom),
    aa: pick(r.aa, ['off', 'fxaa', 'smaa'] as const, fallback.aa),
    grading: pick(r.grading, ['natural', 'warm', 'nordic', 'summer', 'vintage'] as const, fallback.grading),
    exposure: clampNum(r.exposure, 0.6, 1.5, fallback.exposure),
    saturation: clampNum(r.saturation, 0.5, 1.5, fallback.saturation),
    sharpness: clampNum(r.sharpness, 0, 1, fallback.sharpness),
  };
}

/** Option values a quality id stands for (custom → the player's own saved set). */
export function gfxSettingsForQuality(quality: GfxQuality, custom: GfxSettings | null, current: GfxSettings): GfxSettings {
  if (quality === 'custom') return { ...(custom ?? current) };
  return { ...GFX_PRESETS[quality] };
}

export function loadSaveState(): SaveState {
  try {
    const raw = localStorage.getItem('fish3d_rt');
    if (!raw) return freshSave();
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    const validGfx: GraphicsPreset =
      parsed.gfxMode === 'off' || parsed.gfxMode === 'rt' || parsed.gfxMode === 'pt'
        ? parsed.gfxMode
        : parsed.rt === false
        ? 'off'
        : 'rt';
    const rawQuality = parsed.gfxQuality as string | undefined;
    const validQuality: GfxQuality =
      rawQuality === 'low' ||
      rawQuality === 'medium' ||
      rawQuality === 'high' ||
      rawQuality === 'ultra' ||
      rawQuality === 'max' ||
      rawQuality === 'custom'
        ? rawQuality
        : 'medium';
    const presetBase: GfxSettings = validQuality === 'custom' ? DEFAULT_SAVE.gfx : GFX_PRESETS[validQuality];
    const validGfxSettings = sanitizeGfxSettings(parsed.gfx, presetBase);
    const validGfxCustom = parsed.gfxCustom ? sanitizeGfxSettings(parsed.gfxCustom, DEFAULT_SAVE.gfx) : null;
    const validControl: ControlMode =
      parsed.controlMode === 'auto' ||
      parsed.controlMode === 'mobile' ||
      parsed.controlMode === 'pc'
        ? parsed.controlMode
        : 'auto';
    const validCamera: CameraView =
      parsed.cameraView === 'first' || parsed.cameraView === 'third'
        ? parsed.cameraView
        : 'first';
    const parsedHouse = parsed.house as Partial<HouseState> | undefined;
    const rawBag = Array.isArray(parsed.fishBag) ? parsed.fishBag : [];
    const fishBag: CaughtBasketItem[] = rawBag
      .filter(
        (x): x is CaughtBasketItem =>
          Boolean(x) &&
          typeof x.id === 'string' &&
          typeof x.speciesIdx === 'number' &&
          typeof x.weight === 'number' &&
          typeof x.sellPrice === 'number'
      )
      .slice(0, 40);
    const validChum: FoodId =
      parsed.activeChum === 'chum' ||
      parsed.activeChum === 'chumCarp' ||
      parsed.activeChum === 'chumPredator' ||
      parsed.activeChum === 'chumBottom'
        ? parsed.activeChum
        : 'chum';

    return {
      ...DEFAULT_SAVE,
      ...parsed,
      line: clampNum(parsed.line, 0, LINE_CAP.length - 1, 0),
      boat: clampNum(parsed.boat, 0, BOAT_BONUS.length - 1, 0),
      bag: clampNum(parsed.bag, 0, BAG_CAP.length - 1, 0),
      fishBag,
      activeChum: validChum,
      gfxMode: validGfx,
      gfxQuality: validQuality,
      gfx: validGfxSettings,
      gfxCustom: validGfxCustom,
      fpsLimit: sanitizeFpsLimit(parsed.fpsLimit),
      auto60Fps: typeof parsed.auto60Fps === 'boolean' ? parsed.auto60Fps : isMobileDevice(),
      showPerfMonitor: typeof parsed.showPerfMonitor === 'boolean' ? parsed.showPerfMonitor : false,
      controlMode: validControl,
      cameraView: validCamera,
      godRays: typeof parsed.godRays === 'boolean' ? parsed.godRays : true,
      bloom: typeof parsed.bloom === 'boolean' ? parsed.bloom : true,
      silentMode: typeof parsed.silentMode === 'boolean' ? parsed.silentMode : false,
      rt: validGfx !== 'off',
      inv: {
        ...DEFAULT_SAVE.inv,
        ...(parsed.inv ?? {}),
      },
      house: {
        level: typeof parsedHouse?.level === 'number' ? Math.max(0, Math.min(3, parsedHouse.level)) : 0,
        pcForecastBoost: typeof parsedHouse?.pcForecastBoost === 'number' ? Math.max(0, parsedHouse.pcForecastBoost) : 0,
        pcLastUsedAt:
          typeof parsedHouse?.pcLastUsedAt === 'number' && Number.isFinite(parsedHouse.pcLastUsedAt)
            ? Math.max(0, Math.min(Date.now(), parsedHouse.pcLastUsedAt))
            : 0,
        items: {
          ...DEFAULT_SAVE.house.items,
          ...(parsedHouse?.items ?? {}),
        },
      },
      caught: parsed.caught ?? {},
      lic: Array.isArray(parsed.lic) && parsed.lic.length ? parsed.lic : [0],
    };
  } catch {
    return freshSave();
  }
}

/** Brand-new profile. On phones the first launch gets the balanced mobile graphics set (shown as «Своя»). */
function freshSave(): SaveState {
  const save = structuredClone(DEFAULT_SAVE);
  if (isMobileDevice()) {
    save.gfxQuality = 'custom';
    save.gfx = { ...MOBILE_BALANCED_GFX };
    save.gfxCustom = { ...MOBILE_BALANCED_GFX };
    save.auto60Fps = true;
  }
  return save;
}

export function persistSaveState(state: SaveState): void {
  try {
    localStorage.setItem('fish3d_rt', JSON.stringify(state));
  } catch {
    // ignore storage quota failures
  }
}
