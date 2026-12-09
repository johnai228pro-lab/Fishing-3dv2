import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SAVE, QUESTS, SPECIES } from './data';
import {
  addShoreNoise,
  applyCatchToQuest,
  applyNeedDecay,
  buyHouseFurniture,
  canEnterWaterFromShore,
  clampHousePosition,
  clampOutdoorPosition,
  clampShopPosition,
  clampSwimPosition,
  computeCastDistance,
  computeFishWeights,
  computeHouseBonuses,
  computeRainbowVisibility,
  computeReleaseXp,
  computeRodCounterBonus,
  computeSellPrice,
  computeWaveSurface,
  computeWindSwayAngle,
  consumeFoodItem,
  cookFishAtCampfire,
  findNearestInteractable,
  findShopInteractable,
  getFishBagCapacity,
  getLevel,
  getMaxLineCapacity,
  getPcCooldownRemainingSec,
  getQualityProfile,
  gfxSettingsForQuality,
  sanitizeGfxSettings,
  nextGraphicsPreset,
  outdoorGroundHeight,
  pickSpeciesIndex,
  resolveControlScheme,
  sellAllFishBasket,
  shouldSpookFish,
  stepBuoyancy,
  stepFightPhysics,
  stepShoreNoise,
  tryUseHousePc,
  upgradeHouseShell,
} from './rules';

test('level scales with sqrt(xp / 40)', () => {
  assert.equal(getLevel(0), 1);
  assert.equal(getLevel(40), 2);
  assert.equal(getLevel(160), 3);
});

test('cast distance scales with power and rod tier', () => {
  assert.equal(computeCastDistance(0, 0), 6);
  assert.equal(computeCastDistance(1, 0), 28);
  assert.equal(computeCastDistance(1, 3), 52);
});

test('fish weights respect location saltwater vs freshwater and rod tier', () => {
  const lakeWeights = computeFishWeights({
    locIdx: 0,
    seasonIdx: 1,
    rodTier: 0,
    dist: 12,
    hour: 12,
    weatherIdx: 0,
    chumBoost: 0,
    inHotspot: false,
  });
  assert.equal(lakeWeights[5], 0);
  assert.equal(lakeWeights[6], 0);
  assert.equal(lakeWeights[7], 0);
  assert.ok(lakeWeights[0] > 0);
  assert.equal(lakeWeights[3], 0);

  const seaWeights = computeFishWeights({
    locIdx: 3,
    seasonIdx: 1,
    rodTier: 2,
    dist: 24,
    hour: 12,
    weatherIdx: 0,
    chumBoost: 10,
    inHotspot: true,
  });
  assert.equal(seaWeights[0], 0);
  assert.ok(seaWeights[5] > 0);
  assert.ok(seaWeights[7] > 0);
});

test('pickSpeciesIndex returns valid index matching cumulative weights', () => {
  const idx = pickSpeciesIndex([0, 10, 0, 30], 0.5);
  assert.equal(idx, 3);
  assert.equal(SPECIES[idx].n, 'Щука');
});

test('sell price and release xp apply combo streak multiplier', () => {
  const p0 = computeSellPrice({ speciesIdx: 0, weight: 1, locIdx: 0, level: 1, streak: 0 });
  const p5 = computeSellPrice({ speciesIdx: 0, weight: 1, locIdx: 0, level: 1, streak: 5 });
  assert.ok(p5 > p0);
  assert.ok(computeReleaseXp(2, 3) > computeReleaseXp(2, 0));
});

test('consumeFoodItem updates stats and decrements inventory', () => {
  const base = { ...DEFAULT_SAVE, hunger: 50, thirst: 50, energy: 50 };
  const { next, consumed } = consumeFoodItem(base, 'burger');
  assert.equal(consumed, true);
  assert.equal(next.inv.burger, 0);
  assert.equal(next.hunger, 100);
  assert.equal(next.energy, 64);

  const chumAttempt = consumeFoodItem(next, 'chum');
  assert.equal(chumAttempt.consumed, false);
});

test('needs decay lowers hunger/thirst and campfire restores energy gently', () => {
  const d1 = applyNeedDecay({ hunger: 50, thirst: 50, energy: 50 }, 1, false);
  assert.ok(d1.hunger < 50 && d1.thirst < 50 && d1.energy < 50);
  const dFire = applyNeedDecay({ hunger: 50, thirst: 50, energy: 50 }, 3, true);
  assert.ok(dFire.energy > 50);
});

test('quest progression completes and advances to next quest', () => {
  let state = { questIdx: 0, questProg: 0, money: 0, xp: 0 };
  for (let i = 0; i < QUESTS[0].need - 1; i++) {
    const res = applyCatchToQuest(state, 0, 1);
    assert.equal(res.completedReward, null);
    state = { questIdx: res.questIdx, questProg: res.questProg, money: res.money, xp: res.xp };
  }
  const done = applyCatchToQuest(state, 0, 1);
  assert.equal(done.completedReward, QUESTS[0].rew);
  assert.equal(done.questIdx, 1);
  assert.equal(done.questProg, 0);
});

test('wave surface slopes match numerical gradient and scale with wind', () => {
  const calm = computeWaveSurface(3.2, -7.4, 2.5, 0.1);
  const storm = computeWaveSurface(3.2, -7.4, 2.5, 1.0);
  assert.ok(Math.abs(storm.slopeX) > Math.abs(calm.slopeX));
  const eps = 0.001;
  const hx1 = computeWaveSurface(3.2 + eps, -7.4, 2.5, 0.5).height;
  const hx0 = computeWaveSurface(3.2 - eps, -7.4, 2.5, 0.5).height;
  const numSlopeX = (hx1 - hx0) / (2 * eps);
  const exactSlopeX = computeWaveSurface(3.2, -7.4, 2.5, 0.5).slopeX;
  assert.ok(Math.abs(numSlopeX - exactSlopeX) < 1e-4);
});

test('buoyancy spring settles smoothly toward target wave elevation', () => {
  let pos = -0.6;
  let vel = 0;
  for (let i = 0; i < 60; i++) {
    const res = stepBuoyancy(pos, vel, 0.12, 42, 7.5, 0.03);
    pos = res.pos;
    vel = res.vel;
  }
  assert.ok(Math.abs(pos - 0.12) < 0.03);
});

test('counter-leaning rod reduces tension, drains stamina faster, and graphics presets cycle rt->pt->off', () => {
  assert.equal(computeRodCounterBonus(-0.8, 1), 0.8);
  assert.equal(computeRodCounterBonus(0.8, 1), 0);

  const neutral = stepFightPhysics({
    dt: 0.04,
    tension: 0.55,
    fishStamina: 0.8,
    lineDist: 14,
    castDist: 22,
    fishWeight: 4,
    rodTier: 1,
    reelTier: 1,
    reeling: true,
    pulling: true,
    isJumping: false,
    fishPullDir: 1,
    rodLean: 0,
    tiredPenalty: 1,
    breakT: 0,
    slackT: 0,
  });
  const countered = stepFightPhysics({
    dt: 0.04,
    tension: 0.55,
    fishStamina: 0.8,
    lineDist: 14,
    castDist: 22,
    fishWeight: 4,
    rodTier: 1,
    reelTier: 1,
    reeling: true,
    pulling: true,
    isJumping: false,
    fishPullDir: 1,
    rodLean: -0.9,
    tiredPenalty: 1,
    breakT: 0,
    slackT: 0,
  });
  assert.ok(countered.tension < neutral.tension);
  assert.ok(countered.fishStamina < neutral.fishStamina);

  assert.equal(nextGraphicsPreset('rt'), 'pt');
  assert.equal(nextGraphicsPreset('pt'), 'off');
  assert.equal(nextGraphicsPreset('off'), 'rt');
});

test('shore noise spikes trigger fish spook above threshold and decay calmly', () => {
  const loud = addShoreNoise(0.2, 0.65);
  assert.ok(loud >= 0.8);
  assert.equal(shouldSpookFish(loud, 5), true);
  assert.equal(shouldSpookFish(0.25, 5), false);
  assert.ok(stepShoreNoise(loud, 2) < loud);
});

test('house construction, furniture upgrades, and bonuses work properly', () => {
  const rich: typeof DEFAULT_SAVE = {
    ...structuredClone(DEFAULT_SAVE),
    money: 5000,
  };
  const up = upgradeHouseShell(rich);
  assert.equal(up.upgraded, true);
  assert.equal(up.next.house.level, 1);

  const pcBuy = buyHouseFurniture(up.next, 'pc');
  assert.equal(pcBuy.bought, true);
  assert.equal(pcBuy.next.house.items.pc, 1);

  const trophyBuy = buyHouseFurniture(pcBuy.next, 'trophyWall');
  assert.equal(trophyBuy.bought, true);
  const bonuses = computeHouseBonuses({
    ...trophyBuy.next.house,
    pcForecastBoost: 60,
  });
  assert.ok(bonuses.xpMultiplier > 1);
  assert.ok(bonuses.energyDecayMul < 1);
  assert.ok(bonuses.biteSpeedBoost > 1);

  // PC 90s cooldown anti-dupe check
  const t0 = 1_700_000_000_000;
  const firstUse = tryUseHousePc(trophyBuy.next, t0);
  assert.equal(firstUse.used, true);
  assert.ok(firstUse.next.money > trophyBuy.next.money);
  assert.equal(getPcCooldownRemainingSec(firstUse.next.house, t0 + 30_000), 60);
  const dupeAttempt = tryUseHousePc(firstUse.next, t0 + 30_000);
  assert.equal(dupeAttempt.used, false);
  assert.equal(dupeAttempt.next.money, firstUse.next.money);
  const readyAgain = tryUseHousePc(firstUse.next, t0 + 91_000);
  assert.equal(readyAgain.used, true);
});

test('outdoor and indoor clamping, ground heights, and proximity interactables work properly', () => {
  const pierClamp = clampOutdoorPosition(4.5, 2.0);
  assert.equal(pierClamp.onPier, true);
  assert.ok(Math.abs(pierClamp.x) <= 1.25);

  // Walking off the front edge of the pier over open water is strictly blocked at z >= 1.2
  const pierEdge = clampOutdoorPosition(0, -3.5);
  assert.equal(pierEdge.onPier, true);
  assert.ok(pierEdge.z >= 1.2);
  assert.equal(outdoorGroundHeight(0, 3), 0.82);

  // Walking along shore off the pier stays on dry sand (z >= 7.85)
  const shoreEdge = clampOutdoorPosition(6.0, 7.85);
  assert.equal(shoreEdge.onPier, false);
  assert.ok(shoreEdge.z >= 7.85);

  const shoreClamp = clampOutdoorPosition(50, 50);
  assert.equal(shoreClamp.onPier, false);
  assert.ok(shoreClamp.x <= 14.2 && shoreClamp.z <= 15.6);

  const cabinInside = clampOutdoorPosition(-12, 13);
  assert.ok(cabinInside.x > -10 || cabinInside.z < 11);

  const houseClamp = clampHousePosition(20, -20);
  assert.ok(houseClamp.x <= 5.85 && houseClamp.z >= -4.55);

  const nearShop = findNearestInteractable(false, -6.4, 11.4, DEFAULT_SAVE.house.items);
  assert.equal(nearShop?.id, 'shop');

  const nearExit = findNearestInteractable(true, 0, 4.4, DEFAULT_SAVE.house.items);
  assert.equal(nearExit?.id, 'house_exit');
  const insideMid = findNearestInteractable(true, 0, 3.0, DEFAULT_SAVE.house.items);
  assert.equal(insideMid, null);

  const nearPc = findNearestInteractable(true, 2.8, -2.5, {
    ...DEFAULT_SAVE.house.items,
    pc: 1,
  });
  assert.equal(nearPc?.id, 'house_pc');
  assert.equal(nearPc?.title, 'Компьютер рыбака');
});

test('control scheme resolution and fjord species weights work as expected', () => {
  assert.equal(resolveControlScheme('mobile', 1440, false), 'mobile');
  assert.equal(resolveControlScheme('pc', 390, true), 'pc');
  assert.equal(resolveControlScheme('auto', 390, true), 'mobile');
  assert.equal(resolveControlScheme('auto', 1280, false), 'pc');

  const fjordWeights = computeFishWeights({
    locIdx: 4,
    seasonIdx: 1,
    rodTier: 3,
    dist: 30,
    hour: 8,
    weatherIdx: 0,
    chumBoost: 0,
    inHotspot: true,
  });
  assert.ok(fjordWeights[8] > 0);
  assert.ok(fjordWeights[9] > 0);
});

test('quality profiles scale texture size, shadows, water detail, and postprocessing cleanly', () => {
  const low = getQualityProfile('low');
  const med = getQualityProfile('medium');
  const ultra = getQualityProfile('ultra', true);

  assert.equal(low.textureSize, 256);
  assert.equal(low.bloomAllowed, false);
  assert.equal(low.aaEnabled, false);
  assert.equal(low.godRaysAllowed, false);
  assert.ok(low.waterDetail < med.waterDetail && med.waterDetail < ultra.waterDetail);

  assert.equal(med.textureSize, 512);
  assert.equal(med.shadowMapSize, 2048);
  assert.equal(med.bloomAllowed, true);
  assert.equal(med.aaEnabled, true);
  assert.ok(med.bloomThreshold >= 1.4 && med.bloomStrength <= 0.2);

  assert.equal(ultra.textureSize, 1024);
  assert.equal(ultra.shadowMapSize, 4096);
  assert.equal(ultra.reflectionMaxRes, 1536);
  assert.ok(ultra.bloomThreshold >= 1.3 && ultra.exposure <= 1.05);
});

test('rainbow visibility and wind sway respond smoothly to weather and sun', () => {
  assert.equal(computeRainbowVisibility(0.5, 2, 12), 0);
  assert.equal(computeRainbowVisibility(0.05, 0, 12), 0);
  assert.equal(computeRainbowVisibility(0.5, 0, 0), 0);
  const vis = computeRainbowVisibility(0.65, 0, 14);
  assert.ok(vis > 0.5 && vis <= 0.68);

  const calmSway = Math.abs(computeWindSwayAngle(1.0, 0.1, 0));
  const stormSway = Math.abs(computeWindSwayAngle(1.0, 1.0, 0));
  assert.ok(stormSway > calmSway);
});



test('graphics settings are clamped, validated and mapped from presets', () => {
  const base = gfxSettingsForQuality('medium', null, gfxSettingsForQuality('low', null, {} as never));
  assert.equal(base.renderScale, 1.15);
  assert.equal(base.reflectionRes, 256);
  assert.equal(gfxSettingsForQuality('ultra', null, base).reflectionRes, 512);
  assert.equal(gfxSettingsForQuality('max', null, base).reflectionRes, 768);
  assert.equal(gfxSettingsForQuality('max', null, base).aa, 'smaa');

  const dirty = sanitizeGfxSettings(
    { renderScale: 99, bloom: -3, vegetation: 0, aoIntensity: 7, aa: 'msaa', shadows: 'huge', reflectionRes: 999 },
    base
  );
  assert.equal(dirty.renderScale, 1.2); // Render Scale is capped at 1.2x since V7.2
  assert.equal(dirty.bloom, 0);
  assert.equal(dirty.vegetation, 0.2);
  assert.equal(dirty.aoIntensity, 1.5);
  assert.equal(dirty.aa, base.aa);
  assert.equal(dirty.shadows, base.shadows);
  assert.equal(dirty.reflectionRes, base.reflectionRes);

  const custom = { ...base, bloom: 0.5 };
  assert.equal(gfxSettingsForQuality('custom', custom, base).bloom, 0.5);
});

test('fish basket selling, campfire cooking, accelerated decay, shop walk and swim bounds', () => {
  assert.ok(getMaxLineCapacity(1, 2) > getMaxLineCapacity(1, 0));
  assert.ok(getFishBagCapacity(2) > getFishBagCapacity(0));

  const startState = {
    ...structuredClone(DEFAULT_SAVE),
    fishBag: [
      { id: 'f1', speciesIdx: 0, weight: 0.8, locIdx: 0, isRecord: false, sellPrice: 120 },
      { id: 'f2', speciesIdx: 2, weight: 3.1, locIdx: 0, isRecord: true, sellPrice: 310 },
    ],
  };

  const cooked = cookFishAtCampfire(startState);
  assert.equal(cooked.cooked, true);
  assert.equal(cooked.next.fishBag.length, 1);
  assert.equal(cooked.next.inv.grilledFish, 1);

  const sold = sellAllFishBasket(cooked.next);
  assert.equal(sold.count, 1);
  assert.equal(sold.earned, 310);
  assert.equal(sold.next.money, startState.money + 310);
  assert.equal(sold.next.fishBag.length, 0);

  const rest = applyNeedDecay({ hunger: 60, thirst: 60, energy: 60 }, 1, false);
  const sprintFight = applyNeedDecay({ hunger: 60, thirst: 60, energy: 60 }, 1, false, {
    sprinting: true,
    fighting: true,
  });
  assert.ok(sprintFight.hunger < rest.hunger && sprintFight.thirst < rest.thirst);

  const clampedShop = clampShopPosition(0, -1.6);
  assert.ok(clampedShop.z >= -0.55 || clampedShop.z <= -2.65 || Math.abs(clampedShop.x) >= 3.55);
  assert.equal(findShopInteractable(0, 0.2, 2, 430)?.id, 'shop_counter');
  assert.equal(findShopInteractable(0, 5.7, 0, 0)?.id, 'shop_exit');

  assert.equal(canEnterWaterFromShore(4.0, 7.9, 1), true);
  assert.equal(canEnterWaterFromShore(4.0, 7.9, 3), false);
  const swimSafe = clampSwimPosition(0, 4.0);
  assert.ok(Math.abs(swimSafe.x) >= 1.65 || swimSafe.z <= 0.75);
});
