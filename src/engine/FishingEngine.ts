import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  DepthOfFieldEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  FXAAEffect,
  GodRaysEffect,
  KernelSize,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  type Pass,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LightProbeGenerator } from 'three/examples/jsm/lights/LightProbeGenerator.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import {
  BOAT_BONUS,
  CALLER_SCRIPTS,
  FOODS,
  HOUSE_LEVELS,
  LOCATIONS,
  NOTIFICATIONS,
  SEASONS,
  SHOP_CATALOG,
  SPECIES,
  WEATHER_MODES,
} from '../game/data';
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
  computeSellPrice,
  computeWindDrift,
  computeWindSwayAngle,
  consumeFoodItem,
  cookFishAtCampfire,
  findNearestInteractable,
  findShopInteractable,
  getFishBagCapacity,
  getFishBagTotalValue,
  getLevel,
  getMaxLineCapacity,
  getQualityProfile,
  gfxSettingsForQuality,
  nextGraphicsPreset,
  outdoorGroundHeight,
  isMobileDevice,
  persistSaveState,
  pickSpeciesIndex,
  sanitizeFpsLimit,
  sanitizeGfxSettings,
  sellAllFishBasket,
  sellSingleFishFromBasket,
  shouldSpookFish,
  stepBuoyancy,
  stepFightPhysics,
  stepShoreNoise,
  tryUseHousePc,
  upgradeHouseShell,
} from '../game/rules';
import type {
  CameraView,
  ControlMode,
  FightStage,
  FishingPhase,
  FoodId,
  ColorGradeId,
  FpsLimit,
  GfxQuality,
  GfxSettings,
  GraphicsPreset,
  HouseItemId,
  HudSnapshot,
  InspectFishState,
  InteractablePrompt,
  LootDef,
  SaveState,
  ShopCategory,
} from '../game/types';
import { soundEngine } from './audio';
import { createHouseEnvironment } from './houseScene';
import {
  animateFlyingBirdRig,
  animatePlayerRig,
  buildFishermanCabin,
  buildFishMesh,
  buildFlyingBirdRig,
  buildHorizonVillage,
  buildMountainRidgeMesh,
  buildPineTreeGeometry,
  buildPlayerRig,
  buildReedGeometry,
  buildGrassGeometry,
  buildRockGeometry,
  softBoxGeometry,
  buildRodRig,
  buildRowboat,
  buildSpruceTreeGeometry,
  buildWillowTreeGeometry,
  stdMat,
  type FlyingBirdRig,
  type HorizonVillageRig,
  type PlayerRig,
  type RowboatRig,
} from './models';
import { createShopEnvironment } from './shopScene';
import {
  disposePbrSet,
  upgradeBumpToNormalMaps,
  makeBarkTextures,
  makeBrushedMetalTextures,
  applyPolyHaven,
  applyTriplanarWet,
  applyUnderwaterCaustics,
  enableEonDiffuse,
  sharedWorldEnvUniforms,
  makeCausticsTexture,
  makeGodRayTexture,
  makeHaloTexture,
  makeLilyPadTextures,
  makeRockTextures,
  makeRainbowTexture,
  makeSeamlessWaterNormal,
  makeSoftParticleTexture,
  makeStoneTextures,
  makeTentFabricTextures,
  makeTerrainTextures,
  makeWoodTextures,
  type PbrTextureSet,
} from './textures';
import { createWaterSystem, waveHeightAt, waveSurfaceAt } from './water';

interface GradeTemplate {
  shadow: [number, number, number];
  high: [number, number, number];
  contrast: number;
  sat: number;
  fade: number;
  grain: number;
}

/** Color-grading templates: split-toning (shadow / highlight tint), S-curve contrast, saturation, lifted blacks, film grain. */
const GRADE_TEMPLATES: Record<ColorGradeId, GradeTemplate> = {
  natural: { shadow: [0.98, 1.0, 1.02], high: [1.02, 1.0, 0.98], contrast: 0.16, sat: 1.05, fade: 0, grain: 0 },
  warm: { shadow: [0.97, 0.98, 1.0], high: [1.12, 1.02, 0.86], contrast: 0.24, sat: 1.08, fade: 0, grain: 0 },
  nordic: { shadow: [0.84, 0.97, 1.14], high: [0.92, 1.0, 1.1], contrast: 0.2, sat: 0.8, fade: 0.01, grain: 0 },
  summer: { shadow: [0.95, 1.02, 1.0], high: [1.05, 1.03, 0.92], contrast: 0.18, sat: 1.3, fade: 0, grain: 0 },
  vintage: { shadow: [1.04, 1.0, 0.88], high: [1.08, 0.99, 0.84], contrast: 0.14, sat: 0.78, fade: 0.05, grain: 0.035 },
};

const CINEMA_GRADE_FRAG = /* glsl */ `
uniform float uStrength;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform float uContrast;
uniform float uSaturation;
uniform float uFade;
uniform float uGrain;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = max(inputColor.rgb, vec3(0.0));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 tint = mix(uShadowTint, uHighTint, smoothstep(0.18, 0.85, l));
  c = clamp(mix(c, c * tint, uStrength), 0.0, 1.0);
  vec3 sc = c * c * (3.0 - 2.0 * c);
  c = mix(c, sc, uContrast * uStrength);
  c = uFade + c * (1.0 - uFade);
  float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l2), c, uSaturation);
  float n = fract(sin(dot(uv * vec2(1237.1, 947.3) + time, vec2(12.9898, 78.233))) * 43758.5453);
  c += (n - 0.5) * uGrain;
  outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
}
`;

class CinemaGradeEffect extends Effect {
  public strengthUniform: THREE.Uniform<number>;
  private shadowU = new THREE.Uniform(new THREE.Vector3(1, 1, 1));
  private highU = new THREE.Uniform(new THREE.Vector3(1, 1, 1));
  private contrastU = new THREE.Uniform(0.16);
  private satU = new THREE.Uniform(1.05);
  private fadeU = new THREE.Uniform(0);
  private grainU = new THREE.Uniform(0);
  constructor(strength = 0.75) {
    const uStrength = new THREE.Uniform(strength);
    const uShadow = new THREE.Uniform(new THREE.Vector3(1, 1, 1));
    const uHigh = new THREE.Uniform(new THREE.Vector3(1, 1, 1));
    const uContrast = new THREE.Uniform(0.16);
    const uSat = new THREE.Uniform(1.05);
    const uFade = new THREE.Uniform(0);
    const uGrain = new THREE.Uniform(0);
    super('CinemaGradeEffect', CINEMA_GRADE_FRAG, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uStrength', uStrength],
        ['uShadowTint', uShadow],
        ['uHighTint', uHigh],
        ['uContrast', uContrast],
        ['uSaturation', uSat],
        ['uFade', uFade],
        ['uGrain', uGrain],
      ]),
    });
    this.strengthUniform = uStrength;
    this.shadowU = uShadow;
    this.highU = uHigh;
    this.contrastU = uContrast;
    this.satU = uSat;
    this.fadeU = uFade;
    this.grainU = uGrain;
  }

  /** Applies a template plus the player's own saturation multiplier. */
  public setLook(id: ColorGradeId, saturation: number) {
    const t = GRADE_TEMPLATES[id] ?? GRADE_TEMPLATES.natural;
    (this.shadowU.value as THREE.Vector3).set(t.shadow[0], t.shadow[1], t.shadow[2]);
    (this.highU.value as THREE.Vector3).set(t.high[0], t.high[1], t.high[2]);
    this.contrastU.value = t.contrast;
    this.satU.value = t.sat * saturation;
    this.fadeU.value = t.fade;
    this.grainU.value = t.grain;
  }
}

const SANITIZE_FRAG = /* glsl */ `
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  // NaN / Inf compare false with everything, so this also catches them on drivers that fold isnan() away
  if (!(c.r < 1.0e5 && c.g < 1.0e5 && c.b < 1.0e5)) c = vec3(0.0);
  c = clamp(c, 0.0, 48.0); // also tames HalfFloat "fireflies" (sun glints) that would flood the bloom mip chain
  outputColor = vec4(c, inputColor.a);
}
`;

/**
 * Removes NaN / Inf / absurdly bright pixels from the HDR buffer before bloom. A single bad pixel from the scene
 * (water glint, specular spike, normalize(0)) is spread by the bloom mip chain over the whole screen and shows
 * up as a one-frame black flash while moving or turning the camera.
 */
class SanitizeHdrEffect extends Effect {
  constructor() {
    super('SanitizeHdrEffect', SANITIZE_FRAG, { blendFunction: BlendFunction.NORMAL });
  }
}

const SHARPEN_FRAG = /* glsl */ `
uniform float uSharpness;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  vec3 n = texture2D(inputBuffer, uv + vec2(0.0, -texelSize.y)).rgb;
  vec3 s = texture2D(inputBuffer, uv + vec2(0.0, texelSize.y)).rgb;
  vec3 e = texture2D(inputBuffer, uv + vec2(texelSize.x, 0.0)).rgb;
  vec3 w = texture2D(inputBuffer, uv + vec2(-texelSize.x, 0.0)).rgb;
  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx = max(c, max(max(n, s), max(e, w)));
  // Contrast-adaptive sharpening (AMD CAS-like): flat areas get more, already-contrasty edges less, so no halos
  vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.0001)), 0.0, 1.0));
  float peak = -1.0 / mix(8.0, 4.0, clamp(uSharpness, 0.0, 1.0));
  vec3 k = amp * peak;
  vec3 res = (c + (n + s + e + w) * k) / (1.0 + 4.0 * k);
  outputColor = vec4(clamp(res, 0.0, 1.0), inputColor.a);
}
`;

/** Final-stage image sharpening (runs after tone mapping and anti-aliasing, in its own pass). */
class SharpenEffect extends Effect {
  public sharpnessUniform: THREE.Uniform<number>;
  constructor(sharpness = 0.35) {
    const u = new THREE.Uniform(sharpness);
    super('SharpenEffect', SHARPEN_FRAG, {
      attributes: EffectAttribute.CONVOLUTION,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([['uSharpness', u]]),
    });
    this.sharpnessUniform = u;
  }
}

const EXPOSURE_FRAG = /* glsl */ `
uniform float uExposure;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = vec4(inputColor.rgb * uExposure, inputColor.a);
}
`;

/** Linear exposure multiplier applied to the HDR image before tone mapping. */
class ExposureEffect extends Effect {
  public exposureUniform: THREE.Uniform<number>;
  constructor(exposure = 1) {
    const u = new THREE.Uniform(exposure);
    super('ExposureEffect', EXPOSURE_FRAG, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([['uExposure', u]]),
    });
    this.exposureUniform = u;
  }
}

const SHADOW_MAP_SIZES = { low: 512, medium: 1024, high: 2048 } as const;

const PHASE_HINT: Record<FishingPhase, string> = {
  idle: 'WASD — ходьба · Shift — бег · V — 1/3 лицо · [F] Войти в воду · Зажми Пробел — заброс',
  charge: 'Наведи кольцо заброса и отпусти кнопку',
  fly: '',
  wait: 'Следи за поплавком · [R] Подтвичить наживку · Не шуми у берега!',
  nibble: 'Потычка… подожди, пока поведёт под воду!',
  bite: 'КЛЮЁТ! Жми ПОДСЕЧЬ!',
  fight: 'Тяни [Пробел] · Отводи удилище [A / D] против рывков рыбы!',
  land: '',
  shop: 'WASD — гулять по лавке Артура · [E] Витрина / продажа улова',
  house: 'WASD — гулять по дому · V — 1/3 лицо · [E] Действие',
};

const PHASE_LABEL: Record<FishingPhase, string> = {
  idle: 'ЗАБРОС',
  charge: 'ОТПУСТИ',
  fly: '…',
  wait: 'СМОТАТЬ',
  nibble: 'ЖДИ…',
  bite: 'ПОДСЕЧЬ!',
  fight: 'ТЯНУТЬ',
  land: '…',
  shop: '…',
  house: '…',
};

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/** GI cube faces: lookX, lookY, lookZ, upX, upY, upZ (+X, -X, +Y, -Y, +Z, -Z; WebGL cube convention). */
const GI_FACE_LOOK: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [1, 0, 0, 0, -1, 0],
  [-1, 0, 0, 0, -1, 0],
  [0, 1, 0, 0, 0, 1],
  [0, -1, 0, 0, 0, -1],
  [0, 0, 1, 0, -1, 0],
  [0, 0, -1, 0, -1, 0],
];

export class FishingEngine {
  private container: HTMLElement;
  private onStateUpdate: (save: SaveState, hud: HudSnapshot) => void;
  private save: SaveState;
  private isSoftwareGl: boolean;
  private maxAniso: number;
  private loadedTexSize: number;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private cam: THREE.PerspectiveCamera;
  private pmremGen: THREE.PMREMGenerator;
  private pmremEnvScene: THREE.Scene;
  private pmremSky: Sky;
  private giCubeRT: THREE.WebGLCubeRenderTarget;
  private giCubeCam: THREE.CubeCamera;
  private giProbe: THREE.LightProbe;
  private roomEnvTex: THREE.Texture;
  private dynamicEnvTex: THREE.Texture | null = null;
  /** render target that owns dynamicEnvTex: it (not just the texture) must be disposed, or the framebuffer leaks */
  private dynamicEnvRT: THREE.WebGLRenderTarget | null = null;
  private lastPmremElev = -99;
  private lastPmremT = -99;
  private readonly isMobile = isMobileDevice();
  private lastFrameTs = 0;

  // Display refresh measurement for the frame limiter (see sampleVsync / onFrame)
  private static readonly REFRESH_RATES = [48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240];
  private readonly vsyncRing = new Float32Array(30);
  private readonly vsyncScratch = new Float32Array(30);
  private vsyncCount = 0;
  private vsyncPrevTs = 0;
  private vsyncMs = 0; // measured refresh interval of the display; 0 until known

  // Staged GI capture: one cube face per frame instead of six scene renders in a single frame
  // GPU texture pre-upload queue: textures are otherwise uploaded the first time a material is drawn, i.e. the moment
  // the camera turns towards it (freeze + FPS drop). Drained a couple per frame, see pumpTextureQueue().
  private readonly texQueued = new WeakSet<THREE.Texture>();
  private readonly texQueue: THREE.Texture[] = [];
  private giStage = -1; // -1 idle, 0..5 next face, 6 = PMREM + probe
  private readonly giFaceCams: THREE.PerspectiveCamera[] = [];

  private water: ReturnType<typeof createWaterSystem>;
  private waterNormTex: THREE.CanvasTexture;
  private shopEnv: ReturnType<typeof createShopEnvironment>;
  private houseEnv!: ReturnType<typeof createHouseEnvironment>;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private n8aoPass: N8AOPostPass | null = null;
  private godRaysPass: EffectPass | null = null;
  private godRaysEffect: GodRaysEffect | null = null;
  private hdrPass: EffectPass | null = null;
  private bloomEffect: BloomEffect | null = null;
  private toneMappingEffect: ToneMappingEffect | null = null;
  private gradeEffect: CinemaGradeEffect | null = null;
  private vignetteEffect: VignetteEffect | null = null;
  private smaaPass: EffectPass | null = null;
  private sharpenPass: EffectPass | null = null;
  private sanitizeEffect: SanitizeHdrEffect | null = null;
  private sharpenEffect: SharpenEffect | null = null;
  private hdrHasFxaa = false;
  private fxaaEffect: FXAAEffect | null = null;
  private exposureEffect: ExposureEffect | null = null;
  private frameNo = 0;
  private readonly lastShadowBoat = new THREE.Vector2(1e6, 1e6);
  private gfxApplyTimer = 0;
  private reflectionHide: THREE.Object3D[] | null = null;
  private smaaEffect: SMAAEffect | null = null;
  private dofPass: EffectPass | null = null;
  private dofEffect: DepthOfFieldEffect | null = null;
  private dofFocusTarget = new THREE.Vector3();
  private godRaySunMesh!: THREE.Mesh;
  private shadowsDirty = true;
  private lastShadowPos = new THREE.Vector3();
  private lastShadowClock = -99;
  private rodRig: ReturnType<typeof buildRodRig>;

  private frameId = 0;
  private disposed = false;
  private lastPerf = performance.now();
  private hudEmitClock = 0;
  private camShake = 0;
  private camFov = 58;
  private prevTension = 0.2;
  private sprayBurstCooldown = 0;
  private autoDowngradeLevel: 0 | 1 | 2 | 3 = 0;
  private autoFpsTime = 0;
  private autoFpsFrames = 0;
  private autoFpsCooldown = 2.5;
  private dispFpsTime = 0;
  private dispFpsFrames = 0;
  private dispFps = 60;
  private dispFrameMs = 16.7;
  private dispDrawCalls = 0;
  private readonly _bobberPosU = new THREE.Vector3(0, 0, 0);
  private readonly _lineEntryU = new THREE.Vector4(0, 0, 0, 0);
  private prevBobX = 0;
  private prevBobZ = 0;
  private lineMotionSmooth = 0;

  // World & time state
  private screen: 'title' | 'playing' = 'title';
  private phase: FishingPhase = 'idle';
  private fightStage: FightStage = 'reel';
  private fishStamina = 1;
  private fishPullDir: -1 | 0 | 1 = 0;
  private rodLean = 0;
  private fightJumpT = 0;
  private nextJumpCooldown = 5;
  private twitchCooldown = 0;
  private twitchAnimT = 0;
  private castPower = 0;
  private castPreviewDist = 0;
  private castDir = 1;
  private reeling = false;
  private yaw = 0;
  private targetYaw = 0;
  private targetPlayerPitch = -0.12;
  private camRotatingTimer = 0;
  private tension = 0.2;
  private lineDist = 0;
  private castDist = 0;
  private castT = 0;
  private biteT = 0;
  private nibbleT = 0;
  private biteWin = 0;
  private pull = false;
  private pullT = 0;
  private breakT = 0;
  private slackT = 0;
  private dragClickT = 0;
  private bobY = 0;
  private bobVelY = 0;
  private fishSweepX = 0;
  private fishSweepVel = 0;
  private boatPitch = 0;
  private boatRoll = 0;
  private farBoatWakeT = 0;
  private thunderTimerId = 0;
  private fishIdx = 0;
  private fishWeight = 1;
  private isLoot = false;
  private chumBoost = 0;
  private inHotspot = false;
  private newRec = false;
  private landT = 0;
  private hour = 8.4;
  private t = 0;
  private weatherIdx = 0;
  private wind = 0.12;
  private windDir = Math.random() < 0.5 ? -1 : 1;
  private weatherClock = 55;
  private needClock = 0;
  private warnCooldown = 0;
  private distractDelay = 34;
  private notifyClock = 18;
  private mosqTimer = 0;
  private mosqPos = { left: 45, top: 35 };
  private birdT = 3;
  private nightSoundT = 8;
  private frogT = 6;
  private gullT = 0;
  private flash = 0;
  private ripT = 0;
  private hotspotTimer = 28;
  private jfTimer = 11;
  private jfLife = 0;
  private jfX = 0;
  private jfZ = -16;
  private shootT = 14;
  private shootActive = 0;

  private inShop = false;
  private inHouse = false;
  private shopTab: ShopCategory = 'rod';

  // Free-roaming player state (pier, shoreline boardwalk, shop interior, house interior, swimming/diving)
  private playerRig!: PlayerRig;
  private playerPos = new THREE.Vector3(0, 0.82, 3.2);
  private playerPitch = -0.12;
  private isOnPier = true;
  private isSwimming = false;
  private isDiving = false;
  private diveInput = false;
  private diveDepth = 0;
  private oxygen = 100;
  private swimSplashCd = 0;
  private bubblePoints!: THREE.Points;
  private bubblePos!: Float32Array;
  private staminaRegenBoostT = 0;
  private tiredDebuff = false;
  private depthMeters = 0;
  private bigFishChance = 0;
  private shopPos = new THREE.Vector3(0, 0, 4.7);
  private shopYaw = 0;
  private targetShopYaw = 0;
  private shopPitch = -0.04;
  private targetShopPitch = -0.04;
  private housePos = new THREE.Vector3(0, 0, 4.1);
  private houseYaw = 0;
  private targetHouseYaw = 0;
  private housePitch = -0.06;
  private targetHousePitch = -0.06;
  private moveX = 0;
  private moveY = 0;
  private moveSprint = false;
  private walkPhase = 0;
  private playerSpeed = 0;
  private nearInteractable: InteractablePrompt | null = null;
  private cam3rdSmooth = new THREE.Vector3(0, 2.6, 6.2);

  // 3D Fish inspection studio state
  private readonly inspectOriginX = 1000;
  private inspectGroup!: THREE.Group;
  private inspectTurntable!: THREE.Group;
  private inspectMesh: THREE.Group | null = null;
  private inspectFish: InspectFishState | null = null;
  private inspectYaw = 0.45;
  private inspectPitch = 0.14;
  private inspectDist = 2.65;

  // Per-location landmark groups & horizon village
  private horizonVillage!: HorizonVillageRig;
  private locLakeGrp!: THREE.Group;
  private locRiverGrp!: THREE.Group;
  private locDamGrp!: THREE.Group;
  private locBayGrp!: THREE.Group;
  private locFjordGrp!: THREE.Group;
  private bayBeacon!: THREE.Group;
  private fjordAuroraMat!: THREE.MeshBasicMaterial;
  private fjordIcebergs: Array<{ m: THREE.Mesh; baseY: number; ph: number }> = [];

  private noiseLevel = 0;
  private sneezeTimer = 0;
  private sneezeDelay = 28 + Math.random() * 24;
  private creakClock = 22 + Math.random() * 18;
  private shoreFleeBoost = 0;

  private radarText: string | null = null;
  private radarColor = '#6fe3ff';
  private pendingCatch: HudSnapshot['pendingCatch'] = null;
  private notifications: HudSnapshot['notifications'] = [];
  private notifSeq = 1;
  private incomingCall: HudSnapshot['incomingCall'] = null;
  private toastMsg: string | null = null;
  private toastTimer = 0;

  // Scratch vectors (zero GC in render loop)
  private readonly _vStart = new THREE.Vector3();
  private readonly _vTarget = new THREE.Vector3();
  private readonly _vLand0 = new THREE.Vector3();
  private readonly _vTmp = new THREE.Vector3();
  private readonly _cSky = new THREE.Color(0x8ec9ee);
  private readonly _cUnderwater = new THREE.Color(0x0a4961);
  private readonly _c1 = new THREE.Color();
  private readonly _c2 = new THREE.Color();
  private readonly _cWater = new THREE.Color(0x115873);
  private readonly _cDeep = new THREE.Color(0x052436);
  private readonly _cSkyHorizon = new THREE.Color(0xdbefff);
  private readonly _cSkyZenith = new THREE.Color(0x1b5ca0);
  private readonly _cSun = new THREE.Color(0xfff1c9);
  private readonly _cShopBg = new THREE.Color(0x161210);
  private readonly _cInspectBg = new THREE.Color(0x091624);
  private readonly _sunDir = new THREE.Vector3(0, 0.4, -1);
  private readonly _shCenter = new THREE.Vector3();
  private readonly _shRight = new THREE.Vector3();
  private readonly _shUp = new THREE.Vector3();
  private readonly _shSunPos = new THREE.Vector3();
  private readonly _tpWet: Array<{ value: number }> = [];
  private readonly _moonDir = new THREE.Vector3(0, 0.5, -1);
  private readonly _boatPos2D = new THREE.Vector2(4.5, -2.8);
  private readonly _farBoatWake = new THREE.Vector4(-85, -72, 1, 0);
  private readonly _vLineA = new THREE.Vector3();
  private readonly _vLineB = new THREE.Vector3();
  private readonly _vLineC = new THREE.Vector3();
  private readonly _vLineD = new THREE.Vector3();
  private readonly _lineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);

  // Scene objects
  private skyObj!: Sky;
  private skyDome!: THREE.Mesh;
  private skyDomeMat!: THREE.ShaderMaterial;
  private skyUniforms!: Record<string, THREE.IUniform>;
  private hemi!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private ptBounceFill!: THREE.PointLight;
  private ptWarmRim!: THREE.PointLight;
  private sun!: THREE.DirectionalLight;
  private moon!: THREE.DirectionalLight;
  private lamp!: THREE.PointLight;
  private lampPivot!: THREE.Group;
  private lampM!: THREE.Mesh;
  private lampHalo!: THREE.Sprite;
  private lampRayCone!: THREE.Mesh;
  private lampRayMat!: THREE.MeshBasicMaterial;
  private sunM!: THREE.Mesh;
  private moonM!: THREE.Mesh;
  private stars!: THREE.Points;
  private flies!: THREE.Points;
  private fliesPos!: Float32Array;
  private fliesBase: Array<[number, number, number, number]> = [];
  private dustMotes!: THREE.Points;
  private dustPos!: Float32Array;
  private dustBase: Array<[number, number, number, number]> = [];
  private shootStar!: THREE.Mesh;
  private godRays!: THREE.Group;
  private rayMat!: THREE.MeshBasicMaterial;
  private rainbowArc!: THREE.Mesh;
  private rainbowMat!: THREE.MeshBasicMaterial;
  private postRainTimer = 0;
  private particleTex!: THREE.CanvasTexture;

  private worldSets: {
    terrainGrass?: PbrTextureSet;
    terrainSand?: PbrTextureSet;
    seabed?: PbrTextureSet;
    rock?: PbrTextureSet;
    bark?: PbrTextureSet;
    lily?: PbrTextureSet;
    pierWood?: PbrTextureSet;
    cabinWood?: PbrTextureSet;
    stone?: PbrTextureSet;
    metal?: PbrTextureSet;
    tent?: PbrTextureSet;
  } = {};
  private seabedMat!: THREE.MeshPhysicalMaterial;
  private ringMat!: THREE.MeshPhysicalMaterial;
  private beachMat!: THREE.MeshPhysicalMaterial;
  private leftBankMat!: THREE.MeshPhysicalMaterial;
  private rightBankMat!: THREE.MeshPhysicalMaterial;
  private woodMat!: THREE.MeshPhysicalMaterial;
  private postMat!: THREE.MeshPhysicalMaterial;
  private cabinMat!: THREE.MeshPhysicalMaterial;
  private stoneMat!: THREE.MeshPhysicalMaterial;
  private tentMat!: THREE.MeshPhysicalMaterial;
  private ironMat!: THREE.MeshPhysicalMaterial;
  private brassMat!: THREE.MeshPhysicalMaterial;
  private rockMat!: THREE.MeshPhysicalMaterial;
  private pineMat!: THREE.MeshPhysicalMaterial;
  private lilyMat!: THREE.MeshPhysicalMaterial;
  private reedMat!: THREE.MeshPhysicalMaterial;
  private grassMat!: THREE.MeshPhysicalMaterial;
  private reedShaderUniforms = {
    uTime: { value: 0 },
    uWind: { value: 0.12 },
    uWindDir: { value: 1 },
  };
  private kioskSign!: THREE.Mesh;

  private ringMesh!: THREE.Mesh;
  private beachMesh!: THREE.Mesh;
  private treeIM!: THREE.InstancedMesh;
  private spruceIM!: THREE.InstancedMesh;
  private shoreTreeIM!: THREE.InstancedMesh;
  private willowIM!: THREE.InstancedMesh;
  private mountainMat!: THREE.MeshStandardMaterial;
  private farMountainMat!: THREE.MeshStandardMaterial;
  private reedIM!: THREE.InstancedMesh;
  private grassIM!: THREE.InstancedMesh;
  private smallRockIM!: THREE.InstancedMesh;
  private leaves: THREE.Group[] = [];
  private causticsPlane!: THREE.Mesh;
  private causticsTex!: THREE.CanvasTexture;
  private iceMesh!: THREE.Mesh;
  private cracksGrp!: THREE.Group;
  private iceHoleGrp!: THREE.Group;
  private xmasGrp!: THREE.Group;
  private xmasLight!: THREE.PointLight;
  private garlandBulbs: Array<{ m: THREE.Mesh; c: number; idx: number }> = [];
  private springDockGrp!: THREE.Group;
  private summerDockGrp!: THREE.Group;
  private autumnDockGrp!: THREE.Group;
  private winterDockGrp!: THREE.Group;
  private autumnPumpkins: Array<{ light: THREE.PointLight }> = [];
  private seasonPetals!: THREE.Points;
  private seasonPetalsPos!: Float32Array;
  private seasonPetalsVel: Array<{ vx: number; vy: number; ph: number }> = [];

  private shoreCabin!: { group: THREE.Group; porchLight: THREE.PointLight; chimneyTop: THREE.Vector3 };
  private scWinMat!: THREE.MeshStandardMaterial;
  private shoreBoat!: RowboatRig;
  private driftBottle!: THREE.Group;
  private tentGroup!: THREE.Group;
  private tentLanternLight!: THREE.PointLight;
  private tentLanternHalo!: THREE.Sprite;
  private fireLight!: THREE.PointLight;
  private flameMesh!: THREE.Mesh;
  private fireHalo!: THREE.Sprite;
  private vane!: THREE.Group;
  private farBoat!: THREE.Group;
  private farBoatLight!: THREE.Mesh;
  private npcs: Array<{ g: THREE.Group; arm: THREE.Group; withBoat: boolean; baseY: number; phase: number; lantern?: THREE.Mesh }> = [];
  private ducks: Array<{ g: THREE.Group; phase: number; speed: number; radiusX: number; radiusZ: number; cx: number; cz: number; wakeT: number; offsetLag: number }> = [];
  private lampMoths: Array<{ m: THREE.Mesh; ph: number; r: number; spd: number; yOff: number }> = [];
  private butterflies: Array<{ g: THREE.Group; lw: THREE.Mesh; rw: THREE.Mesh; base: THREE.Vector3; ph: number }> = [];
  private frogs: Array<{ g: THREE.Group; home: THREE.Vector3; hopT: number; cooldown: number; dirX: number; dirZ: number }> = [];
  private hotspot!: THREE.Group;
  private hsRing!: THREE.Mesh;
  private aimRing!: THREE.Mesh;
  private flocks: Array<{
    g: THREE.Group;
    birds: Array<{ rig: FlyingBirdRig; ph: number; baseY: number }>;
    spd: number;
    glideOffset: number;
  }> = [];
  private dragonflies: Array<{ g: THREE.Group; base: THREE.Vector3; ph: number }> = [];
  private gull!: THREE.Group;
  private gullRig!: FlyingBirdRig;
  private shoreFish: Array<{ g: THREE.Group; phase: number; speed: number; baseZ: number }> = [];
  private rainPoints!: THREE.Points;
  private snowPoints!: THREE.Points;
  private snowPos!: Float32Array;
  private auroraMesh!: THREE.Mesh;
  private winterShoreGrp!: THREE.Group;
  private rainPos!: Float32Array;
  private splashes: Array<{ m: THREE.Mesh; v: THREE.Vector3; l: number }> = [];
  private spIdx = 0;
  private smokePuffs: Array<{ s: THREE.Sprite; life: number; maxLife: number }> = [];
  private smokeT = 0;
  private mistSprites: Array<{ s: THREE.Sprite; baseX: number; ph: number }> = [];
  private jumpFish!: THREE.Group;
  private rips: THREE.Mesh[] = [];
  private ripIdx = 0;

  private bob!: THREE.Group;
  private bobBodyMat!: THREE.MeshStandardMaterial;
  private lineMesh!: THREE.Line;
  private lineGeo!: THREE.BufferGeometry;
  private fightFishMesh: THREE.Group | null = null;
  private landedFishMesh: THREE.Group | null = null;

  constructor(
    container: HTMLElement,
    initialSave: SaveState,
    onStateUpdate: (save: SaveState, hud: HudSnapshot) => void
  ) {
    this.container = container;
    this.save = structuredClone(initialSave);
    this.onStateUpdate = onStateUpdate;
    soundEngine.enabled = this.save.sound;
    this.wind = WEATHER_MODES[this.weatherIdx].wind;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      // No native MSAA (heavy on mobile GPUs): anti-aliasing is FXAA / SMAA in the post chain, see GfxSettings.aa
      antialias: false,
      stencil: false, // no stencil ops anywhere: smaller default framebuffer on tiled mobile GPUs
      depth: true,
      powerPreference: 'high-performance', // keeps Dimensity / Snapdragon out of the browser's power-saving clocks
    });
    const initQ = this.save.gfxQuality ?? 'medium';
    const initProf = getQualityProfile(initQ, this.save.gfxMode === 'pt');
    this.loadedTexSize = initProf.textureSize;
    // Default Render Scale 1.15 ⇒ pixel ratio capped at min(devicePixelRatio, 1.25) (Android WebView friendly)
    this.renderer.setPixelRatio(this.computePixelRatio());
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.save.rt && this.save.gfx.shadows !== 'off';
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping =
      this.isSoftwareGl || (this.save.gfxQuality ?? 'medium') === 'low'
        ? THREE.AgXToneMapping
        : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = initProf.exposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this._cSky;
    this.scene.fog = new THREE.FogExp2(0x8ec9ee, 0.005);

    this.cam = new THREE.PerspectiveCamera(58, 1, 0.1, 650);
    this.cam.position.set(0, 2.15, 3.2);
    this.cam.rotation.order = 'YXZ';
    this.scene.add(this.cam);

    this.pmremGen = new THREE.PMREMGenerator(this.renderer);
    this.roomEnvTex = this.pmremGen.fromScene(new RoomEnvironment(), 0.04).texture;
    this.pmremEnvScene = new THREE.Scene();
    this.pmremSky = new Sky();
    this.pmremSky.scale.setScalar(200);
    const pmSkyU = this.pmremSky.material.uniforms;
    pmSkyU['turbidity'].value = 5.5;
    pmSkyU['rayleigh'].value = 2.0;
    pmSkyU['mieCoefficient'].value = 0.005;
    pmSkyU['mieDirectionalG'].value = 0.82;
    this.pmremEnvScene.add(this.pmremSky);
    this.giCubeRT = new THREE.WebGLCubeRenderTarget(this.isMobile ? 64 : 128, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.giCubeCam = new THREE.CubeCamera(1.5, 420, this.giCubeRT);
    this.giProbe = new THREE.LightProbe();
    this.giProbe.intensity = 0.68;
    this.scene.add(this.giProbe);
    this.scene.environment = this.roomEnvTex;

    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy?.() ?? 4;
    this.waterNormTex = makeSeamlessWaterNormal(this.maxAniso, initProf.textureSize);
    this.water = createWaterSystem(this.waterNormTex, this.isSoftwareGl);
    this.scene.add(this.water.mesh);

    this.buildLightsAndSky();
    this.buildWorld(this.maxAniso, initProf.textureSize);

    this.rodRig = buildRodRig(this.worldSets.metal);
    this.cam.add(this.rodRig.pivot);
    this.playerRig = buildPlayerRig();
    this.playerRig.group.visible = false;
    this.scene.add(this.playerRig.group);
    this.buildFishingProps();
    this.buildInspectStage();
    this.syncGearVisuals();
    this.enableShadowsEverywhere();
    this.shopEnv = createShopEnvironment(this.scene, this.maxAniso, initProf.textureSize, this.isSoftwareGl);
    this.houseEnv = createHouseEnvironment(this.scene, this.maxAniso, initProf.textureSize, this.isSoftwareGl);
    this.houseEnv.setActive(false);
    upgradeBumpToNormalMaps(this.scene);
    this.enableShadowsEverywhere(); // lake + house + shop scenes (all meshes created above)
    this.setupTerrainShading();

    if (!this.isSoftwareGl) {
      const initW = this.container.clientWidth || window.innerWidth;
      const initH = this.container.clientHeight || window.innerHeight;
      this.composer = new EffectComposer(this.renderer, {
        // Mobile diagnostic: test whether half-float intermediate targets trigger
        // intermittent black frames on Android tile-based GPUs. Desktop retains HDR.
        frameBufferType: this.isMobile ? THREE.UnsignedByteType : THREE.HalfFloatType,
        multisampling: 0, // heavy MSAA replaced by FXAA / SMAA passes
      });

      this.renderPass = new RenderPass(this.scene, this.cam);
      this.composer.addPass(this.renderPass);

      this.n8aoPass = new N8AOPostPass(this.scene, this.cam, initW, initH);
      this.n8aoPass.configuration.halfRes = true;
      this.n8aoPass.configuration.gammaCorrection = false;
      this.n8aoPass.setQualityMode('Low');
      this.n8aoPass.configuration.aoSamples = 8;
      this.n8aoPass.configuration.denoiseSamples = 8;
      this.n8aoPass.configuration.denoiseRadius = 4;
      this.n8aoPass.configuration.denoiseIterations = 1;
      this.n8aoPass.configuration.aoRadius = 0.75;
      this.n8aoPass.configuration.distanceFalloff = 1.0;
      this.n8aoPass.configuration.intensity = 0.85;
      this.composer.addPass(this.n8aoPass);

      this.godRaysEffect = new GodRaysEffect(this.cam, this.godRaySunMesh, {
        resolutionScale: 0.5,
        density: 0.92,
        decay: 0.92,
        weight: 0.24,
        exposure: 0.42,
        clampMax: 0.78,
        samples: this.isMobile ? 20 : 28,
        kernelSize: KernelSize.SMALL,
      });
      this.godRaysPass = new EffectPass(this.cam, this.godRaysEffect);
      this.composer.addPass(this.godRaysPass);

      this.bloomEffect = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 1.08,
        luminanceSmoothing: 0.22,
        intensity: 0.22,
        radius: 0.45,
      });
      this.exposureEffect = new ExposureEffect(this.save.gfx.exposure);
      this.toneMappingEffect = new ToneMappingEffect({
        mode: ToneMappingMode.AGX,
      });
      this.gradeEffect = new CinemaGradeEffect(0.75);
      this.vignetteEffect = new VignetteEffect({
        offset: 0.34,
        darkness: initProf.vignetteOpacity,
      });
      this.fxaaEffect = new FXAAEffect();
      this.hdrHasFxaa = this.effectiveAaMode() === 'fxaa';
      this.hdrPass = this.createHdrPass(this.hdrHasFxaa);
      this.composer.addPass(this.hdrPass);

      this.smaaEffect = new SMAAEffect({
        preset: SMAAPreset.HIGH,
      });
      this.smaaPass = new EffectPass(this.cam, this.smaaEffect);
      this.composer.addPass(this.smaaPass);

      this.sharpenEffect = new SharpenEffect(this.save.gfx.sharpness);
      this.sharpenPass = new EffectPass(this.cam, this.sharpenEffect);
      this.sharpenPass.enabled = false;
      this.composer.addPass(this.sharpenPass);

      this.dofEffect = new DepthOfFieldEffect(this.cam, {
        focusDistance: 0.0,
        focusRange: 2.5,
        bokehScale: 3.1,
        resolutionScale: 0.5,
      });
      this.dofPass = new EffectPass(this.cam, this.dofEffect);
      this.dofPass.enabled = false;
      this.composer.addPass(this.dofPass);
      this.syncComposerPasses();
    }

    this.applyEnvironment();
    this.applyRtSettings();
    this.handleResize();

    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cam);
    }

    // Render initial scenic frame synchronously so Title screen immediately shows the lake
    this.stepSimulation(0.016);
    this.renderWaterReflection(true);
    this.markShadowsDirty();
    this.renderScene();

    this.emitHud();
    this.scheduleNextFrame();
  }

  private createHdrPass(withFxaa: boolean): EffectPass {
    const effects: Effect[] = [];
    if (withFxaa && this.fxaaEffect) effects.push(this.fxaaEffect);
    if (!this.sanitizeEffect) this.sanitizeEffect = new SanitizeHdrEffect();
    effects.push(this.sanitizeEffect); // before bloom: one NaN pixel must never reach the bloom mip chain
    if (this.bloomEffect) effects.push(this.bloomEffect);
    if (this.exposureEffect) effects.push(this.exposureEffect);
    if (this.toneMappingEffect) effects.push(this.toneMappingEffect);
    if (this.gradeEffect) effects.push(this.gradeEffect);
    if (this.vignetteEffect) effects.push(this.vignetteEffect);
    return new EffectPass(this.cam, ...effects);
  }

  private rebuildHdrPassIfNeeded(withFxaa: boolean) {
    if (!this.composer || !this.hdrPass || this.hdrHasFxaa === withFxaa) return;
    const oldPass = this.hdrPass;
    const idx = this.composer.passes.indexOf(oldPass);
    if (idx < 0) return;
    this.composer.removePass(oldPass);
    oldPass.fullscreenMaterial.dispose();
    this.hdrPass = this.createHdrPass(withFxaa);
    this.hdrHasFxaa = withFxaa;
    this.composer.addPass(this.hdrPass, idx);
  }

  public async precompile(): Promise<void> {
    if (this.disposed || this.isSoftwareGl) return;
    const savedCull: Array<{ obj: THREE.Object3D; culled: boolean }> = [];
    this.scene.traverse((obj) => {
      savedCull.push({ obj, culled: obj.frustumCulled });
      obj.frustumCulled = false;
    });
    try {
      this.renderer.compile(this.scene, this.cam);
      await this.renderer.compileAsync(this.scene, this.cam);
      // Warm-up draw behind the loading overlay with culling off: uploads every texture, vertex buffer and
      // instance buffer to the GPU and builds the mirror-pass program variants, so turning the camera later
      // never triggers first-use uploads. Same pipeline as gameplay (composer included).
      this.collectTextures();
      this.pumpTextureQueue(this.texQueue.length);
      this.renderWaterReflection(true);
      this.renderScene();
      await this.precompileShopVariant();
    } catch {
      // Safe fallback when KHR_parallel_shader_compile is unavailable
    } finally {
      for (let i = 0; i < savedCull.length; i++) {
        savedCull[i].obj.frustumCulled = savedCull[i].culled;
      }
    }
  }

  /**
   * Pier realism pass: full-length deck of individually tinted & jittered boards (instanced), nail heads, fascia boards,
   * cross beams and diagonal braces, algae/waterline bands on the piles, rope wraps and sagging rope rails, mooring
   * bollards, crates, barrel, lifebuoy, tyre fenders and a ladder. Everything is cheap: instancing + shared geometry.
   */
  private buildPierDetails(
    dock: THREE.Group,
    woodMat: THREE.Material,
    postMat: THREE.Material,
    ironMat: THREE.Material,
    ropeMat: THREE.Material
  ) {
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      dock.add(m);
      return m;
    };

    // ---- deck boards: instanced, each with its own height / twist / length / wood tint ----
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const boardSet = (geo: THREE.BufferGeometry, pts: Array<[number, number]>, alongX: boolean) => {
      const im = new THREE.InstancedMesh(geo, woodMat, pts.length);
      for (let i = 0; i < pts.length; i++) {
        const [px, pz] = pts[i];
        dummy.position.set(px + (alongX ? 0 : (Math.random() - 0.5) * 0.03), 0.68 + (Math.random() - 0.5) * 0.008, pz + (alongX ? (Math.random() - 0.5) * 0.02 : 0));
        dummy.rotation.set((Math.random() - 0.5) * 0.01, (Math.random() - 0.5) * 0.014, (Math.random() - 0.5) * 0.01);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        const l = 0.8 + Math.random() * 0.3; // bleached / darker boards
        tint.setRGB(l, l * (0.96 + Math.random() * 0.06), l * (0.9 + Math.random() * 0.1));
        im.setColorAt(i, tint);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = true;
      dock.add(im);
      return im;
    };
    const mainZs: number[] = [];
    for (let z = 0.4; z <= 11.95; z += 0.48) mainZs.push(z);
    boardSet(softBoxGeometry(3.06, 0.07, 0.41, 0.018, 2), mainZs.map((z) => [0, z] as [number, number]), false);
    const sideZs: Array<[number, number]> = [];
    for (let z = 3.17; z <= 5.3; z += 0.48) sideZs.push([-3.0, z]);
    boardSet(softBoxGeometry(4.36, 0.07, 0.41, 0.018, 2), sideZs, true);

    // nail heads on the main deck (two per stringer, per board)
    const nailPts: Array<[number, number]> = [];
    for (const z of mainZs) for (const x of [-1.38, 1.38]) for (const dz of [-0.11, 0.11]) nailPts.push([x, z + dz]);
    const nails = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 6), ironMat, nailPts.length);
    for (let i = 0; i < nailPts.length; i++) {
      dummy.position.set(nailPts[i][0], 0.7165, nailPts[i][1]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      nails.setMatrixAt(i, dummy.matrix);
    }
    nails.instanceMatrix.needsUpdate = true;
    dock.add(nails);

    // ---- structure: fascia, cross beams, diagonal braces ----
    const fasciaGeo = softBoxGeometry(0.07, 0.34, 12.0, 0.015);
    for (const sx of [-1.56, 1.56]) add(fasciaGeo, postMat, sx, 0.56, 6.2, true);
    add(softBoxGeometry(3.2, 0.34, 0.07, 0.015), postMat, 0, 0.56, 0.18, true);
    const crossGeo = softBoxGeometry(3.7, 0.13, 0.14, 0.02);
    for (const sz of [1.2, 4.5, 7.8, 11]) add(crossGeo, postMat, 0, 0.46, sz, true);
    const bays: Array<[number, number]> = [
      [1.2, 4.5],
      [4.5, 7.8],
      [7.8, 11],
    ];
    for (const sx of [-1.32, 1.32]) {
      const ox = sx + Math.sign(sx) * 0.15;
      bays.forEach(([za, zb], i) => {
        const y0 = i % 2 === 0 ? -0.4 : 0.4;
        const y1 = i % 2 === 0 ? 0.4 : -0.4;
        const len = Math.hypot(zb - za, y1 - y0);
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), postMat);
        brace.position.set(ox, (y0 + y1) / 2, (za + zb) / 2);
        brace.lookAt(ox, y1, zb);
        brace.castShadow = true;
        dock.add(brace);
      });
    }

    // ---- piles: algae / waterline band + rope wraps ----
    const algaeMat = stdMat(0x2a3a22, 0.97);
    const bandGeo = new THREE.CylinderGeometry(0.128, 0.13, 0.46, 12);
    const sideBandGeo = new THREE.CylinderGeometry(0.114, 0.118, 0.46, 10);
    const pilePts: Array<[number, number]> = [];
    for (const sx of [-1.32, 1.32]) for (const sz of [1.2, 4.5, 7.8, 11]) pilePts.push([sx, sz]);
    for (const [px, pz] of pilePts) add(bandGeo, algaeMat, px, -0.02, pz);
    for (const sx of [-4.7, -3.1]) add(sideBandGeo, algaeMat, sx, -0.02, 3.2);
    const wrapGeo = new THREE.TorusGeometry(0.118, 0.017, 6, 14).rotateX(Math.PI / 2);
    const wraps = new THREE.InstancedMesh(wrapGeo, ropeMat, pilePts.length * 3);
    let wi = 0;
    for (const [px, pz] of pilePts) {
      for (const wy of [1.12, 1.16, 1.2]) {
        dummy.position.set(px, wy, pz);
        dummy.rotation.set(0, Math.random() * 3, 0);
        dummy.updateMatrix();
        wraps.setMatrixAt(wi++, dummy.matrix);
      }
    }
    wraps.instanceMatrix.needsUpdate = true;
    wraps.castShadow = true;
    dock.add(wraps);

    // ---- sagging rope rails (two lines per side) ----
    const ropeRail = (sx: number, z0: number, z1: number, y: number, sag: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const u = i / 8;
        pts.push(new THREE.Vector3(sx, y - sag * 4 * u * (1 - u), z0 + (z1 - z0) * u));
      }
      const m = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.026, 6, false), ropeMat, 0, 0, 0, true);
      m.receiveShadow = false;
    };
    for (const sx of [-1.32, 1.32]) {
      for (const [za, zb] of bays) {
        ropeRail(sx, za, zb, 1.17, 0.1);
        ropeRail(sx, za, zb, 0.88, 0.07);
      }
    }

    // ---- deck props ----
    for (const sx of [-1.2, 1.2]) {
      add(new THREE.CylinderGeometry(0.075, 0.09, 0.2, 12), ironMat, sx, 0.815, 0.6, true);
      add(new THREE.CylinderGeometry(0.11, 0.075, 0.07, 12), ironMat, sx, 0.93, 0.6, true);
    }
    for (let k = 0; k < 3; k++) {
      add(new THREE.TorusGeometry(0.24 - k * 0.03, 0.035, 8, 20).rotateX(Math.PI / 2), ropeMat, 1.0, 0.75 + k * 0.05, 5.9);
    }
    const crate = add(softBoxGeometry(0.62, 0.5, 0.52, 0.02), woodMat, -1.0, 0.965, 8.8, true);
    crate.rotation.y = 0.3;
    const crate2 = add(softBoxGeometry(0.42, 0.36, 0.42, 0.02), woodMat, -0.95, 1.395, 8.8, true);
    crate2.rotation.y = -0.4;
    const barrel = add(new THREE.CylinderGeometry(0.28, 0.25, 0.78, 16), postMat, 1.0, 1.105, 9.9, true);
    for (const [dy, r] of [
      [-0.24, 0.2595],
      [0.24, 0.2765],
    ] as Array<[number, number]>) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 6, 20).rotateX(Math.PI / 2), ironMat);
      hoop.position.y = dy;
      barrel.add(hoop);
    }

    // lifebuoy hung on the inner face of a rail post
    const buoy = new THREE.Group();
    buoy.position.set(1.12, 0.95, 7.8);
    buoy.rotation.y = Math.PI / 2;
    const buoyRed = stdMat(0xd2362c, 0.55);
    const buoyWhite = stdMat(0xf2f2ee, 0.55);
    buoy.add(new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.075, 10, 24), buoyRed));
    for (let k = 0; k < 4; k++) {
      const seg = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.078, 10, 8, Math.PI / 4), buoyWhite);
      seg.rotation.z = (k * Math.PI) / 2 + Math.PI / 8;
      buoy.add(seg);
    }
    dock.add(buoy);

    // tyre fenders on the pier sides
    const tireGeo = new THREE.TorusGeometry(0.17, 0.075, 8, 16).rotateY(Math.PI / 2);
    const tireMat = stdMat(0x131415, 0.92);
    for (const z of [2.9, 6.1, 9.4]) add(tireGeo, tireMat, 1.69, 0.5, z, true);
    for (const z of [6.1, 9.4]) add(tireGeo, tireMat, -1.69, 0.5, z, true);

    // steel ladder into the water
    for (const dz of [-0.2, 0.2]) add(new THREE.CylinderGeometry(0.022, 0.022, 1.6, 8), ironMat, 1.65, 0.2, 7.0 + dz, true);
    for (const ry of [0.55, 0.3, 0.05, -0.2]) {
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.4, 6).rotateX(Math.PI / 2), ironMat, 1.65, ry, 7.0);
    }
  }

  /** Builds the shop's shader variant (shop lights on, sun shadow off, no fog) so the first visit does not hitch. */
  private async precompileShopVariant(): Promise<void> {
    if (!this.shopEnv) return;
    const sunCast = this.sun.castShadow;
    const fog = this.scene.fog;
    try {
      this.sun.castShadow = false;
      this.scene.fog = null;
      this.shopEnv.setActive(true);
      await this.renderer.compileAsync(this.scene, this.cam);
    } catch {
      // optional warm-up only
    } finally {
      this.shopEnv.setActive(false);
      this.sun.castShadow = sunCast;
      this.scene.fog = fog;
    }
  }

  private markShadowsDirty() {
    this.shadowsDirty = true;
  }

  private syncComposerPasses() {
    if (!this.composer) return;
    let lastEnabled: Pass | null = null;
    for (const pass of this.composer.passes) {
      pass.renderToScreen = false;
      if (pass.enabled) lastEnabled = pass;
    }
    if (lastEnabled) {
      lastEnabled.renderToScreen = true;
    }
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.cam.aspect = w / Math.max(1, h);
    this.cam.updateProjectionMatrix();
    this.water.resize(w, h, this.isSoftwareGl, this.save.gfxQuality);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.shopEnv) {
      this.renderDirty();
    }
  };

  private buildLightsAndSky() {
    this.hemi = new THREE.HemisphereLight(0xcbe2f5, 0x2e3b24, 0.58 * 0.55); // fill -45% → deep, contrasty shadows
    // Dedicated 3rd-point atmospheric Rim Light from behind distant ridges (Dredge/Firewatch silhouette contrast)
    this.rimLight = new THREE.DirectionalLight(0xffdcb0, 0.36);
    this.rimLight.position.set(45, 22, -98);

    // Multi-bounce sky/water/shore GI fill active under PT preset
    this.ptBounceFill = new THREE.PointLight(0x52c4d8, 0, 34, 1);
    this.ptBounceFill.position.set(0, 1.6, -7.5);
    this.ptWarmRim = new THREE.PointLight(0xffcb80, 0, 32, 1);
    this.ptWarmRim.position.set(4.5, 2.4, 9.5);

    this.sun = new THREE.DirectionalLight(0xffffff, 1.25);
    this.sun.castShadow = !this.isSoftwareGl;
    this.sun.shadow.mapSize.set(2048, 2048);
    // Tight 44×44 m frustum that follows the boat/player every frame (see updateSunShadowFollow)
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 100;
    this.sun.shadow.camera.left = -22;
    this.sun.shadow.camera.right = 22;
    this.sun.shadow.camera.top = 22;
    this.sun.shadow.camera.bottom = -22;
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.radius = 2.5;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.025;

    this.moon = new THREE.DirectionalLight(0x7c9ad8, 0.38);
    this.lamp = new THREE.PointLight(0xffb45a, 0, 24, 1);
    this.lamp.position.set(0.96, 2.21, 1.2);

    this.scene.add(this.hemi, this.rimLight, this.ptBounceFill, this.ptWarmRim, this.sun, this.sun.target, this.moon, this.lamp);

    this.particleTex = makeSoftParticleTexture();

    // Keep Preetham sky strictly hidden outdoors (used only for PMREM environment if needed)
    this.skyObj = new Sky();
    this.skyObj.scale.setScalar(460);
    this.skyObj.visible = false;
    this.scene.add(this.skyObj);

    // Unified Dredge/Firewatch Procedural Sky Dome: multi-stop horizon gradients + procedural FBM clouds + Milky Way + Stars
    this.skyUniforms = {
      uTime: { value: 0 },
      uWindDir: { value: 1 },
      uDetail: { value: 0.72 },
      uMobile: { value: this.isMobile ? 1 : 0 },
      topColor: { value: new THREE.Color(0x1e4d7b) },
      midColor: { value: new THREE.Color(0x5290bf) },
      horizonColor: { value: new THREE.Color(0xaad1e3) },
      cloudColor: { value: new THREE.Color(0xdbe8f2) },
      cloudLitColor: { value: new THREE.Color(0xf6c396) },
      sunDir: { value: new THREE.Vector3(0, 0.4, -1) },
      moonDir: { value: new THREE.Vector3(0, 0.5, -1) },
      sunCol: { value: new THREE.Color(0xffe6b0) },
      nightAmt: { value: 0 },
      overcast: { value: 0 },
    };

    this.skyDomeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      precision: 'highp',
      uniforms: this.skyUniforms,
      vertexShader: `
        precision highp float;
        varying vec3 vPos;
        void main() {
          vPos = position; // Normalize per fragment to avoid interpolated-normal facets on mobile.
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        varying vec3 vPos;
        uniform float uTime, uWindDir, uDetail, uMobile, nightAmt, overcast;
        uniform vec3 topColor, midColor, horizonColor, cloudColor, cloudLitColor, sunDir, moonDir, sunCol;

        float hash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbmCloud(vec2 p) {
          float v = 0.0;
          float amp = 0.52;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += amp * valueNoise(p);
            p = rot * p * 2.06 + vec2(4.3, -2.7);
            amp *= 0.5;
            if (i == 1 && uDetail < 0.45) break;
            if (i == 2 && uDetail < 0.70) break;
          }
          return v;
        }

        // Seamless 3D value noise: sampling the cloud field on a sphere avoids the
        // stretched 2D horizon projection and visible polygon/grid patches on phones.
        float hash31(vec3 p) {
          return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
        }

        float valueNoise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          // Quintic fade keeps the first and second derivatives continuous at cell borders,
          // preventing the subtle faceted/lattice look in slowly moving cloud fields.
          vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
          float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
          float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
          float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
          float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
          float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
          float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
          float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
          float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
          float z0 = mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y);
          float z1 = mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y);
          return mix(z0, z1, u.z);
        }

        float fbmCloud3(vec3 p) {
          float v = 0.0;
          float amp = 0.52;
          mat3 rot = mat3(
             0.00,  0.80,  0.60,
            -0.80,  0.36, -0.48,
            -0.60, -0.48,  0.64
          );
          for (int i = 0; i < 4; i++) {
            v += amp * valueNoise3(p);
            p = rot * p * 2.03 + vec3(4.3, -2.7, 1.8);
            amp *= 0.5;
            if (i == 1 && uDetail < 0.45) break;
            if (i == 2 && uDetail < 0.70) break;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(horizonColor, midColor, smoothstep(0.0, 0.30, h));
          sky = mix(sky, topColor, smoothstep(0.26, 0.88, h));

          // Sun atmospheric scattering & crisp disc without triggering excessive bloom washout
          float sd = max(dot(dir, normalize(sunDir)), 0.0);
          float sunVis = (1.0 - nightAmt * 0.92) * (1.0 - overcast * 0.72);
          sky += sunCol * pow(sd, 10.0) * 0.24 * sunVis;
          sky += sunCol * pow(sd, 90.0) * 0.32 * sunVis;
          sky += sunCol * smoothstep(0.9985, 0.9996, sd) * 0.65 * sunVis;

          // Subtle night stars & Milky Way nebula band
          if (nightAmt > 0.08 && h > 0.04) {
            float clearNight = nightAmt * (1.0 - overcast * 0.85) * smoothstep(0.04, 0.25, h);
            float band = exp(-pow((dir.y * 0.72 - dir.x * 0.48 - 0.14) * 3.4, 2.0));
            float mwNoise = fbmCloud(dir.xz * 3.6 + vec2(1.2, 4.8));
            sky += vec3(0.09, 0.14, 0.24) * band * mwNoise * clearNight * 0.95;

            vec2 starUv = vec2(atan(dir.z, dir.x) * 28.0, dir.y * 56.0);
            vec2 sCell = floor(starUv);
            vec2 sFrac = fract(starUv) - 0.5;
            float sRnd = hash21(sCell);
            if (sRnd > 0.945) {
              float twinkle = 0.65 + 0.35 * sin(uTime * (2.0 + sRnd * 5.0) + sRnd * 40.0);
              float sDot = smoothstep(0.24, 0.02, length(sFrac));
              sky += vec3(0.75, 0.84, 1.0) * sDot * twinkle * clearNight * 0.72;
            }
          }

          // Spherical 3D FBM cloud field. No 2D horizon projection means no stretched
          // square/triangular patches; the field stays continuous across the whole dome.
          if (dir.y > 0.006) {
            // Slightly finer spherical field gives clouds rounded, layered billows rather
            // than broad polygon-like plates. Slow drift remains continuous across the dome.
            vec3 cloudPos = dir * 8.0 + vec3(uTime * 0.009 * uWindDir, uTime * 0.0018, uTime * 0.0035);
            vec3 warpA = vec3(
              valueNoise3(cloudPos * 0.34 + vec3(2.7, 5.1, 1.3)),
              valueNoise3(cloudPos * 0.34 + vec3(8.2, 3.1, 4.7)),
              valueNoise3(cloudPos * 0.34 + vec3(4.4, 7.8, 9.2))
            ) - 0.5;
            vec3 warpB = vec3(
              valueNoise3(cloudPos * 0.82 + vec3(1.7, 9.1, 3.3)),
              valueNoise3(cloudPos * 0.82 + vec3(6.2, 2.4, 8.7)),
              valueNoise3(cloudPos * 0.82 + vec3(3.4, 5.8, 1.9))
            ) - 0.5;
            float n = fbmCloud3(cloudPos + warpA * 0.92 + warpB * 0.14);
            float cov = mix(0.49, 0.43, overcast);
            // Broader density transition makes cloud silhouettes soft and naturally feathered.
            float cloudAlpha = smoothstep(cov - 0.20, cov + 0.24, n)
              * smoothstep(0.004, 0.105, dir.y)
              * mix(0.72, 0.90, overcast);
            float rimShade = smoothstep(cov - 0.015, cov + 0.24, n + sd * 0.12);
            vec3 cShade = mix(cloudColor, cloudLitColor,
              clamp(rimShade * 0.62 + pow(sd, 5.0) * 0.34, 0.0, 1.0));
            sky = mix(sky, cShade, cloudAlpha);
          }

          // Keep sky albedo below bloom threshold (<= 0.92) except sun core so clouds & horizon stay painterly
          sky = min(sky, vec3(0.92));
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(450, 96, 64), this.skyDomeMat);
    this.scene.add(this.skyDome);

    this.godRays = new THREE.Group();
    const godRayTex = makeGodRayTexture();
    this.rayMat = new THREE.MeshBasicMaterial({
      map: godRayTex,
      color: 0xfff1c2,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 4; i++) {
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(24 + i * 6, 85), this.rayMat);
      ray.position.set(-28 + i * 18, 28, -95 - i * 12);
      ray.rotation.z = -0.34;
      this.godRays.add(ray);
    }
    this.scene.add(this.godRays);

    // Post-rain atmospheric rainbow arc across the far lake horizon
    this.rainbowMat = new THREE.MeshBasicMaterial({
      map: makeRainbowTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.rainbowArc = new THREE.Mesh(
      new THREE.RingGeometry(74, 84, 56, 1, 0.06, Math.PI - 0.12),
      this.rainbowMat
    );
    this.rainbowArc.position.set(10, -2, -135);
    this.rainbowArc.visible = false;
    this.scene.add(this.rainbowArc);

    this.sunM = new THREE.Mesh(
      new THREE.SphereGeometry(9.5, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false })
    );
    this.godRaySunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(12.5, 16, 12),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.45, 1.26, 0.92),
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        fog: false,
      })
    );
    this.moonM = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 14, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.22, 1.32, 1.55), fog: false })
    );
    this.scene.add(this.sunM, this.godRaySunMesh, this.moonM);

    const sg = new THREE.BufferGeometry();
    const sa: number[] = [];
    for (let i = 0; i < 520; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 1.35 + 0.08;
      const r = 390;
      sa.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
    }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sa, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({
        size: 3.4,
        map: this.particleTex,
        alphaTest: 0.02,
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        fog: false,
      })
    );
    this.scene.add(this.stars);

    const fg = new THREE.BufferGeometry();
    this.fliesPos = new Float32Array(150);
    for (let i = 0; i < 50; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.fliesBase.push([
        side * (8.5 + Math.random() * 13.5),
        0.55 + Math.random() * 1.9,
        6 - Math.random() * 24,
        Math.random() * 6,
      ]);
    }
    fg.setAttribute('position', new THREE.BufferAttribute(this.fliesPos, 3));
    this.flies = new THREE.Points(
      fg,
      new THREE.PointsMaterial({
        size: 0.17,
        map: this.particleTex,
        alphaTest: 0.02,
        color: 0xffe382,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.flies);

    // Daytime sun-lit floating pollen / dust motes
    const dg = new THREE.BufferGeometry();
    const DN = 160;
    this.dustPos = new Float32Array(DN * 3);
    for (let i = 0; i < DN; i++) {
      this.dustBase.push([
        (Math.random() - 0.5) * 28,
        0.65 + Math.random() * 4.2,
        12 - Math.random() * 28,
        Math.random() * Math.PI * 2,
      ]);
    }
    dg.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dustMotes = new THREE.Points(
      dg,
      new THREE.PointsMaterial({
        size: 0.08,
        map: this.particleTex,
        alphaTest: 0.01,
        color: 0xfff2c6,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.dustMotes);

    this.shootStar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.18, 5, 6).rotateZ(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xeef9ff, transparent: true, opacity: 0, fog: false })
    );
    this.scene.add(this.shootStar);
  }

  private buildWorld(maxAniso: number, texSize: number) {
    const pierWood = makeWoodTextures('#6d4d32', '#5f4229', '#2b180b', 2, 6, maxAniso, texSize);
    const cabinWood = makeWoodTextures('#7c5332', '#6d4729', '#3d2410', 2, 4, maxAniso, texSize);
    const stoneTex = makeStoneTextures(maxAniso, texSize);
    const metalTex = makeBrushedMetalTextures('#98a6b3', 2, 2, maxAniso, texSize);
    const terrainGrass = makeTerrainTextures('grass', 28, 28, maxAniso, texSize);
    const terrainSand = makeTerrainTextures('sand', 12, 6, maxAniso, texSize);
    const seabedTex = makeTerrainTextures('seabed', 14, 6, maxAniso, texSize);
    const rockTex = makeRockTextures(maxAniso, texSize);
    const barkTex = makeBarkTextures(maxAniso, texSize);
    const lilyTex = makeLilyPadTextures(maxAniso, texSize);
    const tentTex = makeTentFabricTextures(maxAniso, texSize);
    this.worldSets = {
      pierWood,
      cabinWood,
      stone: stoneTex,
      metal: metalTex,
      terrainGrass,
      terrainSand,
      seabed: seabedTex,
      rock: rockTex,
      bark: barkTex,
      lily: lilyTex,
      tent: tentTex,
    };

    const haloTex = makeHaloTexture();
    const particleTex = this.particleTex;
    this.causticsTex = makeCausticsTexture(maxAniso);

    // Seabed & procedural Voronoi caustics
    this.seabedMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0x4b4b36,
        map: seabedTex.map,
        bumpMap: seabedTex.bumpMap,
        bumpScale: 0.04,
        roughnessMap: seabedTex.roughnessMap,
        roughness: 0.94,
      }),
      0.94
    );
    const seabed = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 48).rotateX(-Math.PI / 2),
      this.seabedMat
    );
    seabed.position.set(0, -0.75, -10);
    seabed.receiveShadow = true;
    this.scene.add(seabed);

    this.causticsPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(52, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: this.causticsTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.causticsPlane.position.set(0, -0.35, -3);
    this.causticsPlane.visible = false;
    this.scene.add(this.causticsPlane);

    // Winter ice sheet: solid frozen lake surface with realistic fractures + open fishing hole (прорубь) at (0, -7.5)
    const iceCv = document.createElement('canvas');
    iceCv.width = 512;
    iceCv.height = 512;
    const iceCtx = iceCv.getContext('2d')!;
    iceCtx.fillStyle = '#9ac8da';
    iceCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 10 + Math.random() * 44;
      const g = iceCtx.createRadialGradient(x, y, 0, x, y, r);
      const frost = Math.random() < 0.58;
      g.addColorStop(0, frost ? 'rgba(232,245,252,0.34)' : 'rgba(58,118,148,0.24)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      iceCtx.fillStyle = g;
      iceCtx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Fine subsurface ice fracture lines baked into ice texture
    for (let f = 0; f < 36; f++) {
      iceCtx.beginPath();
      let fx = Math.random() * 512;
      let fy = Math.random() * 512;
      let ang = Math.random() * Math.PI * 2;
      iceCtx.moveTo(fx, fy);
      for (let s = 0; s < 5; s++) {
        ang += (Math.random() - 0.5) * 0.7;
        fx += Math.cos(ang) * (14 + Math.random() * 24);
        fy += Math.sin(ang) * (14 + Math.random() * 24);
        iceCtx.lineTo(fx, fy);
      }
      iceCtx.strokeStyle = f % 2 === 0 ? 'rgba(238,251,255,0.42)' : 'rgba(42,95,122,0.3)';
      iceCtx.lineWidth = 1 + Math.random() * 1.4;
      iceCtx.stroke();
    }
    const iceTex = new THREE.CanvasTexture(iceCv);
    iceTex.colorSpace = THREE.SRGBColorSpace;
    iceTex.wrapS = iceTex.wrapT = THREE.RepeatWrapping;
    iceTex.repeat.set(0.11, 0.11);

    const iceShape = new THREE.Shape();
    iceShape.moveTo(-120, -120);
    iceShape.lineTo(120, -120);
    iceShape.lineTo(120, 120);
    iceShape.lineTo(-120, 120);
    iceShape.closePath();
    // Shape +Y maps to -Z after rotateX(-PI/2), so hole at (0, 7.5) lands at world (0, 0, -7.5) in front of the pier
    const holePath = new THREE.Path();
    holePath.absarc(0, 7.5, 2.65, 0, Math.PI * 2, true);
    iceShape.holes.push(holePath);
    const iceGeo = new THREE.ShapeGeometry(iceShape, 40);
    iceGeo.rotateX(-Math.PI / 2);

    this.iceMesh = new THREE.Mesh(
      iceGeo,
      new THREE.MeshPhysicalMaterial({
        color: 0xd4eaf3,
        map: iceTex,
        roughness: 0.17,
        metalness: 0.0,
        transparent: true,
        opacity: 0.96,
        clearcoat: 0.84,
        clearcoatRoughness: 0.15,
        depthWrite: true,
      })
    );
    this.iceMesh.position.y = 0.09;
    this.iceMesh.receiveShadow = true;
    this.iceMesh.visible = false;
    this.scene.add(this.iceMesh);

    // Chipped ice-hole rim (прорубь) + auger & ice-fishing props at (0, 0.09, -7.5)
    this.iceHoleGrp = new THREE.Group();
    this.iceHoleGrp.position.set(0, 0.09, -7.5);
    const holeRimMat = new THREE.MeshPhysicalMaterial({
      color: 0xc8e7f4,
      roughness: 0.18,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      side: THREE.DoubleSide,
    });
    const holeWall = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.74, 0.24, 36, 1, true), holeRimMat);
    holeWall.position.y = -0.11;
    this.iceHoleGrp.add(holeWall);
    const rimSnowMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({ color: 0xc2d8eb, roughness: 0.88, metalness: 0 }),
      0.92
    );
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.15;
      const r = 2.76 + Math.random() * 0.34;
      const chunk = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.18 + Math.random() * 0.16, 0),
        i % 3 === 0 ? rimSnowMat : holeRimMat
      );
      chunk.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r);
      chunk.scale.set(1.25, 0.45 + Math.random() * 0.35, 1.15);
      chunk.rotation.set(Math.random(), Math.random() * 3, Math.random());
      chunk.castShadow = true;
      chunk.receiveShadow = true;
      this.iceHoleGrp.add(chunk);
    }
    // Ice-fishing bucket & red hand auger beside the hole
    const iceBucket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.34, 12), stdMat(0x285f8c, 0.55));
    iceBucket.position.set(2.95, 0.18, 0.55);
    iceBucket.castShadow = true;
    const augerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.95, 8), stdMat(0xb82b24, 0.4, 0.4));
    augerShaft.position.set(3.25, 0.45, 0.15);
    augerShaft.rotation.z = 0.24;
    augerShaft.castShadow = true;
    this.iceHoleGrp.add(iceBucket, augerShaft);
    this.iceHoleGrp.visible = false;
    this.scene.add(this.iceHoleGrp);

    this.cracksGrp = new THREE.Group();
    const crackMat = new THREE.LineBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.65 });
    for (let c = 0; c < 26; c++) {
      const pts: THREE.Vector3[] = [];
      const fromHole = c < 10;
      const startAngle = (c / 10) * Math.PI * 2 + Math.random() * 0.3;
      let px = fromHole ? Math.cos(startAngle) * 2.75 : (Math.random() - 0.5) * 90;
      let pz = fromHole ? -7.5 + Math.sin(startAngle) * 2.75 : (Math.random() - 0.5) * 90;
      const a = fromHole ? startAngle : Math.random() * Math.PI * 2;
      for (let j = 0; j < 6; j++) {
        pts.push(new THREE.Vector3(px, 0.102, pz));
        px += Math.cos(a + (j % 2 ? 0.34 : -0.28)) * (2.2 + Math.random() * 4.5);
        pz += Math.sin(a + (j % 2 ? 0.34 : -0.28)) * (2.2 + Math.random() * 4.5);
      }
      this.cracksGrp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), crackMat));
    }
    this.cracksGrp.visible = false;
    this.scene.add(this.cracksGrp);

    // Winter: ambient snowfall (works even in clear weather)
    const SN = 900;
    this.snowPos = new Float32Array(SN * 3);
    for (let i = 0; i < SN; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * 52;
      this.snowPos[i * 3 + 1] = Math.random() * 26;
      this.snowPos[i * 3 + 2] = -Math.random() * 48;
    }
    const sng = new THREE.BufferGeometry();
    sng.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    this.snowPoints = new THREE.Points(
      sng,
      new THREE.PointsMaterial({
        size: 0.17,
        map: this.particleTex,
        alphaTest: 0.02,
        color: 0xeaf3fa,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);

    // Winter: snowdrifts along the shore (#b8cce4 EON snow, zero blown-out white)
    this.winterShoreGrp = new THREE.Group();
    const driftMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({ color: 0xb8cce4, roughness: 0.92, metalness: 0 }),
      0.92
    );
    for (let i = 0; i < 46; i++) {
      const side = i % 2 ? 1 : -1;
      const drift = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), driftMat);
      drift.scale.set(1.6 + Math.random() * 2.4, 0.22 + Math.random() * 0.26, 1.2 + Math.random() * 1.8);
      drift.position.set(side * (11 + Math.random() * 30), 0.12, -14 + Math.random() * 30);
      drift.rotation.y = Math.random() * Math.PI;
      drift.receiveShadow = true;
      this.winterShoreGrp.add(drift);
    }
    this.winterShoreGrp.visible = false;
    this.scene.add(this.winterShoreGrp);

    // Winter night: aurora curtains in the sky
    this.auroraMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 80, 1, 1),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `
          varying vec2 vUv;
          uniform float uTime;
          uniform float uAlpha;
          void main(){
            float x = vUv.x * 9.0;
            float wave = sin(x + uTime * 0.25) * 0.5 + sin(x * 2.3 - uTime * 0.18) * 0.3 + sin(x * 4.1 + uTime * 0.4) * 0.12;
            float band = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
            float rays = 0.55 + 0.45 * sin(x * 14.0 + wave * 3.0 + uTime * 0.6);
            float edge = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
            float a = band * rays * edge * (0.6 + 0.4 * wave) * uAlpha;
            vec3 col = mix(vec3(0.10, 0.62, 0.38), vec3(0.42, 0.22, 0.62), smoothstep(0.25, 0.9, vUv.y));
            gl_FragColor = vec4(col * a * 0.55, a * 0.55);
          }
        `,
      })
    );
    this.auroraMesh.position.set(0, 58, -190);
    this.auroraMesh.renderOrder = -1;
    this.auroraMesh.visible = false;
    this.scene.add(this.auroraMesh);

    // Terrain ring & curved shore banks with granular PBR + EON diffuse textures
    this.ringMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0x3a5a2a,
        map: terrainGrass.map,
        bumpMap: terrainGrass.bumpMap,
        bumpScale: 0.06,
        roughnessMap: terrainGrass.roughnessMap,
        roughness: 0.9,
      }),
      0.92
    );
    this.ringMesh = new THREE.Mesh(new THREE.RingGeometry(108, 430, 64).rotateX(-Math.PI / 2), this.ringMat);
    this.ringMesh.position.y = 0.35;
    this.ringMesh.receiveShadow = true;
    this.scene.add(this.ringMesh);

    this.beachMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0x8a7754,
        map: terrainSand.map,
        bumpMap: terrainSand.bumpMap,
        bumpScale: 0.05,
        roughnessMap: terrainSand.roughnessMap,
        roughness: 0.88,
      }),
      0.88
    );
    this.beachMesh = new THREE.Mesh(new THREE.BoxGeometry(125, 1.2, 36), this.beachMat);
    this.beachMesh.position.set(0, -0.15, 25);
    this.beachMesh.receiveShadow = true;
    this.scene.add(this.beachMesh);

    this.leftBankMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0x475e32,
        map: terrainGrass.map,
        bumpMap: terrainGrass.bumpMap,
        bumpScale: 0.05,
        roughnessMap: terrainGrass.roughnessMap,
        roughness: 0.92,
      }),
      0.92
    );
    const leftBank = new THREE.Mesh(new THREE.SphereGeometry(9.5, 16, 10), this.leftBankMat);
    leftBank.position.set(-16.5, -1.65, -17.5);
    leftBank.scale.set(1.25, 0.24, 1.45);
    leftBank.receiveShadow = true;
    this.scene.add(leftBank);

    this.rightBankMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0x555437,
        map: terrainGrass.map,
        bumpMap: terrainGrass.bumpMap,
        bumpScale: 0.05,
        roughnessMap: terrainGrass.roughnessMap,
        roughness: 0.92,
      }),
      0.92
    );
    const rightBank = new THREE.Mesh(new THREE.SphereGeometry(8.5, 16, 10), this.rightBankMat);
    rightBank.position.set(15.5, -1.55, -14.5);
    rightBank.scale.set(1.2, 0.24, 1.35);
    rightBank.receiveShadow = true;
    this.scene.add(rightBank);

    // Pier dock & props
    const dockGroup = new THREE.Group();
    this.scene.add(dockGroup);
    this.woodMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: pierWood.map,
        bumpMap: pierWood.bumpMap,
        bumpScale: 0.035,
        roughnessMap: pierWood.roughnessMap,
        roughness: 0.78,
      }),
      0.82
    );
    const woodMat = this.woodMat;
    const dockBase = new THREE.Mesh(softBoxGeometry(3.0, 0.22, 12, 0.03), woodMat);
    dockBase.position.set(0, 0.55, 6.2);
    dockBase.receiveShadow = true;
    dockBase.castShadow = true;
    dockGroup.add(dockBase);

    const sideDock = new THREE.Mesh(softBoxGeometry(4.4, 0.2, 2.5, 0.03), woodMat);
    sideDock.position.set(-3.0, 0.54, 4.2);
    sideDock.receiveShadow = true;
    sideDock.castShadow = true;
    dockGroup.add(sideDock);

    this.postMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0x7c5b40,
        map: pierWood.map,
        bumpMap: pierWood.bumpMap,
        bumpScale: 0.03,
        roughnessMap: pierWood.roughnessMap,
        roughness: 0.88,
      }),
      0.88
    );
    const postMat = this.postMat;
    dockBase.material = postMat; // darker, weathered boards underneath: gaps between planks stay dark
    sideDock.material = postMat;
    this.ironMat = new THREE.MeshPhysicalMaterial({
      color: 0x2d3742,
      map: metalTex.map,
      bumpMap: metalTex.bumpMap,
      bumpScale: 0.012,
      roughnessMap: metalTex.roughnessMap,
      roughness: 0.28,
      metalness: 0.88,
      clearcoat: 0.35,
      anisotropy: 0.7,
    });
    this.brassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4a442,
      map: metalTex.map,
      bumpMap: metalTex.bumpMap,
      bumpScale: 0.01,
      roughnessMap: metalTex.roughnessMap,
      roughness: 0.22,
      metalness: 0.9,
      clearcoat: 0.55,
      anisotropy: 0.7,
    });
    const ironMat = this.ironMat;
    const brassMat = this.brassMat;
    const capMat = ironMat;
    for (const sx of [-1.32, 1.32]) {
      for (const sz of [1.2, 4.5, 7.8, 11]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.35, 12), postMat);
        post.position.set(sx, 0.22, sz);
        post.castShadow = true;
        dockGroup.add(post);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.05, 12), capMat);
        cap.position.set(sx, 1.4, sz);
        dockGroup.add(cap);
      }
    }
    for (const sx of [-4.7, -3.1]) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.1, 10), postMat);
      sp.position.set(sx, 0.2, 3.2);
      sp.castShadow = true;
      dockGroup.add(sp);
    }

    // Wooden bench & landing net on side pier
    const bench = new THREE.Group();
    bench.position.set(-3.5, 0.66, 4.2);
    const bSeat = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.07, 0.52), woodMat);
    bSeat.position.y = 0.42;
    bSeat.castShadow = true;
    bench.add(bSeat);
    for (const lx of [-0.6, 0.6]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.44), postMat);
      leg.position.set(lx, 0.21, 0);
      bench.add(leg);
    }
    dockGroup.add(bench);

    // Leaning landing net
    const netGrp = new THREE.Group();
    netGrp.position.set(1.18, 0.68, 3.4);
    netGrp.rotation.z = -0.22;
    netGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 1.5, 8), ironMat).translateY(0.75));
    netGrp.add(new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.018, 6, 16), ironMat).translateY(1.65));
    dockGroup.add(netGrp);

    const ropeMat = stdMat(0xb89c6a, 0.95);
    this.buildPierDetails(dockGroup, woodMat, postMat, ironMat, ropeMat);

    // Pier wrought-iron lantern anchored on the front-right pier corner post with swinging chain & volumetric light cone
    const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.5, 10), ironMat);
    lampPost.position.set(1.32, 1.4, 1.2);
    lampPost.castShadow = true;
    dockGroup.add(lampPost);
    const lampArm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.05), ironMat);
    lampArm.position.set(1.12, 2.55, 1.2);
    dockGroup.add(lampArm);

    this.lampPivot = new THREE.Group();
    this.lampPivot.position.set(0.96, 2.53, 1.2);
    dockGroup.add(this.lampPivot);

    const lampChain = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 6), ironMat);
    lampChain.position.y = -0.08;
    const lampHood = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.12, 8), ironMat);
    lampHood.position.y = -0.17;
    const lampGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff3dc,
      roughness: 0.08,
      metalness: 0,
      // real transmission renders the whole opaque scene a second time (also inside the mirror and GI passes):
      // phones get plain alpha glass instead, the lamp is a few centimetres wide
      transmission: this.isSoftwareGl || this.isMobile ? 0 : 0.85,
      ior: 1.5,
      thickness: 0.22,
      clearcoat: 1.0,
      transparent: true,
      opacity: this.isSoftwareGl ? 0.24 : this.isMobile ? 0.34 : 1,
    });
    const lampGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.24, 12), lampGlassMat);
    lampGlass.position.y = -0.32;
    this.lampM = new THREE.Mesh(
      new THREE.SphereGeometry(0.044, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffd080,
        emissive: 0xff9f38,
        emissiveIntensity: 1.55,
        roughness: 0.22,
      })
    );
    this.lampM.position.set(0, -0.32, 0);
    const lampBaseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.05, 10), ironMat);
    lampBaseCap.position.y = -0.45;
    this.lampHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xffbe66,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.lampHalo.scale.set(2.8, 2.8, 1);
    this.lampHalo.position.set(0, -0.32, 0);
    this.lampRayMat = new THREE.MeshBasicMaterial({
      map: makeGodRayTexture(),
      color: 0xffcc77,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.lampRayCone = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 1.95, 4.2, 18, 1, true), this.lampRayMat);
    this.lampRayCone.position.set(0, -2.4, 0);
    this.lampRayCone.visible = false;
    this.lampPivot.add(lampChain, lampHood, lampGlass, this.lampM, lampBaseCap, this.lampHalo, this.lampRayCone);

    // Subtle brass wind-arrow weather vane on left pier post
    this.vane = new THREE.Group();
    this.vane.position.set(-1.32, 1.54, 1.2);
    this.vane.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.24, 6), ironMat));
    const vaneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 6).rotateZ(Math.PI / 2), brassMat);
    vaneShaft.position.y = 0.12;
    const vaneTip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.06, 6).rotateZ(-Math.PI / 2), brassMat);
    vaneTip.position.set(0.14, 0.12, 0);
    this.vane.add(vaneShaft, vaneTip);
    dockGroup.add(this.vane);

    // Tackle box & galvanized bucket
    const tackleBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.32, 0.36), stdMat(0xc83e2b, 0.38, 0.25));
    tackleBox.position.set(-1.05, 0.86, 2.6);
    tackleBox.rotation.y = 0.35;
    tackleBox.castShadow = true;
    dockGroup.add(tackleBox);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.34, 14), this.ironMat);
    bucket.position.set(-0.95, 0.87, 1.8);
    bucket.castShadow = true;
    dockGroup.add(bucket);

    // Winter pier Christmas decor & seasonal outdoor pier props
    this.xmasGrp = new THREE.Group();
    this.xmasGrp.visible = false;
    dockGroup.add(this.xmasGrp);
    const xmasTree = new THREE.Group();
    xmasTree.position.set(-1.05, 0.72, 1.25);
    this.xmasGrp.add(xmasTree);
    for (let tier = 0; tier < 3; tier++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42 - tier * 0.1, 0.58, 8), stdMat(0x1b5e2e, 0.8));
      cone.position.y = 0.32 + tier * 0.34;
      cone.castShadow = true;
      xmasTree.add(cone);
    }
    xmasTree.add(
      new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshStandardMaterial({
          color: 0xffdf4d,
          emissive: 0xffd240,
          emissiveIntensity: 1.6,
          roughness: 0.2,
          metalness: 0.65,
        })
      ).translateY(1.36)
    );
    const gCols = [0xff3b3b, 0x3bff6f, 0x3bc8ff, 0xffd93b, 0xff59e6];
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1.32 : -1.32;
      const pz = 1.3 + (i / 22) * 9.4;
      const col = gCols[i % gCols.length];
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 8, 8),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 1.3,
          roughness: 0.25,
        })
      );
      b.position.set(side, 1.12 - Math.sin(i * 0.9) * 0.08, pz);
      this.xmasGrp.add(b);
      this.garlandBulbs.push({ m: b, c: col, idx: i });
    }
    this.xmasLight = new THREE.PointLight(0xffaa44, 0, 9);
    this.xmasLight.position.set(0, 1.4, 3.5);
    this.xmasGrp.add(this.xmasLight);

    // Winter snowdrifts & icicles along the pier (#b8cce4 EON snow)
    this.winterDockGrp = new THREE.Group();
    this.winterDockGrp.visible = false;
    dockGroup.add(this.winterDockGrp);
    const pierSnowMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({ color: 0xb8cce4, roughness: 0.92, metalness: 0 }),
      0.92
    );
    for (const sx of [-1.2, 1.2]) {
      for (let z = 1.4; z <= 10.8; z += 1.6) {
        const snow = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), pierSnowMat);
        snow.scale.set(1.2, 0.34, 1.8);
        snow.position.set(sx, 0.72, z);
        this.winterDockGrp.add(snow);
      }
      for (const sz of [1.2, 4.5, 7.8]) {
        const icicle = new THREE.Mesh(
          new THREE.ConeGeometry(0.032, 0.22, 6),
          new THREE.MeshPhysicalMaterial({ color: 0xdff6ff, roughness: 0.1, transparent: true, opacity: 0.82 })
        );
        icicle.rotation.x = Math.PI;
        icicle.position.set(sx * 1.02, 0.45, sz);
        this.winterDockGrp.add(icicle);
      }
    }

    // Spring pier wooden flower boxes + pastel pink blossoms
    this.springDockGrp = new THREE.Group();
    this.springDockGrp.visible = false;
    dockGroup.add(this.springDockGrp);
    for (const sx of [-1.05, 1.05]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.28), stdMat(0x6e472b, 0.85));
      box.position.set(sx, 0.82, 4.55);
      box.castShadow = true;
      this.springDockGrp.add(box);
      for (let f = 0; f < 5; f++) {
        const blossom = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 8, 6),
          stdMat(f % 2 === 0 ? 0xffb3d1 : 0xffe4f0, 0.65)
        );
        blossom.position.set(sx + (f - 2) * 0.08, 0.96 + (f % 2) * 0.04, 4.55);
        this.springDockGrp.add(blossom);
      }
    }

    // Summer dock beach umbrella, sunflower pot & cool drink cooler
    this.summerDockGrp = new THREE.Group();
    this.summerDockGrp.visible = false;
    dockGroup.add(this.summerDockGrp);
    const umbPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 2.15, 8), stdMat(0xe5e7eb, 0.4, 0.6));
    umbPole.position.set(-4.05, 1.72, 4.5);
    this.summerDockGrp.add(umbPole);
    const umbCanopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 0.42, 8),
      stdMat(0xef4444, 0.65)
    );
    umbCanopy.position.set(-4.05, 2.75, 4.5);
    umbCanopy.castShadow = true;
    this.summerDockGrp.add(umbCanopy);
    const umbTrim = new THREE.Mesh(new THREE.TorusGeometry(1.14, 0.035, 6, 16).rotateX(Math.PI / 2), stdMat(0xffffff, 0.6));
    umbTrim.position.set(-4.05, 2.55, 4.5);
    this.summerDockGrp.add(umbTrim);
    const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.3), stdMat(0x0ea5e9, 0.4));
    cooler.position.set(-2.35, 0.85, 4.4);
    cooler.castShadow = true;
    this.summerDockGrp.add(cooler);

    // Autumn carved glowing pumpkins & dry maple piles on pier posts
    this.autumnDockGrp = new THREE.Group();
    this.autumnDockGrp.visible = false;
    dockGroup.add(this.autumnDockGrp);
    const pumpkinSpots: Array<[number, number, number]> = [
      [-1.32, 1.54, 4.5],
      [1.32, 1.54, 4.5],
      [-3.15, 1.24, 4.2],
    ];
    for (const [px, py, pz] of pumpkinSpots) {
      const pGrp = new THREE.Group();
      pGrp.position.set(px, py, pz);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), stdMat(0xe66914, 0.55));
      body.scale.set(1.15, 0.84, 1.15);
      body.castShadow = true;
      pGrp.add(body);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.08, 6), stdMat(0x3a5220, 0.85));
      stem.position.y = 0.14;
      pGrp.add(stem);
      const eyes = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.04, 0.02),
        new THREE.MeshStandardMaterial({ color: 0xffd152, emissive: 0xffa629, emissiveIntensity: 2.0, roughness: 0.3 })
      );
      eyes.position.set(0, 0.02, 0.16);
      pGrp.add(eyes);
      const pLight = new THREE.PointLight(0xff8c2b, 0.9, 5);
      pLight.position.set(0, 0.12, 0.2);
      pGrp.add(pLight);
      this.autumnPumpkins.push({ light: pLight });
      this.autumnDockGrp.add(pGrp);
    }

    // Seasonal drifting cherry-blossom petals (Spring) / maple leaves (Autumn)
    const PN = 140;
    this.seasonPetalsPos = new Float32Array(PN * 3);
    for (let i = 0; i < PN; i++) {
      this.seasonPetalsPos[i * 3] = (Math.random() - 0.5) * 32;
      this.seasonPetalsPos[i * 3 + 1] = 0.4 + Math.random() * 10;
      this.seasonPetalsPos[i * 3 + 2] = 2 - Math.random() * 24;
      this.seasonPetalsVel.push({
        vx: 0.4 + Math.random() * 0.7,
        vy: 0.65 + Math.random() * 0.75,
        ph: Math.random() * Math.PI * 2,
      });
    }
    const petalGeo = new THREE.BufferGeometry();
    petalGeo.setAttribute('position', new THREE.BufferAttribute(this.seasonPetalsPos, 3));
    this.seasonPetals = new THREE.Points(
      petalGeo,
      new THREE.PointsMaterial({
        size: 0.24,
        map: particleTex,
        alphaTest: 0.02,
        color: 0xffb7d5,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    this.seasonPetals.visible = false;
    this.scene.add(this.seasonPetals);

    // Fisherman's cabin on the left shore + chimney smoke
    this.cabinMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: cabinWood.map,
        bumpMap: cabinWood.bumpMap,
        bumpScale: 0.035,
        roughnessMap: cabinWood.roughnessMap,
        roughness: 0.82,
      }),
      0.84
    );
    const cabinMat = this.cabinMat;
    this.stoneMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: stoneTex.map,
        bumpMap: stoneTex.bumpMap,
        bumpScale: 0.045,
        roughnessMap: stoneTex.roughnessMap,
        roughness: 0.88,
      }),
      0.9
    );
    const stoneMat = this.stoneMat;
    this.scWinMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d5e,
      emissive: 0xffcf77,
      emissiveIntensity: 1.2,
      roughness: 0.24,
      metalness: 0.1,
    });
    this.shoreCabin = buildFishermanCabin(cabinMat, stdMat(0x4a291a, 0.85), stoneMat, this.scWinMat);
    this.shoreCabin.group.position.set(-15.5, 0.32, -17.5);
    this.shoreCabin.group.rotation.y = -1.78;
    this.scene.add(this.shoreCabin.group);

    for (let i = 0; i < 12; i++) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: particleTex, color: 0xdce4ea, transparent: true, opacity: 0, depthWrite: false })
      );
      s.visible = false;
      this.scene.add(s);
      this.smokePuffs.push({ s, life: 0, maxLife: 4 });
    }

    // Morning mist over the lake
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: particleTex, color: 0xe6f4ff, transparent: true, opacity: 0, depthWrite: false })
      );
      const baseX = (Math.random() - 0.5) * 60;
      s.position.set(baseX, 0.8 + Math.random() * 0.6, -12 - Math.random() * 35);
      s.scale.set(16 + Math.random() * 10, 3.2, 1);
      this.scene.add(s);
      this.mistSprites.push({ s, baseX, ph: Math.random() * 6.28 });
    }

    // Moored detailed curved rowboat with oars, tackle box, and swaying bow lantern
    this.shoreBoat = buildRowboat(woodMat, stdMat(0x4a2d18, 0.8), brassMat, true);
    this.shoreBoat.group.position.set(4.5, 0.06, -2.8);
    this.shoreBoat.group.rotation.y = 0.52;
    this.scene.add(this.shoreBoat.group);

    // Coastal wooden boardwalk linking pier to Shop Kiosk, Cabin & Tent
    const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(24.5, 0.16, 2.2), woodMat);
    boardwalk.position.set(-0.5, 0.56, 11.4);
    boardwalk.receiveShadow = true;
    boardwalk.castShadow = true;
    this.scene.add(boardwalk);

    // Arthur's Shoreline Bait & Tackle Kiosk right beside boardwalk (-6.8, 0.45, 9.4)
    const shopKiosk = new THREE.Group();
    shopKiosk.position.set(-6.8, 0.45, 9.4);
    this.scene.add(shopKiosk);
    const kBase = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.05, 2.2), cabinMat);
    kBase.position.y = 0.52;
    kBase.castShadow = true;
    kBase.receiveShadow = true;
    const kCounter = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.12, 0.65), woodMat);
    kCounter.position.set(0, 1.08, 1.12);
    kCounter.castShadow = true;
    const kBack = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.45, 0.25), cabinMat);
    kBack.position.set(0, 1.75, -0.95);
    const kRoof = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.16, 2.85), stdMat(0xb8382c, 0.72));
    kRoof.position.set(0, 2.55, 0.12);
    kRoof.rotation.x = 0.14;
    kRoof.castShadow = true;
    for (const px of [-1.45, 1.45]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.5, 8), postMat);
      post.position.set(px, 1.8, 1.02);
      shopKiosk.add(post);
    }
    this.kioskSign = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.42, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xe7c16a, roughness: 0.42, metalness: 0.25 })
    );
    this.kioskSign.position.set(0, 2.38, 1.32);
    const kLanternGlass = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), lampGlassMat);
    kLanternGlass.position.set(1.22, 2.2, 1.15);
    const kLantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd778, emissive: 0xffb84d, emissiveIntensity: 1.45, roughness: 0.2 })
    );
    kLantern.position.set(1.22, 2.2, 1.15);
    shopKiosk.add(kBase, kCounter, kBack, kRoof, this.kioskSign, kLanternGlass, kLantern);

    // Exterior kiosk detailing: layered counter fascia, brass edging, timber braces,
    // bait jars and a compact rod display make the shoreline stall read as a lived-in shop.
    const kioskTrimMat = new THREE.MeshStandardMaterial({ color: 0x68452b, roughness: 0.72 });
    const kioskBrassMat = new THREE.MeshStandardMaterial({ color: 0xc49a50, metalness: 0.72, roughness: 0.3 });
    const kioskGlassMat = new THREE.MeshPhysicalMaterial({ color: 0xb9e5e9, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.38, depthWrite: false });
    const kioskLabelMat = new THREE.MeshStandardMaterial({ color: 0xf2dfb5, roughness: 0.8 });
    // Counter front apron and corner caps
    const apron = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.34, 0.10), cabinMat);
    apron.position.set(0, 0.86, 1.43);
    shopKiosk.add(apron);
    const counterEdge = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.045, 0.70), kioskBrassMat);
    counterEdge.position.set(0, 1.145, 1.12);
    shopKiosk.add(counterEdge);
    for (const x of [-1.52, 1.52]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.12), kioskTrimMat);
      cap.position.set(x, 0.88, 1.46);
      shopKiosk.add(cap);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.82, 0.09), postMat);
      brace.position.set(x * 0.88, 1.75, 0.98);
      brace.rotation.z = x < 0 ? -0.13 : 0.13;
      shopKiosk.add(brace);
    }
    // Small shelves behind the counter with bait tins and glass jars
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.075, 0.42), woodMat);
    shelf.position.set(0, 1.52, -0.72);
    shopKiosk.add(shelf);
    for (let i = 0; i < 5; i++) {
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.11, 0.25, 12), kioskGlassMat);
      jar.position.set(-0.88 + i * 0.44, 1.69, -0.70);
      shopKiosk.add(jar);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.035, 12), kioskBrassMat);
      lid.position.set(-0.88 + i * 0.44, 1.835, -0.70);
      shopKiosk.add(lid);
      const bait = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshStandardMaterial({ color: [0x9b6840, 0xb4a06b, 0x6d8b63, 0x9c5d48, 0x8797a0][i], roughness: 0.9 }));
      bait.position.set(-0.88 + i * 0.44, 1.68, -0.70);
      shopKiosk.add(bait);
    }
    // Hanging hooks and a pair of rods on the kiosk's right side
    for (let i = 0; i < 3; i++) {
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 12, Math.PI * 1.45), kioskBrassMat);
      hook.position.set(0.82 + i * 0.22, 1.34, 1.50);
      hook.rotation.x = Math.PI / 2;
      shopKiosk.add(hook);
    }
    for (let i = 0; i < 2; i++) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 2.15, 8), new THREE.MeshStandardMaterial({ color: i ? 0x293d4b : 0x80552f, roughness: 0.36, metalness: 0.18 }));
      rod.position.set(1.78 + i * 0.13, 1.72, 0.15);
      rod.rotation.z = -0.12;
      shopKiosk.add(rod);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), kioskTrimMat);
      grip.position.set(rod.position.x, 0.78, 0.15);
      grip.rotation.z = -0.12;
      shopKiosk.add(grip);
    }
    // Sign backing, small brass studs and a warm lower trim
    const signBacking = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.49, 0.055), kioskTrimMat);
    signBacking.position.set(0, 2.38, 1.275);
    shopKiosk.add(signBacking);
    for (const x of [-0.82, 0.82]) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), kioskBrassMat);
      stud.position.set(x, 2.38, 1.37);
      shopKiosk.add(stud);
    }
    // Subtle plank seams on the side panels add scale without expensive textures.
    for (const z of [-0.35, 0.05, 0.45]) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.92, 0.018), kioskTrimMat);
      seam.position.set(1.56, 0.54, z);
      shopKiosk.add(seam);
    }

    // Walkable Fisherman's House entrance porch (-12.2, 0.45, 13.3) facing boardwalk
    const shoreHouseEnt = buildFishermanCabin(cabinMat, stdMat(0x4a291a, 0.85), stoneMat, this.scWinMat);
    shoreHouseEnt.group.position.set(-12.2, 0.45, 13.3);
    shoreHouseEnt.group.rotation.y = Math.PI - 0.18;
    this.scene.add(shoreHouseEnt.group);

    // Campfire + tripod + kettle on the right beach near boardwalk (8.6, 0.45, 9.5)
    const fireGroup = new THREE.Group();
    fireGroup.position.set(8.6, 0.45, 9.5);
    this.scene.add(fireGroup);
    for (let i = 0; i < 8; i++) {
      const stn = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), stdMat(0x5d6166, 0.9));
      const a = (i / 8) * Math.PI * 2;
      stn.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55);
      fireGroup.add(stn);
    }
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.85, 7), stdMat(0x3a2414, 0.95));
      log.position.set(0, 0.08, 0);
      log.rotation.z = 1.15;
      log.rotation.y = i * 1.57;
      fireGroup.add(log);
    }
    for (let i = 0; i < 3; i++) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.65, 6), stdMat(0x3a2618));
      const ang = i * 2.09;
      pole.position.set(Math.cos(ang) * 0.38, 0.65, Math.sin(ang) * 0.38);
      pole.rotation.z = Math.cos(ang) * 0.32;
      pole.rotation.x = -Math.sin(ang) * 0.32;
      fireGroup.add(pole);
    }
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), ironMat);
    kettle.position.y = 0.72;
    fireGroup.add(kettle);
    this.fireLight = new THREE.PointLight(0xff7722, 0, 18, 1);
    this.fireLight.position.set(0, 0.55, 0);
    fireGroup.add(this.fireLight);
    this.flameMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.58, 7),
      new THREE.MeshStandardMaterial({
        color: 0xff9433,
        emissive: 0xff6a1a,
        emissiveIntensity: 1.55,
        transparent: true,
        opacity: 0.9,
        roughness: 0.3,
      })
    );
    this.flameMesh.position.y = 0.32;
    fireGroup.add(this.flameMesh);
    this.fireHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xff6a1a,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.fireHalo.scale.set(2.1, 2.1, 1);
    this.fireHalo.position.y = 0.38;
    fireGroup.add(this.fireHalo);

    const fireLogBench = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.24, 2.1, 8).rotateZ(Math.PI / 2),
      stdMat(0x523620, 0.9)
    );
    fireLogBench.position.set(8.6, 0.56, 10.6);
    fireLogBench.castShadow = true;
    this.scene.add(fireLogBench);

    // 3D Pitched Fisherman's Tent campsite on right beach with procedural ripstop canvas PBR + EON + fabric sheen
    this.tentGroup = new THREE.Group();
    this.tentGroup.position.set(10.8, 0.45, 11.8);
    this.tentGroup.rotation.y = -2.35;
    this.tentMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0x357256,
        map: tentTex.map,
        bumpMap: tentTex.bumpMap,
        bumpScale: 0.035,
        roughnessMap: tentTex.roughnessMap,
        roughness: 0.86,
        sheen: 0.55,
        sheenRoughness: 0.85,
        sheenColor: new THREE.Color(0x9ec8b0),
        side: THREE.DoubleSide,
      }),
      0.9
    );
    const tentTrimMat = stdMat(0xe07a34, 0.65);
    const tentBody = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 2.8, 3, 1, false), this.tentMat);
    tentBody.rotation.z = Math.PI / 2;
    tentBody.rotation.y = Math.PI / 2;
    tentBody.scale.set(1.0, 1.0, 0.88);
    tentBody.position.y = 0.78;
    tentBody.castShadow = true;
    tentBody.receiveShadow = true;
    this.tentGroup.add(tentBody);
    const tentOpening = new THREE.Mesh(
      new THREE.ConeGeometry(0.9, 1.4, 3),
      new THREE.MeshStandardMaterial({ color: 0x0b1612, roughness: 0.95 })
    );
    tentOpening.position.set(0, 0.65, 1.41);
    tentOpening.scale.set(0.95, 1.0, 0.08);
    this.tentGroup.add(tentOpening);
    const sleepRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.85, 8).rotateZ(Math.PI / 2), tentTrimMat);
    sleepRoll.position.set(-0.35, 0.22, 1.48);
    this.tentGroup.add(sleepRoll);
    const lanternGlass = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), lampGlassMat);
    lanternGlass.position.set(0.75, 0.42, 1.45);
    const lanternMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd275, emissive: 0xffa833, emissiveIntensity: 1.35, roughness: 0.2 })
    );
    lanternMesh.position.set(0.75, 0.42, 1.45);
    this.tentGroup.add(lanternGlass, lanternMesh);
    this.tentLanternLight = new THREE.PointLight(0xffb44c, 0, 12);
    this.tentLanternLight.position.set(0.75, 0.55, 1.45);
    this.tentGroup.add(this.tentLanternLight);
    this.tentLanternHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xffb44c,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.tentLanternHalo.scale.set(1.6, 1.6, 1);
    this.tentLanternHalo.position.copy(lanternMesh.position);
    this.tentGroup.add(this.tentLanternHalo);
    this.scene.add(this.tentGroup);

    // =========================================================================
    // Far Horizon Village, Cottages, Jetties & Headland Lighthouse
    // =========================================================================
    this.horizonVillage = buildHorizonVillage();
    this.scene.add(this.horizonVillage.group);

    // =========================================================================
    // Per-Location Signature 3D Landmarks & Shore Props
    // =========================================================================
    // 0. Forest Lake: weathered side walkways, fallen pine log & quiet reed cove
    this.locLakeGrp = new THREE.Group();
    const oldWalkway = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 4.8), woodMat);
    oldWalkway.position.set(11.6, 0.42, 4.6);
    oldWalkway.rotation.y = -0.35;
    oldWalkway.castShadow = true;
    const fallenLog = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 4.6, 8).rotateZ(Math.PI / 2), stdMat(0x4b3524, 0.92));
    fallenLog.position.set(-10.8, 0.42, 6.2);
    fallenLog.rotation.y = 0.42;
    fallenLog.castShadow = true;
    this.locLakeGrp.add(oldWalkway, fallenLog);
    this.scene.add(this.locLakeGrp);

    // 1. Mountain River cliffs, footbridge & granite boulders
    this.locRiverGrp = new THREE.Group();
    const riverBridge = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 5.2), woodMat);
    riverBridge.position.set(-10.5, 0.55, 3.8);
    riverBridge.rotation.y = 0.25;
    this.locRiverGrp.add(riverBridge);
    const cliffMat = stoneMat;
    for (const [cx, cz, sx, sy, sz] of [
      [-32, -30, 12, 14, 16],
      [34, -34, 14, 16, 18],
      [-26, -58, 16, 20, 14],
      [28, -62, 18, 22, 16],
    ]) {
      const cliff = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), cliffMat);
      cliff.position.set(cx, sy * 0.35, cz);
      cliff.scale.set(sx, sy, sz);
      cliff.castShadow = true;
      cliff.receiveShadow = true;
      this.locRiverGrp.add(cliff);
    }
    for (const [rx, rz, rs] of [
      [-12, -16, 1.4],
      [11, -21, 1.8],
      [-7, -28, 1.2],
      [15, -14, 1.5],
    ]) {
      const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), stdMat(0x525a62, 0.72));
      boulder.position.set(rx, 0.1, rz);
      boulder.scale.set(1.3, 0.75, 1.1);
      boulder.castShadow = true;
      this.locRiverGrp.add(boulder);
    }
    this.scene.add(this.locRiverGrp);

    // 2. Reservoir concrete dam & floating buoys
    this.locDamGrp = new THREE.Group();
    const damWall = new THREE.Mesh(new THREE.BoxGeometry(190, 14, 6), stdMat(0x7d848c, 0.88));
    damWall.position.set(0, 6.2, -88);
    damWall.receiveShadow = true;
    this.locDamGrp.add(damWall);
    for (let bx = -72; bx <= 72; bx += 18) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 16, 8), stdMat(0x636a72, 0.88));
      pillar.position.set(bx, 6.8, -86);
      this.locDamGrp.add(pillar);
    }
    for (const [bx, bz] of [
      [-18, -32],
      [20, -38],
      [0, -52],
    ]) {
      const buoy = new THREE.Group();
      buoy.position.set(bx, 0.12, bz);
      buoy.add(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 0.9, 10), stdMat(0xd93829, 0.45)).translateY(0.35));
      buoy.add(
        new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0xffeb75, emissive: 0xffd23f, emissiveIntensity: 1.4, roughness: 0.25 })
        ).translateY(1.05)
      );
      this.locDamGrp.add(buoy);
    }
    this.scene.add(this.locDamGrp);

    // 3. Sea Bay striped Lighthouse + coastal palms
    this.locBayGrp = new THREE.Group();
    const capeRock = new THREE.Mesh(new THREE.DodecahedronGeometry(9, 0), stdMat(0x5c5346, 0.9));
    capeRock.position.set(-34, 0.4, -48);
    capeRock.scale.set(1.5, 0.42, 1.2);
    this.locBayGrp.add(capeRock);
    const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.35, 13, 14), stdMat(0xf5f5f5, 0.65));
    lhBase.position.set(-34, 8.2, -48);
    lhBase.castShadow = true;
    this.locBayGrp.add(lhBase);
    for (const sy of [5.5, 10.5]) {
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.08, 2.4, 14), stdMat(0xd63628, 0.6));
      stripe.position.set(-34, sy, -48);
      this.locBayGrp.add(stripe);
    }
    const lhCap = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.1, 14), ironMat);
    lhCap.position.set(-34, 16.4, -48);
    this.locBayGrp.add(lhCap);
    this.bayBeacon = new THREE.Group();
    this.bayBeacon.position.set(-34, 15.1, -48);
    this.bayBeacon.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xfff0a0, emissive: 0xffe47a, emissiveIntensity: 2.5, roughness: 0.15 })
      )
    );
    const beamGeo = new THREE.ConeGeometry(4.2, 34, 12, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, 17);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff2b0,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.bayBeacon.add(new THREE.Mesh(beamGeo, beamMat));
    this.locBayGrp.add(this.bayBeacon);
    for (const [px, pz, rot] of [
      [-14, 7.8, 0.2],
      [13.5, 7.6, -0.25],
    ]) {
      const palm = new THREE.Group();
      palm.position.set(px, 0.35, pz);
      palm.rotation.z = rot;
      palm.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 5.2, 8), stdMat(0x7c5a3a, 0.9)).translateY(2.6));
      for (let f = 0; f < 6; f++) {
        const frond = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 2.2), stdMat(0x2e8238, 0.72));
        frond.position.set(0, 5.1, 0);
        frond.rotation.y = (f / 6) * Math.PI * 2;
        frond.rotation.x = 0.42;
        frond.translateZ(1.0);
        palm.add(frond);
      }
      this.locBayGrp.add(palm);
    }
    this.scene.add(this.locBayGrp);

    // 4. Northern Fjord cliffs, bobbing icebergs & night aurora borealis
    this.locFjordGrp = new THREE.Group();
    const fjordCliffMat = stdMat(0x28323c, 0.88);
    for (const [fx, fz, sx, sy, sz] of [
      [-46, -44, 16, 36, 26],
      [48, -48, 18, 40, 28],
      [-58, -82, 24, 48, 22],
      [56, -84, 24, 46, 24],
    ]) {
      const fCliff = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), fjordCliffMat);
      fCliff.position.set(fx, sy * 0.38, fz);
      fCliff.scale.set(sx, sy, sz);
      fCliff.castShadow = true;
      fCliff.receiveShadow = true;
      this.locFjordGrp.add(fCliff);
    }
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xbfeaff,
      roughness: 0.14,
      clearcoat: 0.9,
      metalness: 0.05,
    });
    for (const [ix, iz, sc, ph] of [
      [-18, -34, 2.4, 0.3],
      [22, -46, 3.1, 1.8],
      [-6, -64, 3.8, 3.2],
      [14, -26, 1.7, 4.5],
    ]) {
      const berg = new THREE.Mesh(new THREE.DodecahedronGeometry(sc, 0), iceMat);
      berg.position.set(ix, sc * 0.28, iz);
      berg.scale.set(1.3, 0.72, 1.0);
      berg.castShadow = true;
      this.locFjordGrp.add(berg);
      this.fjordIcebergs.push({ m: berg, baseY: sc * 0.24, ph });
    }
    this.fjordAuroraMat = new THREE.MeshBasicMaterial({
      color: 0x3effb5,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const auroraArc = new THREE.Mesh(new THREE.CylinderGeometry(85, 85, 22, 32, 1, true, 0, Math.PI * 0.8), this.fjordAuroraMat);
    auroraArc.position.set(0, 48, -40);
    auroraArc.rotation.y = Math.PI * 0.6;
    this.locFjordGrp.add(auroraArc);
    this.scene.add(this.locFjordGrp);

    // Instanced foliage, hills, rocks
    const createInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      count: number,
      fn: (o: THREE.Object3D, i: number) => THREE.Color | void
    ) => {
      const im = new THREE.InstancedMesh(geo, mat, count);
      const o = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        o.rotation.set(0, 0, 0);
        o.scale.set(1, 1, 1);
        const tint = fn(o, i);
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        if (tint) im.setColorAt(i, tint);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.scene.add(im);
      return im;
    };

    const reedGeo = buildReedGeometry();
    this.reedMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0x6b7d3a,
        vertexColors: true,
        roughness: 0.84,
      }),
      0.86
    );
    // GPU vertex-displacement wind sway on reeds & cattails with rolling gusts
    this.reedMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.reedShaderUniforms.uTime;
      shader.uniforms.uWind = this.reedShaderUniforms.uWind;
      shader.uniforms.uWindDir = this.reedShaderUniforms.uWindDir;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nuniform float uWindDir;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float reedH = clamp(position.y / 2.15, 0.0, 1.0);
          float reedBend = reedH * reedH * (1.15 - 0.15 * reedH);
          float phase = 0.0;
          vec2 reedXZ = vec2(0.0);
          #ifdef USE_INSTANCING
            reedXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
            phase = reedXZ.x * 0.45 + reedXZ.y * 0.35;
          #endif
          float reedGust = 0.6 + 0.4 * sin(uTime * 0.72 - reedXZ.x * 0.11 * uWindDir - reedXZ.y * 0.07);
          float swayAmt = (0.04 + uWind * 0.22 * reedGust) * reedBend;
          float rDx = (uWindDir * uWind * 0.22 * reedGust * reedBend) + sin(uTime * 1.9 + phase + position.y * 0.75) * swayAmt;
          float rDz = cos(uTime * 1.55 + phase * 1.3) * swayAmt * 0.65;
          transformed.x += rDx;
          transformed.z += rDz;
          transformed.y -= (rDx * rDx + rDz * rDz) * 0.18;
          `
        );
    };
    this.reedIM = createInst(reedGeo, this.reedMat, 195, (o, i) => {
      const s = i % 2 ? 1 : -1;
      o.position.set(s * (8.0 + Math.random() * 14.5), 0, 1.8 - Math.random() * 16.5);
      const sc = 0.68 + Math.random() * 0.68;
      o.scale.set(sc, sc * (0.85 + Math.random() * 0.42), sc);
      o.rotation.set((Math.random() - 0.5) * 0.2, Math.random() * 6.28, (Math.random() - 0.5) * 0.2);
    });
    // Mobile-friendly: dense shoreline reeds do not cast expensive dynamic shadows.
    this.reedIM.castShadow = false;
    this.reedIM.userData.disableShadowCasting = true;

    // Shoreline grass tufts: one InstancedMesh with rolling GPU wind gusts + EON diffuse
    this.grassMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0x5c8c3a,
        vertexColors: true,
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
      0.9
    );
    this.grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.reedShaderUniforms.uTime;
      shader.uniforms.uWind = this.reedShaderUniforms.uWind;
      shader.uniforms.uWindDir = this.reedShaderUniforms.uWindDir;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nuniform float uWindDir;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float gH = clamp(position.y / 0.9, 0.0, 1.0);
          float gBend = gH * gH;
          float gPh = 0.0;
          vec2 gXZ = vec2(0.0);
          #ifdef USE_INSTANCING
            gXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
            gPh = gXZ.x * 0.9 + gXZ.y * 0.7;
          #endif
          float gGust = 0.55 + 0.45 * sin(uTime * 0.85 - gXZ.x * 0.14 * uWindDir - gXZ.y * 0.09);
          float gSway = (0.028 + uWind * 0.16 * gGust) * gBend;
          float gDx = (uWindDir * uWind * 0.18 * gGust * gBend) + sin(uTime * 2.4 + gPh) * gSway + sin(uTime * 4.3 + gPh * 1.7) * gSway * 0.18;
          float gDz = cos(uTime * 1.95 + gPh * 1.4) * gSway * 0.7;
          transformed.x += gDx;
          transformed.z += gDz;
          transformed.y -= (gDx * gDx + gDz * gDz) * 0.25;
          `
        );
    };
    this.grassIM = createInst(buildGrassGeometry(), this.grassMat, 520, (o) => {
      const side = Math.random() < 0.5 ? 1 : -1;
      o.position.set(side * (10 + Math.random() * 36), 0.14, -16 + Math.random() * 34);
      o.rotation.y = Math.random() * 6.28;
      const sc = 0.7 + Math.random() * 0.8;
      o.scale.set(sc, sc * (0.8 + Math.random() * 0.5), sc);
    });
    this.grassIM.castShadow = false;
    this.grassIM.userData.disableShadowCasting = true;

    const pineGeo = buildPineTreeGeometry();
    const spruceGeo = buildSpruceTreeGeometry();
    const willowGeo = buildWillowTreeGeometry();
    this.pineMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: barkTex.map,
        bumpMap: barkTex.bumpMap,
        bumpScale: 0.04,
        roughnessMap: barkTex.roughnessMap,
        roughness: 0.88,
      }),
      0.9
    );
    // GPU vertex-displacement wind sway for pines, spruces & willows (rolling gusts + soft branch flutter)
    this.pineMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.reedShaderUniforms.uTime;
      shader.uniforms.uWind = this.reedShaderUniforms.uWind;
      shader.uniforms.uWindDir = this.reedShaderUniforms.uWindDir;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nuniform float uWindDir;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float treeH = clamp(position.y / 10.0, 0.0, 1.0);
          float treeBend = treeH * treeH * (1.1 - 0.1 * treeH);
          float branchMask = clamp(length(position.xz) / 1.8, 0.0, 1.0);
          float treePh = 0.0;
          vec2 treeXZ = vec2(0.0);
          #ifdef USE_INSTANCING
            treeXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
            treePh = treeXZ.x * 0.21 + treeXZ.y * 0.17;
          #endif
          float treeGust = 0.58 + 0.42 * sin(uTime * 0.55 - treeXZ.x * 0.05 * uWindDir - treeXZ.y * 0.04);
          float treeSway = (0.022 + uWind * 0.115 * treeGust) * treeBend;
          float branchFlutter = sin(uTime * 2.9 + treePh * 1.9 + position.y * 0.85 + position.x) * treeSway * 0.28 * branchMask;
          float tDx = (uWindDir * uWind * 0.14 * treeGust * treeBend) + sin(uTime * 1.12 + treePh) * treeSway + branchFlutter;
          float tDz = cos(uTime * 0.92 + treePh * 1.3) * treeSway * 0.7 + cos(uTime * 2.5 + position.z) * treeSway * 0.16 * branchMask;
          transformed.x += tDx;
          transformed.z += tDz;
          transformed.y -= (tDx * tDx + tDz * tDz) * 0.06;
          `
        );
    };

    this.treeIM = createInst(pineGeo, this.pineMat, 96, (o) => {
      const a = Math.random() * 6.28;
      const r = 112 + Math.random() * 44;
      o.position.set(Math.cos(a) * r, 0.25, Math.sin(a) * r);
      o.rotation.y = Math.random() * 6.28;
      o.scale.setScalar(0.9 + Math.random() * 1.15);
      return new THREE.Color().setHSL(0.32 + (Math.random() - 0.5) * 0.05, 0.45, 0.22 + Math.random() * 0.08);
    });

    this.spruceIM = createInst(spruceGeo, this.pineMat, 82, (o) => {
      const a = Math.random() * 6.28;
      const r = 110 + Math.random() * 48;
      o.position.set(Math.cos(a) * r, 0.25, Math.sin(a) * r);
      o.rotation.y = Math.random() * 6.28;
      o.scale.setScalar(0.95 + Math.random() * 1.1);
      return new THREE.Color().setHSL(0.35 + (Math.random() - 0.5) * 0.04, 0.44, 0.18 + Math.random() * 0.07);
    });

    this.shoreTreeIM = createInst(spruceGeo, this.pineMat, 28, (o, i) => {
      const s = i % 2 ? 1 : -1;
      o.position.set(s * (15 + Math.random() * 24), 0.2, -10 + Math.random() * 24);
      o.rotation.y = Math.random() * 6.28;
      o.scale.setScalar(0.75 + Math.random() * 0.65);
      return new THREE.Color().setHSL(0.32, 0.46, 0.24 + Math.random() * 0.07);
    });

    this.willowIM = createInst(willowGeo, this.pineMat, 14, (o, i) => {
      const s = i % 2 ? 1 : -1;
      o.position.set(s * (13.5 + Math.random() * 12), 0.15, -4 + Math.random() * 16);
      o.rotation.y = Math.random() * 6.28;
      o.scale.setScalar(0.78 + Math.random() * 0.45);
      return new THREE.Color().setHSL(0.28 + (Math.random() - 0.5) * 0.04, 0.45, 0.28 + Math.random() * 0.06);
    });

    const ridge = buildMountainRidgeMesh(rockTex);
    this.mountainMat = ridge.material;
    this.farMountainMat = ridge.farMaterial;
    this.scene.add(ridge.mesh);

    this.rockMat = enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        color: 0x767d80,
        map: rockTex.map,
        bumpMap: rockTex.bumpMap,
        bumpScale: 0.07,
        roughnessMap: rockTex.roughnessMap,
        roughness: 0.84,
        metalness: 0.04,
      }),
      0.9
    );

    // Moss-flecked coastal boulders along side banks, pier approach & far shore
    this.smallRockIM = createInst(buildRockGeometry(0.58, 2), this.rockMat, 30, (o, i) => {
      const s = i % 2 ? 1 : -1;
      if (i < 18) {
        o.position.set(s * (8.6 + Math.random() * 14), -0.04, 1.8 - Math.random() * 15);
      } else {
        o.position.set((Math.random() - 0.5) * 90, 0.05, -75 - Math.random() * 25);
      }
      o.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      o.scale.set(0.9 + Math.random() * 0.9, 0.46 + Math.random() * 0.36, 0.9 + Math.random() * 0.9);
    });

    // Distant pier & NPC fishermen
    const farDock = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.25, 2.8), woodMat);
    farDock.position.set(-28, 0.55, -26);
    farDock.rotation.y = 0.5;
    farDock.castShadow = true;
    this.scene.add(farDock);

    const addNpc = (withBoat: boolean, x: number, z: number, rotY: number) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      let lantern: THREE.Mesh | undefined;
      if (withBoat) {
        const b = buildRowboat(woodMat, postMat, capMat, false);
        g.add(b.group);
        lantern = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0xffdd88, emissive: 0xffb84d, emissiveIntensity: 1.65, roughness: 0.2 })
        );
        lantern.position.set(0, 0.65, -1.65);
        g.add(lantern);
      }
      const person = new THREE.Group();
      person.position.set(0, withBoat ? 0.45 : 0.72, 0);
      const jacketCol = [0xc84b31, 0x2e6f95, 0x4e7a3a, 0xd49a2a][Math.floor(Math.random() * 4)];
      person.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.78, 10), stdMat(jacketCol, 0.8)).translateY(0.35));
      person.add(new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), stdMat(0xebc09a, 0.6)).translateY(0.9));
      person.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.12, 12), stdMat(0x2a353e, 0.8)).translateY(1.02));
      const arm = new THREE.Group();
      arm.position.set(0.24, 0.55, 0.1);
      person.add(arm);
      const nRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.025, 2.8, 6).translate(0, 1.4, 0), stdMat(0x1f2428, 0.4));
      nRod.position.set(0, -0.2, 0.28);
      nRod.rotation.x = -0.95;
      arm.add(nRod);
      g.add(person);
      this.scene.add(g);
      this.npcs.push({ g, arm, withBoat, baseY: withBoat ? 0.04 : 0, phase: Math.random() * 6.28, lantern });
    };

    addNpc(false, -28.8, -25.4, 0.65);
    addNpc(false, -26.8, -26.2, 0.4);
    addNpc(true, -19, -42, 0.3);
    addNpc(true, 24, -48, -0.45);

    // Distant passing motor boat (curved hull + wheelhouse cabin + bow lantern)
    this.farBoat = new THREE.Group();
    const fbRig = buildRowboat(woodMat, stdMat(0x4a2d18, 0.8), brassMat, false);
    fbRig.group.rotation.y = -Math.PI / 2;
    fbRig.group.scale.set(1.05, 1.05, 1.05);
    this.farBoat.add(fbRig.group);
    const fbCabin = new THREE.Mesh(softBoxGeometry(1.18, 0.66, 0.92, 0.06), stdMat(0xdfe6ed, 0.52));
    fbCabin.position.set(0.2, 0.68, 0);
    const fbRoof = new THREE.Mesh(softBoxGeometry(1.32, 0.08, 1.04, 0.02), stdMat(0x284e6c, 0.65));
    fbRoof.position.set(0.18, 1.04, 0);
    this.farBoat.add(fbCabin, fbRoof);
    this.farBoatLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffe49a, emissive: 0xffcc66, emissiveIntensity: 2.1, roughness: 0.2 })
    );
    this.farBoatLight.position.set(1.72, 0.72, 0);
    this.farBoat.add(this.farBoatLight);
    this.farBoat.position.set(-85, 0.05, -72);
    this.scene.add(this.farBoat);

    // Hotspot bubble zone
    this.hotspot = new THREE.Group();
    this.hsRing = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.38, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x7ef0ff, transparent: true, opacity: 0.6, depthWrite: false })
    );
    this.hotspot.add(this.hsRing);
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xd8f8ff, emissive: 0x6eeeff, emissiveIntensity: 0.4, transparent: true, opacity: 0.78, roughness: 0.15 })
      );
      b.position.set((Math.random() - 0.5) * 1.5, 0.08, (Math.random() - 0.5) * 1.5);
      this.hotspot.add(b);
    }
    this.hotspot.position.set(4, 0.06, -14);
    this.scene.add(this.hotspot);

    // Cast Aim Target Ring
    this.aimRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x8ff4ff, transparent: true, opacity: 0.85, depthWrite: false })
    );
    this.aimRing.visible = false;
    this.scene.add(this.aimRing);

    // Dewy wet PBR Water lilies & lotuses (roughness 0.25 + clearcoat)
    this.lilyMat = new THREE.MeshPhysicalMaterial({
      color: 0x5b8a2a,
      map: lilyTex.map,
      bumpMap: lilyTex.bumpMap,
      bumpScale: 0.025,
      roughnessMap: lilyTex.roughnessMap,
      roughness: 0.25,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const lotusPetalGeo = new THREE.ConeGeometry(0.035, 0.15, 5);
    lotusPetalGeo.translate(0, 0.075, 0);
    const lotusPetalMat = stdMat(0xf6a9c8, 0.5);
    const lotusPetalMatIn = stdMat(0xffd1e3, 0.45);
    for (let i = 0; i < 24; i++) {
      const lg = new THREE.Group();
      lg.add(new THREE.Mesh(new THREE.CircleGeometry(0.26, 12).rotateX(-Math.PI / 2), this.lilyMat));
      if (i % 3 === 0) {
        const flower = new THREE.Group();
        const petalCount = 9;
        for (let pi = 0; pi < petalCount; pi++) {
          const ring = pi < 6 ? 0 : 1;
          const a = (pi / (ring ? 3 : 6)) * Math.PI * 2 + ring * 0.5;
          const petal = new THREE.Mesh(lotusPetalGeo, ring ? lotusPetalMatIn : lotusPetalMat);
          petal.position.set(Math.cos(a) * (ring ? 0.018 : 0.04), 0.045, Math.sin(a) * (ring ? 0.018 : 0.04));
          petal.rotation.set(0, -a, 0);
          petal.rotateZ(ring ? -0.35 : -0.85);
          flower.add(petal);
        }
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), stdMat(0xf7c948, 0.6));
        core.position.y = 0.05;
        flower.add(core);
        flower.scale.setScalar(0.85 + Math.random() * 0.5);
        flower.position.set((Math.random() - 0.5) * 0.08, 0.01, (Math.random() - 0.5) * 0.08);
        lg.add(flower);
      }
      lg.position.set((Math.random() - 0.5) * 42, 0, -3 - Math.random() * 24);
      this.scene.add(lg);
      this.leaves.push(lg);
    }

    // Living World: Mallard Duck Family (mother + 3 ducklings) swimming across the bay
    const duckBodyMat = stdMat(0x7d5838, 0.72);
    const duckHeadMat = stdMat(0x1f6e43, 0.45);
    const ducklingMat = stdMat(0xdcb44a, 0.78);
    const duckBillMat = stdMat(0xf59e0b, 0.42);
    const buildDuck = (isMother: boolean) => {
      const d = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), isMother ? duckBodyMat : ducklingMat);
      body.scale.set(0.85, 0.72, 1.35);
      body.position.y = 0.07;
      body.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), isMother ? duckHeadMat : ducklingMat);
      head.position.set(0, 0.22, 0.17);
      const bill = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.11, 6).rotateX(Math.PI / 2), duckBillMat);
      bill.position.set(0, 0.2, 0.27);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.13, 5).rotateX(-Math.PI * 0.42), isMother ? duckBodyMat : ducklingMat);
      tail.position.set(0, 0.12, -0.24);
      d.add(body, head, bill, tail);
      if (!isMother) d.scale.setScalar(0.5);
      this.scene.add(d);
      return d;
    };
    for (let i = 0; i < 4; i++) {
      this.ducks.push({
        g: buildDuck(i === 0),
        phase: 0.4,
        speed: 0.24,
        radiusX: 7.4,
        radiusZ: 4.3,
        cx: -4.2,
        cz: -13.5,
        wakeT: i * 0.25,
        offsetLag: i * 0.34,
      });
    }

    // Living World: Lily-pad hopping frogs
    const frogMat = new THREE.MeshPhysicalMaterial({ color: 0x4ca644, roughness: 0.22, clearcoat: 0.75 });
    for (let i = 0; i < 3; i++) {
      const fg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), frogMat);
      body.scale.set(1.0, 0.75, 1.25);
      body.position.y = 0.04;
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), stdMat(0xfde047, 0.25));
      eyeL.position.set(-0.032, 0.082, 0.04);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.032;
      fg.add(body, eyeL, eyeR);
      const home = new THREE.Vector3((i - 1) * 4.8 + 1.2, 0.03, -4.8 - i * 1.4);
      fg.position.copy(home);
      this.scene.add(fg);
      this.frogs.push({ g: fg, home, hopT: 0, cooldown: 2.5 + i * 2.1, dirX: 0.4, dirZ: -0.3 });
    }

    // Living World: Subtle warm-tinted night moths orbiting pier lantern
    const mothMat = new THREE.MeshStandardMaterial({
      color: 0xc29b68,
      emissive: 0xd99b43,
      emissiveIntensity: 0.16,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const mothGeo = new THREE.PlaneGeometry(0.032, 0.018);
    mothGeo.rotateX(-Math.PI * 0.38);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(mothGeo, mothMat);
      m.visible = false;
      this.scene.add(m);
      this.lampMoths.push({
        m,
        ph: (i / 5) * Math.PI * 2,
        r: 0.24 + (i % 3) * 0.07,
        spd: 3.1 + (i % 2) * 1.0,
        yOff: (i % 3 - 1) * 0.07,
      });
    }

    // Living World: Daytime butterflies fluttering near reeds & pier flowers
    const bfColors = [0xf59e0b, 0x38bdf8, 0xf472b6, 0xfef08a, 0xa78bfa, 0xfb7185];
    for (let i = 0; i < 6; i++) {
      const bg = new THREE.Group();
      const wingMat = stdMat(bfColors[i % bfColors.length], 0.55);
      const lw = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.055), wingMat);
      lw.material.side = THREE.DoubleSide;
      lw.position.x = -0.038;
      const rw = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.055), wingMat);
      rw.position.x = 0.038;
      bg.add(lw, rw);
      const base = new THREE.Vector3(
        i < 2 ? (i === 0 ? -1.05 : 1.05) : (i % 2 ? 9.4 : -9.4),
        1.15 + (i % 3) * 0.35,
        i < 2 ? 4.55 : -1.5 - i * 1.8
      );
      bg.position.copy(base);
      this.scene.add(bg);
      this.butterflies.push({ g: bg, lw, rw, base, ph: i * 1.3 });
    }

    // Drifting glass message-in-a-bottle near the left pier waves
    this.driftBottle = new THREE.Group();
    const bottleMat = new THREE.MeshPhysicalMaterial({
      color: 0x9fe6cf,
      roughness: 0.08,
      transmission: this.isSoftwareGl || this.isMobile ? 0 : 0.85,
      ior: 1.5,
      thickness: 0.12,
      transparent: true,
      opacity: this.isSoftwareGl ? 0.42 : this.isMobile ? 0.5 : 1,
    });
    const bottleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.24, 10).rotateZ(Math.PI / 2), bottleMat);
    const bottleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.09, 8).rotateZ(Math.PI / 2), bottleMat);
    bottleNeck.position.x = 0.15;
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.02, 0.04, 8).rotateZ(Math.PI / 2), stdMat(0xb68a5e, 0.85));
    cork.position.x = 0.19;
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 6).rotateZ(Math.PI / 2), stdMat(0xf5e8c7, 0.8));
    this.driftBottle.add(bottleBody, bottleNeck, cork, scroll);
    this.driftBottle.position.set(-5.8, 0.02, -6.2);
    this.scene.add(this.driftBottle);

    // Dragonflies near lilies
    for (let i = 0; i < 5; i++) {
      const df = new THREE.Group();
      df.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, 0.18, 6).rotateX(Math.PI / 2), stdMat(0x28c8e8, 0.2, 0.7)));
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(
          new THREE.PlaneGeometry(0.16, 0.045).rotateX(-Math.PI / 2),
          new THREE.MeshPhysicalMaterial({ color: 0xdff8ff, transparent: true, opacity: 0.65, roughness: 0.15, side: THREE.DoubleSide })
        );
        w.position.set(s * 0.08, 0.01, 0);
        df.add(w);
      }
      const base = new THREE.Vector3((Math.random() - 0.5) * 18, 0.45, -4 - Math.random() * 10);
      df.position.copy(base);
      this.scene.add(df);
      this.dragonflies.push({ g: df, base, ph: Math.random() * 6.28 });
    }

    // Detailed 3D bird flocks (seagulls & wild ducks with sculpted bodies, heads, beaks, tails & 2-joint wings)
    for (let f = 0; f < 3; f++) {
      const fgr = new THREE.Group();
      const birds: Array<{ rig: FlyingBirdRig; ph: number; baseY: number }> = [];
      const variant = f === 1 ? 'duck' : 'gull';
      for (let bi = 0; bi < 5; bi++) {
        const rig = buildFlyingBirdRig(variant);
        const sc = (variant === 'gull' ? 1.25 : 1.15) + (bi === 2 ? 0.15 : 0);
        rig.group.scale.setScalar(sc);
        const baseY = Math.abs(bi - 2) * 0.35;
        rig.group.position.set(-Math.abs(bi - 2) * 0.95, baseY, (bi - 2) * 1.15);
        fgr.add(rig.group);
        birds.push({ rig, ph: bi * 0.72 + f * 1.1, baseY });
      }
      fgr.position.set(-40 - f * 25, 13.5 + f * 3.8, -22 - f * 12);
      this.scene.add(fgr);
      this.flocks.push({ g: fgr, birds, spd: 4.6 + f * 1.25, glideOffset: f * 2.1 });
    }

    // Pier seagull (3D rigged)
    this.gullRig = buildFlyingBirdRig('gull');
    this.gull = this.gullRig.group;
    this.gull.scale.setScalar(1.05);
    this.gull.rotation.y = Math.PI * 0.45;
    this.gull.position.set(-1.32, 1.54, 1.2);
    this.gull.visible = false;
    dockGroup.add(this.gull);

    // Underwater shore fish (submerged properly at y = -0.18!)
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group();
      const mat = stdMat([0xb8a45c, 0x8faeaa, 0xc58b62][i % 3], 0.3, 0.25);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), mat);
      body.scale.set(1.8, 0.62, 0.5);
      g.add(body);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 4), mat);
      tail.position.x = -0.26;
      tail.rotation.z = Math.PI / 2;
      g.add(tail);
      const baseZ = -2 - Math.random() * 8;
      g.position.set(-8 + Math.random() * 16, -0.18, baseZ);
      this.scene.add(g);
      this.shoreFish.push({ g, phase: Math.random() * 6.28, speed: 0.35 + Math.random() * 0.45, baseZ });
    }

    // Jumping fish (real iridescent fish model)
    this.jumpFish = buildFishMesh(SPECIES[1], 1.2, texSize, maxAniso);
    this.jumpFish.scale.setScalar(0.38);
    this.jumpFish.visible = false;
    this.scene.add(this.jumpFish);

    // Rain / snow particles
    const RN = 1800;
    const rg = new THREE.BufferGeometry();
    this.rainPos = new Float32Array(RN * 3);
    for (let i = 0; i < RN; i++) {
      this.rainPos[i * 3] = (Math.random() - 0.5) * 52;
      this.rainPos[i * 3 + 1] = Math.random() * 30;
      this.rainPos[i * 3 + 2] = -Math.random() * 48;
    }
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainPoints = new THREE.Points(
      rg,
      new THREE.PointsMaterial({
        size: 0.22,
        map: this.particleTex,
        alphaTest: 0.02,
        color: 0xbfd0e0,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      })
    );
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);

    // Pooled splashes
    const spGeo = new THREE.SphereGeometry(0.055, 6, 6);
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(
        spGeo,
        new THREE.MeshBasicMaterial({ color: 0xdff7ff, transparent: true, opacity: 0.85 })
      );
      m.visible = false;
      this.scene.add(m);
      this.splashes.push({ m, v: new THREE.Vector3(), l: 0 });
    }

    // Pooled water rings
    const ripGeo = new THREE.RingGeometry(0.88, 1, 24).rotateX(-Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        ripGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
      );
      m.visible = false;
      m.userData = { l: 0, L: 1, s: 1 };
      this.scene.add(m);
      this.rips.push(m);
    }

    // Underwater diving air bubbles
    const BN = 60;
    const bg = new THREE.BufferGeometry();
    this.bubblePos = new Float32Array(BN * 3);
    for (let i = 0; i < BN; i++) {
      this.bubblePos[i * 3] = (Math.random() - 0.5) * 8;
      this.bubblePos[i * 3 + 1] = -3 + Math.random() * 2.8;
      this.bubblePos[i * 3 + 2] = (Math.random() - 0.5) * 8;
    }
    bg.setAttribute('position', new THREE.BufferAttribute(this.bubblePos, 3));
    this.bubblePoints = new THREE.Points(
      bg,
      new THREE.PointsMaterial({
        size: 0.14,
        map: this.particleTex,
        alphaTest: 0.02,
        color: 0xcff6ff,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    this.bubblePoints.visible = false;
    this.bubblePoints.frustumCulled = false;
    this.scene.add(this.bubblePoints);
  }

  private buildFishingProps() {
    this.bob = new THREE.Group();
    this.bobBodyMat = new THREE.MeshStandardMaterial({
      color: 0xee2222,
      roughness: 0.18,
    });
    const bobBody = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), this.bobBodyMat);
    const bs = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe6aa, emissiveIntensity: 0.28, roughness: 0.25 })
    );
    bs.position.y = 0.25;
    this.bob.add(bobBody, bs);
    this.bob.visible = false;
    this.scene.add(this.bob);

    this.lineGeo = new THREE.BufferGeometry();
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
    this.lineMesh = new THREE.Line(
      this.lineGeo,
      new THREE.LineBasicMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.82 })
    );
    this.lineMesh.frustumCulled = false;
    this.lineMesh.visible = false;
    this.scene.add(this.lineMesh);
  }

  private buildInspectStage() {
    this.inspectGroup = new THREE.Group();
    this.inspectGroup.position.set(this.inspectOriginX, 0, 0);
    this.inspectGroup.visible = false;
    this.scene.add(this.inspectGroup);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.8, 0.2, 36),
      new THREE.MeshPhysicalMaterial({ color: 0x0d2134, roughness: 0.18, metalness: 0.45, clearcoat: 0.8 })
    );
    floor.position.y = 0.1;
    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.035, 10, 48).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x52e0ff, emissive: 0x3ad5ff, emissiveIntensity: 1.5, roughness: 0.2 })
    );
    glowRing.position.y = 0.22;
    this.inspectGroup.add(floor, glowRing);

    const key = new THREE.PointLight(0xfff3d8, 5.5, 16, 1);
    key.position.set(2.2, 3.2, 3.0);
    const rim = new THREE.PointLight(0x4ce0ff, 4.2, 16, 1);
    rim.position.set(-2.5, 2.4, -2.5);
    const bottomCaustic = new THREE.PointLight(0x28c8a8, 2.2, 10, 1);
    bottomCaustic.position.set(0, 0.45, 0.8);
    this.inspectGroup.add(key, rim, bottomCaustic);

    this.inspectTurntable = new THREE.Group();
    this.inspectTurntable.position.set(0, 1.42, 0);
    this.inspectGroup.add(this.inspectTurntable);
  }

  private syncGearVisuals() {
    this.rodRig.rodBlankMat.color.set(
      [0x22262c, 0x276b9a, 0xb77b2e, 0xd7e2e8, 0x70d8ff][this.save.rod] ?? 0xd7e2e8
    );
    this.bobBodyMat.color.set(
      [0xee3333, 0xffcc33, 0x42c8e8, 0xfff4d0][this.save.float] ?? 0xfff4d0
    );
    if (this.shoreBoat?.group) {
      this.shoreBoat.group.scale.setScalar(0.95 + (this.save.boat || 0) * 0.09);
    }
  }

  private applyEnvironment() {
    const s = SEASONS[this.save.season] ?? SEASONS[1];
    const l = LOCATIONS[this.save.loc] ?? LOCATIONS[0];
    const w = this.save.season === 3;

    (this.ringMesh.material as THREE.MeshStandardMaterial).color.setHex(l.sea && !w ? 0xcdb67c : s.land);
    (this.beachMesh.material as THREE.MeshStandardMaterial).color.setHex(
      l.sea ? 0xd6c08a : w ? 0xaebcc7 : 0x6b5a3a
    );

    // Snow: cold grey-blue (#b8cce4), very rough, EON diffuse, never pure white
    if (w) {
      for (const m of [this.ringMat, this.beachMat, this.leftBankMat, this.rightBankMat]) {
        m.color.setHex(0xb8cce4);
        m.roughness = 0.92;
        m.diffuseRoughness = 0.92;
      }
    } else {
      this.leftBankMat.color.setHex(0x475e32);
      this.rightBankMat.color.setHex(0x555437);
      this.leftBankMat.roughness = this.rightBankMat.roughness = 0.92;
      this.leftBankMat.diffuseRoughness = this.rightBankMat.diffuseRoughness = 0.92;
      this.ringMat.roughness = 0.9;
      this.beachMat.roughness = 0.88;
    }
    this._tpWet.forEach((u) => (u.value = w ? 0.45 : 1));

    const treeCol = new THREE.Color(l.sea && !w ? 0x2f7a3a : s.tree);
    for (let i = 0; i < this.treeIM.instanceMatrix.count; i++) {
      this.treeIM.setColorAt(
        i,
        treeCol.clone().offsetHSL((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.05)
      );
    }
    if (this.treeIM.instanceColor) this.treeIM.instanceColor.needsUpdate = true;

    const spruceCol = treeCol.clone().offsetHSL(0.02, 0.02, -0.04);
    for (let i = 0; i < this.spruceIM.instanceMatrix.count; i++) {
      this.spruceIM.setColorAt(
        i,
        spruceCol.clone().offsetHSL((Math.random() - 0.5) * 0.03, 0, (Math.random() - 0.5) * 0.04)
      );
    }
    if (this.spruceIM.instanceColor) this.spruceIM.instanceColor.needsUpdate = true;

    const shoreCol = new THREE.Color(
      this.save.season === 0 ? 0xe89ab8 : this.save.season === 2 ? 0xc46d22 : w ? 0x9db2c0 : s.tree
    );
    for (let i = 0; i < this.shoreTreeIM.instanceMatrix.count; i++) {
      this.shoreTreeIM.setColorAt(i, shoreCol.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.05));
    }
    if (this.shoreTreeIM.instanceColor) this.shoreTreeIM.instanceColor.needsUpdate = true;

    const willowCol = new THREE.Color(
      this.save.season === 0 ? 0xa3c978 : this.save.season === 2 ? 0xd49b38 : w ? 0x93a6b4 : 0x5c8c42
    );
    for (let i = 0; i < this.willowIM.instanceMatrix.count; i++) {
      this.willowIM.setColorAt(i, willowCol.clone().offsetHSL((Math.random() - 0.5) * 0.03, 0, (Math.random() - 0.5) * 0.04));
    }
    if (this.willowIM.instanceColor) this.willowIM.instanceColor.needsUpdate = true;

    this.mountainMat.color.setHex(s.hill).lerp(this._c1.setHex(w ? 0xb8cce4 : 0xffffff), w ? 0.3 : 0.52);
    this.farMountainMat.color.setHex(s.hill).lerp(this._c1.setHex(w ? 0x7f99b0 : 0x88a4bc), 0.42);
    this.reedMat.color.setHex(
      w ? 0xb9a98a : this.save.season === 2 ? 0x9a8a3a : 0x6b7d3a
    );

    this.grassMat.color.setHex(
      [0x7bb04a, 0x5c8c3a, 0x9a8a3a, 0xb8cce4][this.save.season] ?? 0x5c8c3a
    );
    this.lilyMat.color.setHex(s.leaf);
    this.leaves.forEach((lg) => {
      lg.visible = !w;
    });
    this.ducks.forEach((d) => {
      d.g.visible = !w;
    });
    this.frogs.forEach((f) => {
      f.g.visible = !w;
    });
    if (w) {
      this.butterflies.forEach((bf) => {
        bf.g.visible = false;
      });
    }

    this._cWater.setHex(l.wc);
    if (w) this._cWater.lerp(this._c1.setHex(0x9fb8c8), 0.35);
    this._cDeep.copy(this._cWater).multiplyScalar(0.32);

    this.iceMesh.visible = w;
    this.iceHoleGrp.visible = w;
    this.cracksGrp.visible = w;
    this.causticsPlane.visible = false;
    this.farBoat.visible = !w;
    this.xmasGrp.visible = w;
    this.winterDockGrp.visible = w;
    this.winterShoreGrp.visible = w;
    this.springDockGrp.visible = this.save.season === 0;
    this.summerDockGrp.visible = this.save.season === 1;
    this.autumnDockGrp.visible = this.save.season === 2;
    this.xmasLight.intensity = w ? 1.9 : 0;

    this.seasonPetals.visible = this.save.season === 0 || this.save.season === 2;
    (this.seasonPetals.material as THREE.PointsMaterial).color.setHex(
      this.save.season === 0 ? 0xffb7d5 : 0xe87b24
    );

    (this.rainPoints.material as THREE.PointsMaterial).color.setHex(w ? 0xffffff : 0xbfd0e0);
    (this.rainPoints.material as THREE.PointsMaterial).size = w ? 0.28 : 0.2;

    this.locLakeGrp.visible = this.save.loc === 0;
    this.locRiverGrp.visible = this.save.loc === 1;
    this.locDamGrp.visible = this.save.loc === 2;
    this.locBayGrp.visible = this.save.loc === 3;
    this.locFjordGrp.visible = this.save.loc === 4;

    if (this.save.loc === 4) {
      this.mountainMat.color.setHex(0x475566).lerp(this._c1.setHex(w ? 0xb8cce4 : 0xffffff), w ? 0.28 : 0.35);
      this.farMountainMat.color.setHex(0x3a4b5c).lerp(this._c1.setHex(0x9bb2c8), 0.38);
      this.ringMat.color.setHex(w ? 0xb8cce4 : 0x3b4856);
      this.beachMat.color.setHex(w ? 0xb8cce4 : 0x4b5563);
    }

    this.shopEnv.setSeason(this.save.season);
    this.houseEnv?.syncState(this.save.house, this.save.season, this.isPtEnabled());
    this.lastPmremElev = -99;
    this.markShadowsDirty();
    this.refreshPolyHaven();
  }

  /** Triplanar mapping + wet waterline strip + Voronoi underwater caustics + cloud shadows. */
  private setupTerrainShading() {
    // Triplanar projection multiplies texture samples and shader work across large
    // terrain surfaces. Keep the full effect on desktop; mobile uses the existing
    // PBR maps/materials without the expensive overlay shader.
    if (this.isMobile) {
      return;
    }
    const bank = { wetOffset: -0.32, wetBand: 0.95, scale: 0.2 };
    this._tpWet.push(
      applyTriplanarWet(this.leftBankMat, bank),
      applyTriplanarWet(this.rightBankMat, bank),
      applyTriplanarWet(this.beachMat, { wetDir: new THREE.Vector3(0, 0, 1), wetOffset: 7.0, wetBand: 3.2, scale: 0.24 }),
      applyTriplanarWet(this.rockMat, { wetOffset: -0.25, wetBand: 0.8, scale: 0.35 }),
      applyTriplanarWet(this.stoneMat, { wetOffset: -0.25, wetBand: 0.75, scale: 0.3 }),
      applyTriplanarWet(this.ringMat, { wetBand: 0, scale: 0.09, caustics: false })
    );
    applyUnderwaterCaustics(this.seabedMat);
  }

  /** Swap procedural fallbacks for real Poly Haven PBR maps (1K, or 2K on Ultra/Max). Offline → fallback stays. */
  private refreshPolyHaven() {
    if (this.isSoftwareGl) return;
    const q = this.save.gfxQuality ?? 'medium';
    this.collectTextures();
    if (q === 'low') return; // Low keeps the tiny procedural maps for maximum FPS / minimum memory
    void applyPolyHaven(this.scene, {
      anisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      tier: q === 'ultra' || q === 'max' ? '2k' : '1k',
      winter: this.save.season === 3,
    })
      .then(async () => {
        // new normal / roughness maps change the shader variants: compile them in parallel, then trickle the
        // textures to the GPU a couple per frame instead of all at the moment the camera first sees them
        try {
          await this.renderer.compileAsync(this.scene, this.cam);
        } catch {
          // KHR_parallel_shader_compile unavailable
        }
        if (!this.disposed) this.collectTextures();
      })
      .catch(() => {});
  }

  private isRtEnabled(): boolean {
    return this.save.gfxMode !== 'off';
  }

  private isPtEnabled(): boolean {
    return this.save.gfxMode === 'pt';
  }

  private isN8aoActive(): boolean {
    const g = this.save.gfx;
    if (this.isMobile && (this.inShop || this.inHouse)) return false; // rooms are small and lit by their own lights: AO is not worth the cost on phones
    return this.autoDowngradeLevel < 1 && this.isRtEnabled() && g.ao !== 'off' && g.aoIntensity > 0.01;
  }

  private effectiveAaMode(): 'off' | 'fxaa' | 'smaa' {
    const aa = this.save.gfx.aa;
    if (aa === 'smaa' && this.autoDowngradeLevel >= 3) return 'off';
    if (this.isMobile && (this.save.gfxQuality ?? 'medium') === 'ultra' && aa === 'smaa') {
      return 'fxaa';
    }
    return aa;
  }

  private isSharpenWanted(): boolean {
    return this.save.gfx.sharpness > 0.01 && this.autoDowngradeLevel < 3;
  }

  private isComposerActive(): boolean {
    if (this.isSoftwareGl || !this.composer) return false;
    // Fast path: with N8AO and Bloom off (and no AA / grading picked) the scene goes straight to the screen via
    // renderer.render() + AgX tone mapping: no HalfFloat buffers, no multi-pass chain.
    const g = this.save.gfx;
    const rt = this.isRtEnabled();
    return (
      this.isN8aoActive() ||
      (rt && g.bloom > 0.005 && this.save.bloom) ||
      this.effectiveAaMode() !== 'off' ||
      this.isSharpenWanted() ||
      g.grading !== 'natural' ||
      Math.abs(g.saturation - 1) > 0.01 ||
      Boolean(this.inspectFish)
    );
  }

  /**
   * Pixel ratio from Render Scale, capped at 1.2x on every device to avoid oversized fill-rate cost.
   * Preset-specific effects (AO, shadows, reflections and AA) remain independent of this cap.
   */
  private computePixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const dpr = window.devicePixelRatio || 1;
    const scale = this.save.gfx.renderScale / 1.15;
    if (this.isMobile) {
      const q = this.save.gfxQuality ?? 'medium';
      if (q === 'low' || q === 'medium') {
        return Math.min(1.0, Math.max(0.5, Math.min(dpr, 1.0) * scale));
      }
      if (q === 'ultra') {
        return Math.min(1.2, Math.max(1.15, Math.min(dpr, 1.2) * Math.min(1.05, scale)));
      }
      const cap = q === 'high' ? 1.2 : 1.2;
      const baseDpr = Math.min(dpr, 1.2);
      return Math.min(cap, Math.max(0.5, baseDpr * scale));
    }
    return Math.min(1.2, Math.max(0.5, Math.min(dpr, 1.2) * scale));
  }

  private planarReflectionActive(): boolean {
    return (
      !this.inShop &&
      !this.inHouse &&
      !this.inspectFish &&
      this.isRtEnabled() &&
      this.save.season !== 3 &&
      this.save.gfx.waterReflections === 'planar'
    );
  }

  /** Mirror pass for the water. Hides the rod, aim ring, grass, shore rocks and particles while it renders. */
  private renderWaterReflection(force: boolean, deferWhenBusy = false): boolean {
    if (!this.planarReflectionActive()) return false;
    if (!this.reflectionHide) {
      this.reflectionHide = [
        this.rodRig.pivot,
        this.iceMesh,
        this.iceHoleGrp,
        this.aimRing,
        this.grassIM,
        this.smallRockIM,
        this.flies,
        this.dustMotes,
        this.rainPoints,
        this.snowPoints,
        this.seasonPetals,
        this.bubblePoints,
      ].filter(Boolean) as THREE.Object3D[];
    }
    const isCameraRotating =
      !force &&
      (this.camRotatingTimer > 0 ||
        Math.abs(this.targetYaw - this.yaw) > 0.0015 ||
        Math.abs(this.targetPlayerPitch - this.playerPitch) > 0.0015);
    return this.water.updateReflection(
      this.renderer,
      this.scene,
      this.cam,
      this.reflectionHide,
      force,
      isCameraRotating,
      deferWhenBusy
    );
  }

  private syncN8aoSettings(inRoom: boolean) {
    if (!this.n8aoPass) return;
    const g = this.save.gfx;
    const q = this.save.gfxQuality ?? 'medium';
    // DIAGNOSTIC FIX: keep the original post-processing pipeline, but isolate N8AO.
    // The full composer bypass removed all grading/AA/bloom; this preserves those effects.
    const on = true;
    this.n8aoPass.enabled = on;
    if (!on) return;
    const cfg = this.n8aoPass.configuration;
    if (this.isMobile && q === 'ultra') {
      // Mobile Ultra: ultra-lean half-res N8AO (~1–1.5 ms on mobile tile GPUs)
      this.n8aoPass.setQualityMode('Low');
      cfg.halfRes = true;
      cfg.gammaCorrection = false;
      cfg.aoSamples = 6;
      cfg.denoiseSamples = 2;
      cfg.denoiseRadius = 4;
      cfg.denoiseIterations = 1;
    } else {
      // setQualityMode resets samples/denoise, so the explicit values go after it
      this.n8aoPass.setQualityMode(g.ao === 'high' ? 'Medium' : 'Low');
      cfg.halfRes = true; // AO at half resolution (depth-aware upsampling) — big win on mobile GPUs
      cfg.gammaCorrection = false;
      cfg.aoSamples = g.ao === 'high' ? 16 : this.isMobile ? 6 : 8;
      cfg.denoiseSamples = g.ao === 'high' ? 12 : 8;
      cfg.denoiseRadius = 4;
      cfg.denoiseIterations = g.ao === 'high' ? 2 : 1;
    }
    cfg.aoRadius = inRoom ? 0.65 : 0.75;
    cfg.distanceFalloff = 1.0;
    cfg.intensity = g.aoIntensity;
  }

  private applyRtSettings() {
    const rtOn = this.isRtEnabled();
    const ptOn = this.isPtEnabled();
    const q = this.save.gfxQuality ?? 'medium';
    const profile = getQualityProfile(q, ptOn);
    const gfx = this.save.gfx;
    this.save.rt = rtOn;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const composerActive = this.isComposerActive();
    if (!this.isSoftwareGl) {
      this.renderer.setPixelRatio(this.computePixelRatio());
      this.renderer.setSize(w, h, false);
      this.renderer.toneMapping = composerActive ? THREE.NoToneMapping : THREE.AgXToneMapping;
    } else {
      this.renderer.toneMapping = THREE.AgXToneMapping;
    }

    // Vegetation density scales with the graphics preset (InstancedMesh counts)
    const dens = q === 'low' ? 0.35 : q === 'medium' || (q === 'custom' && this.isMobile) ? 0.7 : 1; // trees
    const vegDens = gfx.vegetation; // grass & reeds: player slider 20–100 %
    const setDens = (im: THREE.InstancedMesh | undefined, f: number) => {
      if (im) im.count = Math.max(1, Math.round(im.instanceMatrix.count * f));
    };
    setDens(this.reedIM, vegDens);
    setDens(this.grassIM, vegDens);
    setDens(this.treeIM, dens);
    setDens(this.spruceIM, dens);
    setDens(this.shoreTreeIM, dens);
    setDens(this.willowIM, dens);
    const shadowsOn = !this.isSoftwareGl && rtOn && gfx.shadows !== 'off';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sun.castShadow = shadowsOn && !this.inShop && !this.inHouse;
    this.renderer.toneMappingExposure = (rtOn ? profile.exposure : 0.94) * gfx.exposure;
    this.markShadowsDirty();

    const inRoom = this.inShop || this.inHouse || Boolean(this.inspectFish);

    this.syncN8aoSettings(inRoom);
    // ISOLATION TEST: disable the GodRays post pass while keeping HDR, Bloom, AA and grading active.
    if (this.godRaysPass) this.godRaysPass.enabled = false;
    if (this.bloomEffect) {
      const winterBloom = this.save.season === 3;
      const bloomOn = this.save.bloom && rtOn && gfx.bloom > 0.005;
      // High threshold keeps water/sky/snow from blowing out; the slider only scales the glow strength
      this.bloomEffect.luminanceMaterial.threshold = 1.08;
      this.bloomEffect.luminanceMaterial.smoothing = 0.22;
      this.bloomEffect.intensity = bloomOn ? gfx.bloom * (winterBloom ? 0.75 : 1) : 0;
    }
    if (this.gradeEffect) {
      this.gradeEffect.strengthUniform.value = inRoom ? 0.22 : q === 'max' ? 0.9 : q === 'ultra' ? 0.8 : 0.6;
    }
    if (this.vignetteEffect) {
      this.vignetteEffect.darkness = inRoom ? 0.14 : profile.vignetteOpacity;
    }
    const aaMode = this.effectiveAaMode();
    this.rebuildHdrPassIfNeeded(composerActive && aaMode === 'fxaa');
    if (this.smaaPass) {
      this.smaaPass.enabled = composerActive && aaMode === 'smaa';
    }
    if (this.sharpenPass && this.sharpenEffect) {
      this.sharpenEffect.sharpnessUniform.value = gfx.sharpness;
      this.sharpenPass.enabled = composerActive && this.isSharpenWanted();
    }
    if (this.exposureEffect) {
      this.exposureEffect.exposureUniform.value = gfx.exposure;
    }
    this.gradeEffect?.setLook(gfx.grading, gfx.saturation);
    if (this.dofPass) {
      this.dofPass.enabled = composerActive && Boolean(this.inspectFish);
    }
    this.syncComposerPasses();

    // Cap shadow-map size by what the GPU supports (keep touch devices at <= 2048/4096 to stay at 60 FPS)
    const shadowCap = Math.min(this.renderer.capabilities.maxTextureSize || 4096, this.isMobile ? 2048 : 4096);
    const shadowSize = Math.min(gfx.shadows === 'off' ? this.sun.shadow.mapSize.x : SHADOW_MAP_SIZES[gfx.shadows], shadowCap);
    if (shadowsOn && this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.markShadowsDirty();
    }

    // «Своя» keeps whatever texture size is loaded (moving a slider must not rebuild all textures)
    if (q !== 'custom' && this.loadedTexSize !== profile.textureSize) {
      this.rebuildProceduralTextures(q);
    }

    const godRaysAllowed = this.autoDowngradeLevel < 2;
    this.godRays.visible = this.save.godRays && rtOn && profile.godRaysAllowed && godRaysAllowed && !inRoom;
    this.causticsPlane.visible = false;
    if (!inRoom) {
      this.scene.environment = this.dynamicEnvTex ?? this.roomEnvTex;
      this.giProbe.intensity = rtOn ? (ptOn ? 0.92 : 0.68) : 0.32;
    } else {
      this.giProbe.intensity = 0;
    }
    this.shopEnv?.setPtMode(ptOn);
    this.houseEnv?.syncState(this.save.house, this.save.season, ptOn);
    if (this.water) {
      this.water.setReflectionRes(gfx.reflectionRes);
      const wantPlanar = gfx.waterReflections === 'planar';
      this.water.setReflectionMode(gfx.waterReflections === 'basic' ? 0 : wantPlanar && rtOn ? 2 : 1);
      this.water.resize(w, h, this.isSoftwareGl, q);
    }
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  }

  private rebuildProceduralTextures(quality: GfxQuality) {
    const profile = getQualityProfile(quality, this.isPtEnabled());
    const texSize = profile.textureSize;
    const oldSets = { ...this.worldSets };
    const oldWaterNorm = this.waterNormTex;

    const pierWood = makeWoodTextures('#6d4d32', '#5f4229', '#2b180b', 2, 6, this.maxAniso, texSize);
    const cabinWood = makeWoodTextures('#7c5332', '#6d4729', '#3d2410', 2, 4, this.maxAniso, texSize);
    const stone = makeStoneTextures(this.maxAniso, texSize);
    const metal = makeBrushedMetalTextures('#98a6b3', 2, 2, this.maxAniso, texSize);
    const terrainGrass = makeTerrainTextures('grass', 28, 28, this.maxAniso, texSize);
    const terrainSand = makeTerrainTextures('sand', 12, 6, this.maxAniso, texSize);
    const seabed = makeTerrainTextures('seabed', 14, 6, this.maxAniso, texSize);
    const rock = makeRockTextures(this.maxAniso, texSize);
    const bark = makeBarkTextures(this.maxAniso, texSize);
    const lily = makeLilyPadTextures(this.maxAniso, texSize);
    const tent = makeTentFabricTextures(this.maxAniso, texSize);
    const nextWaterNorm = makeSeamlessWaterNormal(this.maxAniso, texSize);

    const bindSet = (mat: THREE.MeshStandardMaterial, set: PbrTextureSet) => {
      mat.map = set.map;
      mat.bumpMap = set.bumpMap;
      mat.roughnessMap = set.roughnessMap;
      mat.needsUpdate = true;
    };

    bindSet(this.woodMat, pierWood);
    bindSet(this.postMat, pierWood);
    bindSet(this.cabinMat, cabinWood);
    bindSet(this.stoneMat, stone);
    bindSet(this.tentMat, tent);
    bindSet(this.ironMat, metal);
    bindSet(this.brassMat, metal);
    bindSet(this.rodRig.metalTrimMat, metal);
    bindSet(this.ringMat, terrainGrass);
    bindSet(this.leftBankMat, terrainGrass);
    bindSet(this.rightBankMat, terrainGrass);
    bindSet(this.beachMat, terrainSand);
    bindSet(this.seabedMat, seabed);
    bindSet(this.rockMat, rock);
    this.mountainMat.bumpMap = rock.bumpMap;
    this.mountainMat.roughnessMap = rock.roughnessMap;
    this.mountainMat.needsUpdate = true;
    bindSet(this.pineMat, bark);
    bindSet(this.lilyMat, lily);

    this.waterNormTex = nextWaterNorm;
    this.water.material.uniforms.uNormalMap.value = nextWaterNorm;

    this.worldSets = {
      pierWood,
      cabinWood,
      stone,
      metal,
      terrainGrass,
      terrainSand,
      seabed,
      rock,
      bark,
      lily,
      tent,
    };

    Object.values(oldSets).forEach((s) => disposePbrSet(s));
    oldWaterNorm.dispose();
    this.loadedTexSize = texSize;
    this.shopEnv?.setTextureQuality(texSize);
    this.houseEnv?.setTextureQuality(texSize);
    upgradeBumpToNormalMaps(this.scene);
    this.refreshPolyHaven();
  }

  /** Sun shadow frustum (±22 m) tracks the player/boat; snapped to the shadow texel grid so edges don't shimmer. */
  private updateSunShadowFollow() {
    const dir = this._sunDir;
    if (dir.y < 0.02) return; // sun below horizon: moon/ambient only, nothing to cast
    const sh = this.sun.shadow;
    const texel = (sh.camera.right - sh.camera.left) / Math.max(1, sh.mapSize.x);
    this._shRight.set(0, 1, 0).cross(dir);
    if (this._shRight.lengthSq() < 1e-6) this._shRight.set(1, 0, 0);
    this._shRight.normalize();
    this._shUp.crossVectors(dir, this._shRight).normalize();
    const c = this._shCenter.copy(this.playerPos);
    const a = c.dot(this._shRight);
    const b = c.dot(this._shUp);
    c.addScaledVector(this._shRight, Math.round(a / texel) * texel - a);
    c.addScaledVector(this._shUp, Math.round(b / texel) * texel - b);
    const nextSunPos = this._shSunPos.copy(c).addScaledVector(dir, 60);
    const targetChanged = this.sun.target.position.distanceToSquared(c) > 1e-8;
    const lightChanged = this.sun.position.distanceToSquared(nextSunPos) > 1e-5;
    if (targetChanged) {
      this.sun.target.position.copy(c);
      this.sun.target.updateMatrixWorld();
    }
    if (lightChanged) {
      this.sun.position.copy(nextSunPos);
    }
  }

  /** Every opaque PBR mesh casts and receives shadows (outer room BackSide shells receive only). */
  private enableShadowsEverywhere() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const sm = m.material as THREE.MeshStandardMaterial;
      if (!sm.isMeshStandardMaterial || sm.transparent) return;
      // Preserve explicit opt-outs (grass/reeds) when scenes are re-enabled.
      m.castShadow = !m.userData.disableShadowCasting && sm.side !== THREE.BackSide;
      m.receiveShadow = true;
    });
    this.markShadowsDirty();
  }

  private tipPos(out: THREE.Vector3): THREE.Vector3 {
    this.cam.updateMatrixWorld(true);
    this.rodRig.pivot.updateMatrixWorld(true);
    this.playerRig.group.updateMatrixWorld(true);
    out.set(0, 0, 0);
    if (this.save.cameraView === 'third' && !this.inHouse && !this.inShop && !this.inspectFish) {
      return this.playerRig.handRodTip.localToWorld(out);
    }
    return this.rodRig.rodTipObj.localToWorld(out);
  }

  private drawLine(a: THREE.Vector3, b: THREE.Vector3, sag: number, vibration = 0, lateralBow = 0) {
    // Bezier/catenary sag + taut string vibration + moored-boat collision lift (zero per-frame allocations)
    const span = a.distanceTo(b);
    const effSag = Math.min(Math.max(0.01, sag), span * 0.24);

    // Moored rowboat bounds: shoreBoat at (4.5, y, -2.8)
    const bx = this._boatPos2D.x;
    const bz = this._boatPos2D.y;
    const boatTopY = this.shoreBoat.group.position.y + 0.86;

    this._vLineA.copy(a);
    this._vLineD.copy(b);
    this._vLineB.lerpVectors(a, b, 0.32);
    this._vLineB.y -= effSag * 0.88;
    this._vLineB.x += lateralBow * 0.35;
    this._vLineC.lerpVectors(a, b, 0.68);
    this._vLineC.y -= effSag * 0.96;
    this._vLineC.x += lateralBow * 0.45;

    // Keep intermediate curve points above water and clear of the moored boat hull
    const waterFloor = this.save.season === 3 ? 0.1 : 0.03;
    for (const pt of [this._vLineB, this._vLineC]) {
      if (pt.y < waterFloor && b.y >= waterFloor - 0.05) {
        pt.y = waterFloor;
      }
      if (Math.abs(pt.x - bx) < 1.35 && Math.abs(pt.z - bz) < 2.05 && pt.y < boatTopY) {
        pt.y = boatTopY;
      }
    }

    const pts = this._lineCurve.points;
    pts[0].copy(this._vLineA);
    pts[1].copy(this._vLineB);
    pts[2].copy(this._vLineC);
    pts[3].copy(this._vLineD);

    const pos = this.lineGeo.attributes.position as THREE.BufferAttribute;
    const segs = 32;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      this._lineCurve.getPoint(u, this._vTmp);
      if (i > 0 && i < segs) {
        if (
          Math.abs(this._vTmp.x - bx) < 1.28 &&
          Math.abs(this._vTmp.z - bz) < 1.95 &&
          this._vTmp.y < boatTopY
        ) {
          this._vTmp.y = boatTopY;
        }
        if (vibration > 0.001) {
          const env = Math.sin(u * Math.PI);
          const wave = Math.sin(this.t * 58 + u * 16) * vibration * env;
          this._vTmp.x += wave;
          this._vTmp.y += Math.cos(this.t * 46 + u * 12) * vibration * 0.55 * env;
        }
      }
      pos.setXYZ(i, this._vTmp.x, this._vTmp.y, this._vTmp.z);
    }
    pos.needsUpdate = true;
  }

  private clampTargetClearOfBoat(v: THREE.Vector3) {
    if (this.save.season === 3) {
      // Winter fishing: cast cleanly into the open ice hole (прорубь) centered at (0, -7.5)
      const dx = v.x;
      const dz = v.z + 7.5;
      const r = Math.hypot(dx, dz);
      const maxR = 2.05;
      if (r > maxR) {
        const s = maxR / r;
        v.x = dx * s;
        v.z = -7.5 + dz * s;
      }
      return;
    }
    const bx = this._boatPos2D.x;
    const bz = this._boatPos2D.y;
    const dx = v.x - bx;
    const dz = v.z - bz;
    if (Math.abs(dx) < 1.45 && Math.abs(dz) < 2.2) {
      if (Math.abs(dx) / 1.45 > Math.abs(dz) / 2.2) {
        v.x = bx + (dx >= 0 ? 1.5 : -1.5);
      } else {
        v.z = bz + (dz >= 0 ? 2.25 : -2.25);
      }
    }
  }

  private ripple(x: number, z: number, scale: number, life: number) {
    const m = this.rips[this.ripIdx++ % this.rips.length];
    m.position.set(x, 0.035, z);
    m.userData.l = life;
    m.userData.L = life;
    m.userData.s = scale;
    m.visible = true;
    this.water.triggerRipple(x, z, Math.min(2.0, scale * 0.85));
  }

  private spawnSplash(x: number, z: number, count = 10, power = 1) {
    for (let i = 0; i < count; i++) {
      const sp = this.splashes[this.spIdx++ % this.splashes.length];
      sp.m.position.set(x + (Math.random() - 0.5) * 0.25, 0.1, z + (Math.random() - 0.5) * 0.25);
      sp.v.set(
        (Math.random() - 0.5) * 2.6 * power,
        (2.2 + Math.random() * 2.8) * power,
        (Math.random() - 0.5) * 2.6 * power
      );
      sp.l = 0.45 + Math.random() * 0.35;
      (sp.m.material as THREE.MeshBasicMaterial).opacity = 0.9;
      sp.m.visible = true;
    }
  }

  private moveHotspot() {
    this.hotspot.position.set((Math.random() - 0.5) * 22, 0.06, -9 - Math.random() * 18);
    this.hotspotTimer = 26 + Math.random() * 18;
  }

  private resetCast() {
    this.bob.visible = false;
    this.lineMesh.visible = false;
    this.aimRing.visible = false;
    this.radarText = null;
    if (this.fightFishMesh) {
      this.scene.remove(this.fightFishMesh);
      this.fightFishMesh = null;
    }
    if (this.landedFishMesh) {
      this.scene.remove(this.landedFishMesh);
      this.landedFishMesh = null;
    }
    this.reeling = false;
    this.phase = this.inShop ? 'shop' : this.inHouse ? 'house' : 'idle';
    this.emitHud();
  }

  private raiseNoise(spike: number, reason: string) {
    this.noiseLevel = addShoreNoise(this.noiseLevel, spike);
    if (
      !this.inShop &&
      !this.inHouse &&
      (this.phase === 'wait' || this.phase === 'nibble' || this.phase === 'bite') &&
      shouldSpookFish(this.noiseLevel, this.biteT)
    ) {
      // Spook nearby fish!
      this.shoreFleeBoost = 2.6;
      const fleeX = this.bob.visible ? this.bob.position.x : 0;
      const fleeZ = this.bob.visible ? this.bob.position.z : -8;
      this.ripple(fleeX, fleeZ, 2.2, 1.3);
      this.spawnSplash(fleeX, fleeZ, 9, 0.95);
      this.phase = 'wait';
      this.nibbleT = 0;
      this.biteWin = 0;
      this.biteT = 5.5 + Math.random() * 5.0;
      this.toast(`💨 Рыба испугалась (${reason}) и ушла! Старайся не шуметь`, 2600);
    } else if (this.noiseLevel >= 0.45 && spike >= 0.25 && !this.inHouse && !this.inShop) {
      this.toast(`🤫 Осторожно! Шум на берегу: ${Math.round(this.noiseLevel * 100)}%`, 1700);
    }
    this.emitHud();
  }

  private triggerSneeze() {
    this.sneezeTimer = 0;
    this.sneezeDelay = 32 + Math.random() * 26;
    if (!this.save.silentMode || this.save.sound) {
      soundEngine.sneeze();
    }
    this.raiseNoise(0.56, 'громкий чих 🤧');
    if (this.phase !== 'wait' && this.phase !== 'nibble' && this.phase !== 'bite') {
      this.toast('🤧 АПЧХИ! Хорошо, что поплавок не в воде', 1800);
    }
    this.emitHud();
  }

  private lost(msg: string) {
    this.save.streak = 0;
    persistSaveState(this.save);
    this.toast(msg, 2200);
    soundEngine.noise(0.3, 500, 0.18);
    this.resetCast();
  }

  private toast(msg: string, ms = 2000) {
    this.toastMsg = msg;
    this.toastTimer = ms / 1000;
    this.emitHud();
  }

  private pushNotification() {
    const n = NOTIFICATIONS[Math.floor(Math.random() * NOTIFICATIONS.length)];
    this.notifications = [
      ...this.notifications.slice(-1),
      { id: this.notifSeq++, icon: n[0], title: n[1], body: n[2] },
    ];
    if (!this.save.silentMode) {
      soundEngine.ping();
      this.raiseNoise(0.46, 'громкий звук сообщения 📱');
    } else {
      this.emitHud();
    }
  }

  private triggerCall() {
    const pick = CALLER_SCRIPTS[Math.floor(Math.random() * CALLER_SCRIPTS.length)];
    this.incomingCall = { caller: pick[0], line: pick[1] };
    if (!this.save.silentMode) {
      soundEngine.ping();
      this.raiseNoise(0.5, 'звонок телефона 📞');
    } else {
      this.emitHud();
    }
  }

  private spawnMosquito() {
    this.mosqPos = {
      left: 18 + Math.random() * 58,
      top: 24 + Math.random() * 44,
    };
    this.mosqTimer = 6.5;
    soundEngine.mosquitoBuzz();
    this.emitHud();
  }

  private updateRadar() {
    const loc = LOCATIONS[this.save.loc] ?? LOCATIONS[0];
    this.depthMeters = Number((1.4 + this.castDist * 0.17 + loc.p * 0.85).toFixed(1));
    if (this.isLoot) {
      this.bigFishChance = 0;
      this.radarText =
        this.save.sonar >= 1
          ? `🧰 Эхолот (${this.depthMeters} м): Странный предмет на дне!`
          : '🧰 Эхолот: Странный предмет на дне!';
      this.radarColor = '#ffd84d';
      return;
    }
    const sp = SPECIES[this.fishIdx];
    const ratio = (this.fishWeight - sp.w[0]) / Math.max(0.01, sp.w[1] - sp.w[0]);
    this.bigFishChance = Math.min(
      92,
      Math.round(
        10 +
          this.save.bait * 8 +
          (this.chumBoost > 0 ? 18 : 0) +
          (this.inHotspot ? 24 : 0) +
          (BOAT_BONUS[this.save.boat] ?? 0) * 60 +
          sp.rar * 6
      )
    );
    let quality = 'Мелочь';
    let col = '#9aa8b8';
    if (sp.rar >= 4 || ratio > 0.78) {
      quality = 'ТРОФЕЙ / ТОП!';
      col = '#ffd84d';
    } else if (sp.rar >= 3 || ratio > 0.52) {
      quality = 'Крупная рыба';
      col = '#69ffa0';
    } else if (ratio > 0.25) {
      quality = 'Средний улов';
      col = '#6fe3ff';
    }
    const spotBadge = this.inHotspot ? ' · 🫧 Косяк!' : '';
    if (this.save.sonar === 0) {
      this.radarText = `🌊 Силуэт: ${quality}${spotBadge}`;
    } else if (this.save.sonar === 1) {
      this.radarText = `📡 Эхолот: ${this.depthMeters} м · ${quality} (~${this.fishWeight.toFixed(1)} кг)${spotBadge}`;
    } else {
      this.radarText = `📡 PRO-Сонар: ${this.depthMeters} м · ${sp.n} (${this.fishWeight.toFixed(1)} кг) · Трофей ${this.bigFishChance}%`;
    }
    this.radarColor = col;
  }

  private launchCast() {
    const loc = LOCATIONS[this.save.loc] ?? LOCATIONS[0];
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rgX = Math.cos(this.yaw);
    const rgZ = -Math.sin(this.yaw);

    this.castDist = computeCastDistance(this.castPower, this.save.rod);
    const drift = computeWindDrift(this.castDist, this.windDir, this.wind + loc.wb);
    if (this.save.season === 3) {
      // Winter ice fishing: cast directly into the open прорубь at (0, -7.5)
      const angleOffset = Math.sin(this.yaw) * 0.6;
      const holeRad = 0.25 + this.castPower * 1.65;
      this._vTarget.set(
        -Math.sin(angleOffset) * holeRad,
        0,
        -7.5 - Math.cos(angleOffset) * holeRad * 0.75
      );
      this.castDist = Math.hypot(this._vTarget.x - this.playerPos.x, this._vTarget.z - this.playerPos.z);
    } else {
      this._vTarget.set(
        this.playerPos.x + fwdX * this.castDist + rgX * drift,
        0,
        this.playerPos.z + fwdZ * this.castDist + rgZ * drift
      );
      this.clampTargetClearOfBoat(this._vTarget);
    }

    this.tipPos(this._vStart);
    this.castT = 0;
    this.bobY = 0;
    this.bobVelY = 0;
    this.aimRing.visible = false;
    this.bob.visible = true;
    this.lineMesh.visible = true;

    this.save.energy = Math.max(0, this.save.energy - 2.4);
    this.save.thirst = Math.max(0, this.save.thirst - 1.0);
    persistSaveState(this.save);

    this.phase = 'fly';
    soundEngine.castWhoosh();
    this.emitHud();
  }

  private hookFish() {
    this.fightStage = 'reel';
    this.fishStamina = 1;
    this.rodLean = 0;
    this.fishSweepX = 0;
    this.fishSweepVel = 0;
    this.fightJumpT = 0;
    this.nextJumpCooldown = 3.2 + Math.random() * 2.5;
    this.fishPullDir = Math.random() < 0.5 ? -1 : 1;
    this.lineDist = Math.hypot(
      this._vTarget.x - this.playerPos.x,
      this._vTarget.z - this.playerPos.z
    );
    this.tension = 0.38;
    this.breakT = 0;
    this.slackT = 0;
    this.pull = true;
    this.pullT = 0.9 + Math.random() * 1.1;
    this.camShake = Math.max(this.camShake, 0.38);
    this.prevTension = 0.38;
    this.sprayBurstCooldown = 0;
    this.radarText = null;
    this.spawnSplash(this.bob.position.x, this.bob.position.z, 16, 1.25);
    soundEngine.splash(1.15);
    this.phase = 'fight';
    this.emitHud();
  }

  private landCatch() {
    if (this.isLoot) {
      const loots: LootDef[] = [
        { n: '🧰 Затонувший ящик', d: 'Внутри нашлись сухие снасти и заначка!', m: 120 + Math.floor(Math.random() * 180), item: 'chum' },
        { n: '🍾 Бутылка с картой', d: 'Найдена старая карта клёвых мест!', m: 90 + Math.floor(Math.random() * 110), item: 'coffee' },
        { n: '🪙 Старинная монета', d: 'Коллекционер заплатит за неё немало!', m: 220 + Math.floor(Math.random() * 180), item: null },
      ];
      const loot = loots[Math.floor(Math.random() * loots.length)];
      this.lineMesh.visible = false;
      this.bob.visible = false;
      this.spawnSplash(this.bob.position.x, this.bob.position.z, 14, 1.2);
      soundEngine.cashChime();
      this.pendingCatch = { kind: 'loot', loot };
      this.phase = 'land';
      this.emitHud();
      return;
    }

    const sp = SPECIES[this.fishIdx];
    const prevRec = this.save.caught[sp.n];
    this.newRec = !prevRec || this.fishWeight > prevRec.rec;
    this.save.caught[sp.n] = {
      n: (prevRec ? prevRec.n : 0) + 1,
      rec: Math.max(this.fishWeight, prevRec ? prevRec.rec : 0),
    };
    this.save.streak = (this.save.streak || 0) + 1;

    const qRes = applyCatchToQuest(this.save, this.fishIdx, this.fishWeight);
    this.save.questIdx = qRes.questIdx;
    this.save.questProg = qRes.questProg;
    this.save.money = qRes.money;
    this.save.xp = qRes.xp;
    if (qRes.completedReward) {
      this.toast(`🎉 Задание выполнено! +${qRes.completedReward} ₽`, 2800);
    }
    persistSaveState(this.save);

    if (this.fightFishMesh) {
      this.scene.remove(this.fightFishMesh);
      this.fightFishMesh = null;
    }
    this.landedFishMesh = buildFishMesh(sp, this.fishWeight, this.loadedTexSize, this.maxAniso);
    this.scene.add(this.landedFishMesh);
    this._vLand0.copy(this.bob.position);
    this.landT = 0;
    this.lineMesh.visible = false;
    this.bob.visible = false;
    this.spawnSplash(this._vLand0.x, this._vLand0.z, 16, 1.3);
    soundEngine.splash(1.3);
    this.phase = 'land';
    this.emitHud();
  }

  private showFishCard() {
    const sp = SPECIES[this.fishIdx];
    const comboMul = 1 + Math.min(this.save.streak, 8) * 0.1;
    const sellPrice = computeSellPrice({
      speciesIdx: this.fishIdx,
      weight: this.fishWeight,
      locIdx: this.save.loc,
      level: getLevel(this.save.xp),
      streak: this.save.streak,
    });
    const releaseXp = computeReleaseXp(this.fishWeight, this.save.streak);
    this.pendingCatch = {
      kind: 'fish',
      speciesIdx: this.fishIdx,
      weight: this.fishWeight,
      newRecord: this.newRec,
      sellPrice,
      releaseXp,
      comboMul,
    };
    this.emitHud();
  }

  // =========================================================================
  // Public Imperative API for React UI
  // =========================================================================

  public startGame() {
    soundEngine.unlock();
    this.screen = 'playing';
    document.body.dataset.state = 'playing';
    this.playerPos.set(0, 0.82, 3.2);
    this.yaw = 0;
    this.targetYaw = 0;
    this.playerPitch = -0.12;
    this.targetPlayerPitch = -0.12;
    this.camRotatingTimer = 0;
    this.isOnPier = true;
    this.cam3rdSmooth.set(0, 2.85, 6.35);
    this.cam.position.set(0, 2.34, 3.2);
    this.renderDirty();
    this.emitHud();
  }

  public aimDelta(deltaX: number) {
    this.lookDelta(deltaX, 0);
  }

  public lookDelta(deltaX: number, deltaY: number) {
    if (this.inspectFish) {
      this.rotateInspect(deltaX, deltaY);
      return;
    }
    if (this.inShop) {
      this.targetShopYaw -= deltaX * 0.0042;
      this.targetShopPitch = Math.max(-0.55, Math.min(0.45, this.targetShopPitch - deltaY * 0.0032));
      return;
    }
    if (this.inHouse) {
      this.targetHouseYaw -= deltaX * 0.0042;
      this.targetHousePitch = Math.max(-0.55, Math.min(0.45, this.targetHousePitch - deltaY * 0.0032));
      return;
    }
    if (this.screen === 'playing' && this.phase === 'fight') {
      this.rodLean = Math.max(-1, Math.min(1, this.rodLean + deltaX * 0.012));
    } else if (this.screen === 'playing') {
      this.targetYaw -= deltaX * 0.0042;
      this.targetPlayerPitch = Math.max(-0.62, Math.min(0.48, this.targetPlayerPitch - deltaY * 0.0032));
      if (Math.abs(deltaX) > 0.1 || Math.abs(deltaY) > 0.1) {
        this.camRotatingTimer = 0.18;
      }
    }
  }

  public setMoveInput(x: number, y: number, sprint = false) {
    this.moveX = Math.max(-1, Math.min(1, x));
    this.moveY = Math.max(-1, Math.min(1, y));
    this.moveSprint = sprint;
  }

  public setDiveInput(active: boolean) {
    this.diveInput = active;
  }

  public toggleSwimEntry() {
    soundEngine.unlock();
    if (this.screen !== 'playing' || this.inShop || this.inHouse || this.phase !== 'idle') return;
    if (this.save.season === 3) {
      this.toast('❄️ Зимой озеро сковано льдом — купаться нельзя!', 1800);
      return;
    }
    if (this.isSwimming) {
      this.isSwimming = false;
      this.isDiving = false;
      this.diveInput = false;
      this.diveDepth = 0;
      const sx = Math.abs(this.playerPos.x) < 1.85 ? (this.playerPos.x < 0 ? -2.3 : 2.3) : this.playerPos.x;
      const clamped = clampOutdoorPosition(sx, 8.2);
      this.playerPos.set(clamped.x, outdoorGroundHeight(clamped.x, clamped.z), clamped.z);
      this.isOnPier = false;
      soundEngine.splash(0.6);
      this.toast('🏖️ Вы вышли на берег', 1400);
      this.emitHud();
      return;
    }
    if (canEnterWaterFromShore(this.playerPos.x, this.playerPos.z, this.save.season)) {
      this.isSwimming = true;
      this.isOnPier = false;
      this.oxygen = 100;
      this.playerPos.z = Math.min(this.playerPos.z, 7.2);
      this.spawnSplash(this.playerPos.x, this.playerPos.z, 10, 0.8);
      this.ripple(this.playerPos.x, this.playerPos.z, 1.5, 1.1);
      soundEngine.splash(0.85);
      this.toast('🏊 Заплыв у берега! [Space / C] — нырять', 2000);
      this.emitHud();
    } else {
      this.toast('Подойди к песчаной кромке берега сбоку от пирса, чтобы войти в воду!', 1900);
    }
  }

  public toggleCameraView() {
    soundEngine.unlock();
    this.save.cameraView = this.save.cameraView === 'first' ? 'third' : 'first';
    persistSaveState(this.save);
    this.toast(this.save.cameraView === 'third' ? '👤 Камера: 3-е лицо' : '👁️ Камера: 1-е лицо', 1400);
    this.renderDirty();
    this.emitHud();
  }

  public setControlMode(mode: ControlMode) {
    soundEngine.unlock();
    this.save.controlMode = mode;
    persistSaveState(this.save);
    this.toast(
      mode === 'mobile'
        ? '📱 Управление: Телефон (стик + кнопки)'
        : mode === 'pc'
        ? '🖥️ Управление: ПК (клавиатура + мышь)'
        : '⚙️ Управление: Автоопределение',
      1600
    );
    this.emitHud();
  }

  public interact(): InteractablePrompt['id'] | null {
    soundEngine.unlock();
    const prompt = this.nearInteractable;
    if (!prompt) return null;
    if (prompt.id === 'shop') {
      this.enterShop();
      return 'shop';
    }
    if (prompt.id === 'house') {
      this.enterHouse();
      return 'house';
    }
    if (prompt.id === 'tent') {
      return 'tent';
    }
    if (prompt.id === 'shop_exit') {
      this.exitShop();
      return 'shop_exit';
    }
    if (prompt.id === 'shop_rods') {
      this.setShopTab('rod');
      this.shopEnv.triggerNod(0.7);
      return 'shop_rods';
    }
    if (prompt.id === 'shop_reels') {
      this.setShopTab('reel');
      this.shopEnv.triggerNod(0.7);
      return 'shop_reels';
    }
    if (prompt.id === 'shop_food') {
      this.setShopTab('food');
      this.shopEnv.triggerNod(0.7);
      return 'shop_food';
    }
    if (prompt.id === 'shop_gear') {
      this.setShopTab('boat');
      this.shopEnv.triggerNod(0.7);
      return 'shop_gear';
    }
    if (prompt.id === 'shop_counter') {
      this.shopEnv.triggerNod(1.0);
      return 'shop_counter';
    }
    if (prompt.id === 'house_exit') {
      this.exitHouse();
      return 'house_exit';
    }
    if (prompt.id === 'house_pc') {
      this.useHousePc();
      return 'house_pc';
    }
    if (prompt.id === 'house_bed') {
      this.sleepAtHouse();
      return 'house_bed';
    }
    if (prompt.id === 'house_kitchen') {
      this.cookAtHouse();
      return 'house_kitchen';
    }
    if (prompt.id === 'house_tv') {
      return 'house_tv';
    }
    return null;
  }

  public openFishInspect(speciesIdx: number, weight: number, fromCatch = false) {
    soundEngine.unlock();
    const sp = SPECIES[speciesIdx] ?? SPECIES[0];
    if (this.inspectMesh) {
      this.inspectTurntable.remove(this.inspectMesh);
      this.inspectMesh = null;
    }
    const mesh = buildFishMesh(sp, weight, this.loadedTexSize, this.maxAniso);
    const box = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxSpan = Math.max(0.4, size.x, size.y, size.z);
    mesh.scale.multiplyScalar(2.05 / maxSpan);
    mesh.position.set(0, 0, 0);
    this.inspectMesh = mesh;
    this.inspectTurntable.add(mesh);

    const prevRec = this.save.caught[sp.n];
    this.inspectFish = {
      speciesIdx,
      weight,
      isRecord: fromCatch ? this.newRec : Boolean(prevRec && weight >= prevRec.rec),
      fromCatch,
    };
    this.inspectYaw = 0.55;
    this.inspectPitch = 0.14;
    this.inspectDist = 2.65;

    this.inspectGroup.visible = true;
    this.skyObj.visible = false;
    this.skyDome.visible = false;
    this.rainbowArc.visible = false;
    this.godRays.visible = false;
    this.godRaySunMesh.visible = false;
    if (this.godRaysPass) this.godRaysPass.enabled = false;
    this.lampRayCone.visible = false;
    this.rodRig.pivot.visible = false;
    this.playerRig.group.visible = false;
    this.ptBounceFill.intensity = 0;
    this.ptWarmRim.intensity = 0;
    this.rimLight.intensity = 0;
    this.sun.intensity = 0;
    this.moon.intensity = 0;
    this.lamp.intensity = 0;
    this.hemi.color.setHex(0xcfe8ff);
    this.hemi.intensity = 1.05;
    this.giProbe.intensity = 0;
    this.scene.background = this._cInspectBg;
    this.scene.fog = null;
    this.scene.environment = this.roomEnvTex;
    this.camFov = 58;
    this.cam.fov = 58;
    this.cam.updateProjectionMatrix();
    this.syncN8aoSettings(true);
    if (this.dofPass && this.dofEffect) {
      this.dofFocusTarget.set(this.inspectOriginX, 1.42, 0);
      this.dofEffect.target = this.dofFocusTarget;
      this.dofPass.enabled = this.isComposerActive();
    }
    this.syncComposerPasses();
    this.markShadowsDirty();

    this.renderDirty();
    this.emitHud();
  }

  public rotateInspect(dx: number, dy: number) {
    if (!this.inspectFish) return;
    this.inspectYaw -= dx * 0.011;
    this.inspectPitch = Math.max(-0.55, Math.min(0.68, this.inspectPitch + dy * 0.008));
  }

  public zoomInspect(delta: number) {
    if (!this.inspectFish) return;
    this.inspectDist = Math.max(1.35, Math.min(4.2, this.inspectDist + delta));
  }

  public closeFishInspect() {
    if (!this.inspectFish) return;
    this.inspectFish = null;
    this.inspectGroup.visible = false;
    if (this.inShop) {
      this.scene.background = this._cShopBg;
      this.scene.fog = null;
      this.scene.environment = this.roomEnvTex;
      this.shopEnv.setActive(true);
      this.enableShadowsEverywhere();
      this.syncN8aoSettings(true);
      if (this.dofPass) this.dofPass.enabled = false;
      this.syncComposerPasses();
      this.markShadowsDirty();
    } else if (this.inHouse) {
      this.scene.background = this._cShopBg;
      this.scene.fog = null;
      this.scene.environment = this.roomEnvTex;
      this.houseEnv.setActive(true);
      this.enableShadowsEverywhere();
      this.syncN8aoSettings(true);
      if (this.dofPass) this.dofPass.enabled = false;
      this.syncComposerPasses();
      this.markShadowsDirty();
    } else {
      this.skyObj.visible = false;
      this.skyDome.visible = true;
      this.scene.background = this._cSky;
      this.scene.fog = new THREE.FogExp2(this._cSky.getHex(), 0.005);
      this.applyRtSettings();
    }
    this.renderDirty();
    this.emitHud();
  }

  public suppressSneeze() {
    soundEngine.unlock();
    if (this.sneezeTimer <= 0) return;
    this.sneezeTimer = 0;
    this.sneezeDelay = 30 + Math.random() * 24;
    this.toast('🤫 Фух! Сдержал чих — рыба осталась у прикормки!', 1800);
    this.emitHud();
  }

  public leanRod(dir: -1 | 0 | 1) {
    if (this.screen !== 'playing' || this.phase !== 'fight') return;
    if (dir === 0) {
      this.rodLean = 0;
    } else {
      this.rodLean = Math.max(-1, Math.min(1, this.rodLean + dir * 0.38));
    }
  }

  public twitchLure() {
    soundEngine.unlock();
    if (this.screen !== 'playing' || this.inShop || this.inHouse || this.inspectFish) return;
    if (this.phase !== 'wait' || this.twitchCooldown > 0) return;

    this.twitchCooldown = 1.4;
    this.twitchAnimT = 0.36;
    this.bobVelY -= 2.4;
    this.ripple(this._vTarget.x, this._vTarget.z, 1.1, 0.9);
    soundEngine.nibbleTap();
    this.biteT = Math.max(0.25, this.biteT - 0.85);
    this.emitHud();
  }

  public castPress() {
    soundEngine.unlock();
    if (this.screen !== 'playing' || this.inShop || this.inHouse || this.inspectFish) return;
    if (this.isSwimming) {
      this.setDiveInput(true);
      return;
    }
    if (this.phase === 'idle') {
      if (!this.isOnPier) {
        this.toast('🚶 Подойди на деревянный пирс к воде для заброса!');
        return;
      }
      if (this.save.energy < 5) {
        this.toast('😴 Слишком устал! Отдохни в палатке ⛺ или дома 🏠');
        return;
      }
      this.castPower = 0;
      this.castDir = 1;
      this.phase = 'charge';
      this.emitHud();
    } else if (this.phase === 'wait') {
      this.resetCast();
    } else if (this.phase === 'nibble') {
      this.lost('Поспешил с подсечкой! Жди уверенной поклёвки');
    } else if (this.phase === 'bite') {
      this.hookFish();
    } else if (this.phase === 'fight') {
      this.reeling = true;
    }
  }

  public castRelease() {
    if (this.isSwimming) {
      this.setDiveInput(false);
      return;
    }
    if (this.phase === 'charge') {
      this.launchCast();
    }
    this.reeling = false;
  }

  public selectChum(id: FoodId) {
    if (!FOODS[id]?.isChum) return;
    this.save.activeChum = id;
    persistSaveState(this.save);
    this.toast(`Выбрана прикормка: ${FOODS[id].n}`, 1500);
    this.emitHud();
  }

  public useChum(chumId?: FoodId) {
    soundEngine.unlock();
    const id = chumId && FOODS[chumId]?.isChum ? chumId : this.save.activeChum || 'chum';
    if ((this.save.inv[id] || 0) <= 0) {
      this.toast(`Закончилась прикормка (${FOODS[id]?.n ?? 'Прикормка'})! Купи в лавке Артура`);
      return;
    }
    this.save.activeChum = id;
    this.save.inv[id]--;
    this.chumBoost = 90;
    persistSaveState(this.save);
    const cx = this.playerPos.x - Math.sin(this.yaw) * 10;
    const cz = this.playerPos.z - Math.cos(this.yaw) * 10;
    this.ripple(cx, cz, 2.5, 1.6);
    this.spawnSplash(cx, cz, 12, 0.85);
    soundEngine.splash(0.8);
    this.toast(`${FOODS[id].n} в воде! Эффект на 90 сек`, 2200);
    this.emitHud();
  }

  public enterShop() {
    soundEngine.unlock();
    if (this.inspectFish) this.closeFishInspect();
    if (this.inHouse) this.exitHouse();
    if (this.isSwimming) {
      this.isSwimming = false;
      this.isDiving = false;
      this.diveDepth = 0;
    }
    if (this.phase !== 'idle' && this.phase !== 'wait') return;
    if (this.phase === 'wait') this.resetCast();
    this.inShop = true;
    this.shopPos.set(0, 0, 4.7);
    this.shopYaw = 0;
    this.targetShopYaw = 0;
    this.shopPitch = -0.04;
    this.targetShopPitch = -0.04;
    this.cam3rdSmooth.set(this.shopEnv.originX + 0.45, 2.08, 6.8);
    this.phase = 'shop';
    this.rodRig.pivot.visible = false;
    this.skyObj.visible = false;
    this.skyDome.visible = false;
    this.rainbowArc.visible = false;
    this.godRays.visible = false;
    this.godRaySunMesh.visible = false;
    if (this.godRaysPass) this.godRaysPass.enabled = false;
    this.lampRayCone.visible = false;
    this.ptBounceFill.intensity = 0;
    this.ptWarmRim.intensity = 0;
    this.rimLight.intensity = 0;
    this.giProbe.intensity = 0;
    this.scene.background = this._cShopBg;
    this.scene.fog = null;
    this.scene.environment = this.roomEnvTex;

    this.camFov = 58;
    this.cam.fov = 58;
    this.cam.updateProjectionMatrix();
    this.hemi.color.setHex(0xffe9d0);
    this.hemi.intensity = this.isPtEnabled() ? 0.96 : 0.82;
    this.sun.intensity = 0;
    this.moon.intensity = 0;
    this.lamp.intensity = 0;
    this.lampM.visible = false;
    if (this.vignetteEffect) this.vignetteEffect.darkness = 0.14;
    if (this.gradeEffect) this.gradeEffect.strengthUniform.value = 0.22;
    this.syncN8aoSettings(true);
    if (this.dofPass) this.dofPass.enabled = false;
    this.syncComposerPasses();

    this.shopEnv.setPtMode(this.isPtEnabled());
    this.shopEnv.setActive(true);
    // The sun is off indoors: rendering the huge sun shadow map of the lake world for nothing was a major FPS cost.
    // Only the shop spotlight casts shadows. No full-scene traverse here either (shop meshes are already set up).
    this.sun.castShadow = false;
    this.markShadowsDirty();
    this.shopEnv.triggerNod(0.9);
    this.setShopTab('rod');
    this.renderDirty();
    this.emitHud();
  }

  public exitShop() {
    this.inShop = false;
    this.shopEnv.setHighlight(null);
    this.shopEnv.setActive(false);
    this.skyObj.visible = false;
    this.skyDome.visible = true;
    this.scene.background = this._cSky;
    this.scene.fog = new THREE.FogExp2(this._cSky.getHex(), 0.005);
    this.applyRtSettings();
    this.phase = 'idle';
    this.renderDirty();
    this.emitHud();
  }

  public enterHouse() {
    soundEngine.unlock();
    if (this.inspectFish) this.closeFishInspect();
    if (this.inShop) this.exitShop();
    if (this.phase !== 'idle' && this.phase !== 'wait') {
      this.toast('Сначала закончи вываживание или смотай снасть!');
      return;
    }
    if (this.phase === 'wait') this.resetCast();
    this.inHouse = true;
    this.housePos.set(0, 0, 3.35);
    this.houseYaw = 0;
    this.targetHouseYaw = 0;
    this.housePitch = -0.04;
    this.targetHousePitch = -0.04;
    this.cam3rdSmooth.set(this.houseEnv.originX + 0.48, 2.08, 5.35);
    this.phase = 'house';
    this.rodRig.pivot.visible = false;
    this.skyObj.visible = false;
    this.skyDome.visible = false;
    this.rainbowArc.visible = false;
    this.godRays.visible = false;
    this.godRaySunMesh.visible = false;
    if (this.godRaysPass) this.godRaysPass.enabled = false;
    this.lampRayCone.visible = false;
    this.ptBounceFill.intensity = 0;
    this.ptWarmRim.intensity = 0;
    this.rimLight.intensity = 0;
    this.giProbe.intensity = 0;
    this.scene.background = this._cShopBg;
    this.scene.fog = null;
    this.scene.environment = this.roomEnvTex;
    this.camFov = 58;
    this.cam.fov = 58;
    this.cam.updateProjectionMatrix();

    this.hemi.color.setHex(0xffe9d0);
    this.hemi.intensity = this.isPtEnabled() ? 0.94 : 0.78;
    this.sun.intensity = 0;
    this.moon.intensity = 0;
    this.lamp.intensity = 0;
    this.lampM.visible = false;
    if (this.vignetteEffect) this.vignetteEffect.darkness = 0.14;
    if (this.gradeEffect) this.gradeEffect.strengthUniform.value = 0.22;
    this.syncN8aoSettings(true);
    if (this.dofPass) this.dofPass.enabled = false;
    this.syncComposerPasses();

    this.houseEnv.syncState(this.save.house, this.save.season, this.isPtEnabled());

    this.houseEnv.setActive(true);
    this.sun.castShadow = false; // sun is off indoors: skip the lake shadow pass
    this.markShadowsDirty();
    this.renderDirty();
    this.emitHud();
  }

  public exitHouse() {
    this.inHouse = false;
    this.houseEnv.setActive(false);
    this.skyObj.visible = false;
    this.skyDome.visible = true;
    this.scene.background = this._cSky;
    this.scene.fog = new THREE.FogExp2(this._cSky.getHex(), 0.005);
    this.applyRtSettings();
    this.phase = 'idle';
    this.renderDirty();
    this.emitHud();
  }

  public upgradeHouse() {
    soundEngine.unlock();
    const res = upgradeHouseShell(this.save);
    if (!res.upgraded) {
      this.toast(res.reason || 'Нельзя улучшить');
      return;
    }
    this.save = res.next;
    soundEngine.cashChime();
    persistSaveState(this.save);
    this.houseEnv.syncState(this.save.house, this.save.season, this.isPtEnabled());
    this.enableShadowsEverywhere();
    this.markShadowsDirty();
    const def = HOUSE_LEVELS[this.save.house.level];
    this.toast(`🏠 Построен новый уровень: ${def.title}!`, 2400);
    this.renderDirty();
    this.emitHud();
  }

  public buyHouseItem(itemId: HouseItemId) {
    soundEngine.unlock();
    const res = buyHouseFurniture(this.save, itemId);
    if (!res.bought) {
      this.toast(res.reason || 'Не удалось купить');
      return;
    }
    this.save = res.next;
    soundEngine.cashChime();
    persistSaveState(this.save);
    this.houseEnv.syncState(this.save.house, this.save.season, this.isPtEnabled());
    this.enableShadowsEverywhere();
    this.markShadowsDirty();
    this.toast(`🛋️ Установлено в доме: ${res.tierName}!`, 2300);
    this.renderDirty();
    this.emitHud();
  }

  public useHousePc() {
    soundEngine.unlock();
    const res = tryUseHousePc(this.save, Date.now());
    if (!res.used) {
      this.toast(res.reason ?? 'Компьютер сейчас недоступен', 2200);
      this.emitHud();
      return;
    }
    this.save = res.next;
    soundEngine.cashChime();
    persistSaveState(this.save);
    this.toast(`💻 Прогноз клёва +28% на 120 сек · Премия +${res.bonus} ₽! (КД 90с)`, 2600);
    this.emitHud();
  }

  public cookAtHouse() {
    soundEngine.unlock();
    if ((this.save.house.items.kitchen || 0) <= 0) {
      this.toast('Сначала установите кухню и плиту в доме!');
      return;
    }
    const lv = this.save.house.items.kitchen;
    this.save.hunger = Math.min(100, this.save.hunger + 35 + lv * 12);
    this.save.thirst = Math.min(100, this.save.thirst + 35 + lv * 10);
    this.save.energy = Math.min(100, this.save.energy + 18 + lv * 8);
    this.hour = (this.hour + 0.5) % 24;
    persistSaveState(this.save);
    this.toast('🍳 Горячий домашний ужин готов! Силы восстановлены', 2200);
    this.emitHud();
  }

  public sleepAtHouse() {
    soundEngine.unlock();
    this.hour = 7.0;
    this.save.energy = 100;
    const bedBonus = this.save.house.items.bed || 0;
    this.save.hunger = Math.max(25, this.save.hunger - Math.max(4, 14 - bedBonus * 3));
    this.save.thirst = Math.max(25, this.save.thirst - Math.max(6, 16 - bedBonus * 3));
    this.noiseLevel = 0;
    persistSaveState(this.save);
    this.toast('🛌 Выспался в уютном доме! Бодрость 100%', 2400);
    this.renderDirty();
    this.emitHud();
  }

  public tentRest(mode: 'nap' | 'sleep' | 'warm' | 'quiet') {
    soundEngine.unlock();
    if (mode === 'nap') {
      this.hour = (this.hour + 2) % 24;
      this.save.energy = Math.min(100, this.save.energy + 45);
      this.save.hunger = Math.max(5, this.save.hunger - 6);
      this.save.thirst = Math.max(5, this.save.thirst - 8);
      this.noiseLevel = Math.max(0, this.noiseLevel - 0.5);
      this.toast('⛺ Короткий привал (+2ч): Бодрость +45%', 2100);
    } else if (mode === 'sleep') {
      this.hour = 7.2;
      this.save.energy = 100;
      this.save.hunger = Math.max(12, this.save.hunger - 16);
      this.save.thirst = Math.max(12, this.save.thirst - 18);
      this.noiseLevel = 0;
      this.toast('🌙 Сон в палатке до рассвета! Бодрость 100%', 2200);
    } else if (mode === 'warm') {
      this.save.energy = Math.min(100, this.save.energy + 20);
      this.save.thirst = Math.min(100, this.save.thirst + 15);
      this.toast('🔥 Согрелись у костра и выпили горячего чая!', 2000);
    } else {
      this.noiseLevel = 0;
      this.sneezeTimer = 0;
      this.toast('🤫 Режим тишины у берега: рыба снова спокойна', 1800);
    }
    persistSaveState(this.save);
    this.renderDirty();
    this.emitHud();
  }

  public setShopTab(tab: ShopCategory) {
    this.shopTab = tab;
    const tier = tab === 'food' ? 0 : (this.save[tab] ?? 0) + 1;
    this.shopEnv.setDisplayItem(tab, tier);
    this.renderDirty();
    this.emitHud();
  }

  public buyGear(cat: Exclude<ShopCategory, 'food'>) {
    soundEngine.unlock();
    const def = SHOP_CATALOG[cat];
    const lv = this.save[cat] || 0;
    if (lv >= def.costs.length) {
      this.toast('Уже максимальный уровень!');
      return;
    }
    const cost = def.costs[lv];
    if (this.save.money < cost) {
      this.toast('Не хватает рублей!');
      return;
    }
    this.save.money -= cost;
    this.save[cat] = lv + 1;
    this.syncGearVisuals();
    this.shopEnv.triggerNod(1.0);
    this.shopEnv.setDisplayItem(cat, lv + 2);
    soundEngine.cashChime();
    persistSaveState(this.save);
    this.toast(`Артур: «Отличный выбор — ${def.tiers[lv + 1]}!»`);
    this.emitHud();
  }

  public buyFood(id: FoodId) {
    soundEngine.unlock();
    const item = FOODS[id];
    if (this.save.money < item.c) {
      this.toast('Не хватает рублей!');
      return;
    }
    this.save.money -= item.c;
    this.save.inv[id] = (this.save.inv[id] || 0) + 1;
    this.shopEnv.triggerNod(0.8);
    soundEngine.cashChime();
    persistSaveState(this.save);
    this.toast(`Артур: «${item.n} упакован!»`);
    this.emitHud();
  }

  public eatFood(id: FoodId) {
    soundEngine.unlock();
    const res = consumeFoodItem(this.save, id);
    if (!res.consumed) return;
    this.save = res.next;
    if (res.buffSec > 0) {
      this.staminaRegenBoostT = Math.max(this.staminaRegenBoostT, res.buffSec);
    }
    persistSaveState(this.save);
    this.toast(
      res.buffSec > 0
        ? `Использовано: ${FOODS[id].n} · ⚡ реген сил ${res.buffSec}с`
        : `Использовано: ${FOODS[id].n}`,
      2000
    );
    this.emitHud();
  }

  public sellAllFish() {
    soundEngine.unlock();
    const res = sellAllFishBasket(this.save);
    if (res.count <= 0) {
      this.toast('Садок пуст — сначала налови рыбы на озере!');
      return;
    }
    this.save = res.next;
    this.shopEnv.triggerNod(1.2);
    soundEngine.cashChime();
    persistSaveState(this.save);
    this.toast(`Артур купил весь улов (${res.count} шт.) за +${res.earned} ₽!`, 2500);
    this.emitHud();
  }

  public sellFishItem(fishId: string) {
    soundEngine.unlock();
    const res = sellSingleFishFromBasket(this.save, fishId);
    if (!res.sold) return;
    this.save = res.next;
    const spName = SPECIES[res.sold.speciesIdx]?.n ?? 'Рыба';
    this.shopEnv.triggerNod(0.8);
    soundEngine.cashChime();
    persistSaveState(this.save);
    this.toast(`Артур: «${spName} (${res.sold.weight.toFixed(2)} кг) за +${res.sold.sellPrice} ₽!»`, 2100);
    this.emitHud();
  }

  public cookCampfireFish() {
    soundEngine.unlock();
    const res = cookFishAtCampfire(this.save);
    if (!res.cooked) {
      this.toast(res.reason || 'Нет рыбы в садке', 2200);
      return;
    }
    this.save = res.next;
    soundEngine.cashChime();
    persistSaveState(this.save);
    this.toast('🔥 Пожарили рыбу на костре! Добавлена в рюкзак 🎒', 2300);
    this.emitHud();
  }

  public cycleWeather() {
    soundEngine.unlock();
    const prevW = this.weatherIdx;
    this.weatherIdx = (this.weatherIdx + 1) % WEATHER_MODES.length;
    if (prevW >= 2 && this.weatherIdx < 2) {
      this.postRainTimer = 42;
    }
    this.wind = WEATHER_MODES[this.weatherIdx].wind;
    this.toast(`Погода: ${WEATHER_MODES[this.weatherIdx].icon} ${WEATHER_MODES[this.weatherIdx].name}`, 1700);
    this.renderDirty();
    this.emitHud();
  }

  public skipTime() {
    soundEngine.unlock();
    this.hour = (this.hour + 3) % 24;
    this.renderDirty();
    this.emitHud();
  }

  private resetAuto60FpsState() {
    this.autoDowngradeLevel = 0;
    this.autoFpsTime = 0;
    this.autoFpsFrames = 0;
    this.autoFpsCooldown = 2.5;
  }

  public setGraphicsPreset(mode: GraphicsPreset) {
    soundEngine.unlock();
    this.resetAuto60FpsState();
    this.save.gfxMode = mode;
    this.save.rt = mode !== 'off';
    this.applyRtSettings();
    persistSaveState(this.save);
    const msg =
      mode === 'pt'
        ? '☀️ PT GI: Трассировка непрямого освещения + отражения ВКЛ'
        : mode === 'rt'
        ? '✨ RT MAX: Планарные отражения воды и мягкие тени ВКЛ'
        : 'Графика: Базовый режим (экономия ресурсов)';
    this.toast(msg, 2000);
    this.renderDirty();
    this.emitHud();
  }

  /** Picks a preset (Низкая / Средняя / Высокая / Ультра / Максимум) or restores the player's own «Своя» set. */
  public setGraphicsQuality(quality: GfxQuality) {
    soundEngine.unlock();
    if (this.gfxApplyTimer) {
      window.clearTimeout(this.gfxApplyTimer);
      this.gfxApplyTimer = 0;
    }
    this.resetAuto60FpsState();
    this.save.gfxQuality = quality;
    this.save.gfx = gfxSettingsForQuality(quality, this.save.gfxCustom, this.save.gfx);
    if (quality === 'custom') this.save.gfxCustom = { ...this.save.gfx };
    this.applyRtSettings();
    persistSaveState(this.save);
    const profile = getQualityProfile(quality, this.isPtEnabled());
    this.toast(`🖥️ Качество графики: ${profile.label}`, 1800);
    this.renderDirty();
    this.emitHud();
  }

  /**
   * Live-applies individual graphics options (sliders / selectors) with no scene reload.
   * The preset switches to «Своя»; the values are saved to localStorage with the rest of the save.
   */
  public setGraphicsSettings(patch: Partial<GfxSettings>) {
    this.resetAuto60FpsState();
    this.save.gfx = sanitizeGfxSettings({ ...this.save.gfx, ...patch }, this.save.gfx);
    this.save.gfxQuality = 'custom';
    this.save.gfxCustom = { ...this.save.gfx };
    this.emitHud(); // UI reflects the new value immediately
    if (this.gfxApplyTimer) window.clearTimeout(this.gfxApplyTimer);
    // Coalesce rapid slider moves: render targets are resized once per burst, not per input event
    this.gfxApplyTimer = window.setTimeout(() => {
      this.gfxApplyTimer = 0;
      if (this.disposed) return;
      this.applyRtSettings();
      persistSaveState(this.save);
      this.renderDirty();
    }, 70);
  }

  public toggleAuto60Fps() {
    soundEngine.unlock();
    this.save.auto60Fps = !this.save.auto60Fps;
    this.resetAuto60FpsState();
    this.applyRtSettings();
    persistSaveState(this.save);
    this.toast(
      this.save.auto60Fps
        ? '⚡ Авто-удержание 60 FPS ВКЛ'
        : '⚡ Авто-удержание 60 FPS ВЫКЛ (возврат эффектов)',
      1800
    );
    this.renderDirty();
    this.emitHud();
  }

  public togglePerfMonitor() {
    soundEngine.unlock();
    this.save.showPerfMonitor = !this.save.showPerfMonitor;
    persistSaveState(this.save);
    this.emitHud();
  }

  public toggleGodRays() {
    soundEngine.unlock();
    this.resetAuto60FpsState();
    this.save.godRays = !this.save.godRays;
    this.applyRtSettings();
    persistSaveState(this.save);
    this.toast(this.save.godRays ? '☀️ Объёмные лучи солнца ВКЛ' : '☁️ Объёмные лучи ВЫКЛ', 1600);
    this.renderDirty();
    this.emitHud();
  }

  public toggleBloom() {
    soundEngine.unlock();
    this.save.bloom = !this.save.bloom;
    this.applyRtSettings();
    persistSaveState(this.save);
    this.toast(this.save.bloom ? '✨ Свечение (Bloom) ВКЛ' : '✨ Свечение (Bloom) ВЫКЛ', 1600);
    this.renderDirty();
    this.emitHud();
  }

  public toggleSilentMode() {
    soundEngine.unlock();
    this.save.silentMode = !this.save.silentMode;
    persistSaveState(this.save);
    this.toast(
      this.save.silentMode
        ? '🔕 Тихий режим телефона ВКЛ — звонки не пугают рыбу'
        : '🔔 Звук уведомлений телефона ВКЛ',
      2000
    );
    this.emitHud();
  }

  public toggleRt() {
    this.setGraphicsPreset(nextGraphicsPreset(this.save.gfxMode));
  }

  public toggleSound() {
    this.save.sound = !this.save.sound;
    soundEngine.enabled = this.save.sound;
    if (this.save.sound) soundEngine.unlock();
    persistSaveState(this.save);
    this.toast(this.save.sound ? '🔊 Звук включён' : '🔇 Звук выключен', 1200);
    this.emitHud();
  }

  public selectLocation(locIdx: number): boolean {
    if (this.save.lic.includes(locIdx)) {
      this.save.loc = locIdx;
      this.applyEnvironment();
      persistSaveState(this.save);
      this.renderDirty();
      this.emitHud();
      return true;
    }
    const loc = LOCATIONS[locIdx];
    if (this.save.money >= loc.lic) {
      this.save.money -= loc.lic;
      this.save.lic.push(locIdx);
      this.save.loc = locIdx;
      soundEngine.cashChime();
      this.applyEnvironment();
      persistSaveState(this.save);
      this.toast(`Лицензия на «${loc.n}» куплена!`);
      this.renderDirty();
      this.emitHud();
      return true;
    }
    this.toast('Не хватает рублей на лицензию');
    return false;
  }

  public selectSeason(seasonIdx: number) {
    this.save.season = seasonIdx;
    this.applyEnvironment();
    persistSaveState(this.save);
    this.renderDirty();
    this.emitHud();
  }

  public sleepUntilMorning() {
    this.hour = 7.2;
    this.save.energy = 100;
    this.save.hunger = Math.max(15, this.save.hunger - 18);
    this.save.thirst = Math.max(15, this.save.thirst - 22);
    persistSaveState(this.save);
    this.toast('Вы крепко выспались! Бодрость 100%', 2200);
    this.renderDirty();
    this.emitHud();
  }

  public swatMosquito() {
    this.mosqTimer = 0;
    this.toast('👏 Комар отогнан!', 1100);
    this.emitHud();
  }

  public resolveCatch(action: 'keep' | 'release' | 'takeLoot') {
    if (!this.pendingCatch) return;
    const houseBonuses = computeHouseBonuses(this.save.house);
    if (this.pendingCatch.kind === 'loot') {
      const { loot } = this.pendingCatch;
      this.save.money += loot.m;
      this.save.xp += Math.round(25 * houseBonuses.xpMultiplier);
      if (loot.item) {
        this.save.inv[loot.item] = (this.save.inv[loot.item] || 0) + 1;
      }
      soundEngine.cashChime();
    } else if (action === 'keep') {
      const maxCap = getFishBagCapacity(this.save.bag);
      if (this.save.fishBag.length >= maxCap) {
        this.toast(`🧺 Садок полон (${maxCap}/${maxCap})! Отпусти рыбу или улучши рюкзак в лавке Артура.`, 2400);
        return;
      }
      this.save.fishBag = [
        ...this.save.fishBag,
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          speciesIdx: this.pendingCatch.speciesIdx,
          weight: this.pendingCatch.weight,
          locIdx: this.save.loc,
          isRecord: this.pendingCatch.newRecord,
          sellPrice: this.pendingCatch.sellPrice,
        },
      ];
      this.save.xp += Math.round(12 * houseBonuses.xpMultiplier);
      soundEngine.cashChime();
      this.toast(`🧺 В садке (${this.save.fishBag.length}/${maxCap}) — отнеси улов в лавку Артура!`, 2300);
    } else {
      this.save.xp += Math.round(this.pendingCatch.releaseXp * houseBonuses.xpMultiplier);
    }
    this.pendingCatch = null;
    persistSaveState(this.save);
    this.resetCast();
  }

  public dismissNotification(id: number) {
    this.notifications = this.notifications.filter((n) => n.id !== id);
    this.emitHud();
  }

  public clearCall() {
    this.incomingCall = null;
    this.emitHud();
  }

  public triggerTestCall() {
    this.triggerCall();
  }

  private triggerExhaustionCollapse() {
    const needName = this.save.hunger <= 0 ? 'голода' : 'жажды';
    this.isSwimming = false;
    this.isDiving = false;
    this.diveInput = false;
    this.diveDepth = 0;
    this.oxygen = 100;
    this.pendingCatch = null;
    if (this.phase === 'wait' || this.phase === 'nibble' || this.phase === 'bite' || this.phase === 'fight' || this.phase === 'fly' || this.phase === 'charge') {
      this.resetCast();
    }
    this.save.hunger = Math.max(28, this.save.hunger);
    this.save.thirst = Math.max(28, this.save.thirst);
    this.save.energy = Math.max(12, this.save.energy - 28);
    persistSaveState(this.save);
    this.enterHouse();
    this.toast(`😵 Потерял силы от ${needName}! Тебя доставили в дом рыбака (-28% бодрости)`, 3600);
  }

  // =========================================================================
  // Simulation & Rendering Loop
  // =========================================================================

  private emitHud() {
    this.onStateUpdate(structuredClone(this.save), {
      screen: this.screen,
      phase: this.phase,
      cameraView: this.save.cameraView,
      isOnPier: this.isOnPier,
      playerSpeed: this.playerSpeed,
      nearInteractable: this.nearInteractable,
      inspectFish: this.inspectFish,
      fightStage: this.fightStage,
      fishStamina: this.fishStamina,
      fishPullDir: this.fishPullDir,
      rodLean: this.rodLean,
      castPower: this.castPower,
      castPreviewDist: this.castPreviewDist,
      tension: this.tension,
      lineDistance: this.lineDist,
      twitchCooldown: this.twitchCooldown,
      noiseLevel: this.noiseLevel,
      sneezeTimer: this.sneezeTimer,
      hour: this.hour,
      weatherIdx: this.weatherIdx,
      weatherName: WEATHER_MODES[this.weatherIdx].name,
      windStrength: this.wind,
      inShop: this.inShop,
      inHouse: this.inHouse,
      isSwimming: this.isSwimming,
      isDiving: this.isDiving,
      canSwimToggle:
        this.isSwimming ||
        (this.phase === 'idle' && canEnterWaterFromShore(this.playerPos.x, this.playerPos.z, this.save.season)),
      oxygen: Math.round(this.oxygen),
      tiredDebuff: this.tiredDebuff,
      staminaRegenBoost: Math.ceil(this.staminaRegenBoostT),
      fishBagCount: this.save.fishBag.length,
      fishBagMax: getFishBagCapacity(this.save.bag),
      fishBagTotalValue: getFishBagTotalValue(this.save.fishBag),
      activeChum: this.save.activeChum || 'chum',
      depthMeters: this.depthMeters,
      bigFishChance: this.bigFishChance,
      shopTab: this.shopTab,
      chumBoost: this.chumBoost,
      inHotspot: this.inHotspot,
      mosquitoVisible: this.mosqTimer > 0,
      mosquitoPos: this.mosqPos,
      radarText: this.radarText,
      radarColor: this.radarColor,
      hint: this.isSwimming
        ? this.isDiving
          ? '🫧 Под водой · Отпусти [Пробел / C] чтобы всплыть!'
          : '🏊 В воде · [Пробел / C] Нырять · [F] Вернуться на берег'
        : PHASE_HINT[this.phase],
      mainLabel: this.isSwimming ? (this.isDiving ? 'ВСПЛЫТЬ' : 'НЫРЯТЬ') : PHASE_LABEL[this.phase],
      pendingCatch: this.pendingCatch,
      notifications: this.notifications,
      incomingCall: this.incomingCall,
      toast: this.toastMsg,
      perfStats: {
        fps: this.dispFps,
        frameMs: this.dispFrameMs,
        drawCalls: this.dispDrawCalls,
        autoDowngradeLevel: this.autoDowngradeLevel,
      },
    });
  }

  /** Renders one face of the GI cube map (outdoor bounce light) with the player, rod and particles hidden. */
  private renderGiFace(face: number) {
    if (this.giFaceCams.length === 0) {
      for (let i = 0; i < 6; i++) this.giFaceCams.push(new THREE.PerspectiveCamera(90, 1, 1.5, 420));
    }
    // look direction + up vector per cube face (+X, -X, +Y, -Y, +Z, -Z), same convention as THREE.CubeCamera on WebGL
    const L = GI_FACE_LOOK[face];
    const cam = this.giFaceCams[face];
    const pos = this.giCubeCam.position;
    cam.position.copy(pos);
    cam.up.set(L[3], L[4], L[5]);
    cam.lookAt(pos.x + L[0], pos.y + L[1], pos.z + L[2]);
    cam.updateMatrixWorld();

    const prevPlayerVis = this.playerRig.group.visible;
    const prevRodVis = this.rodRig.pivot.visible;
    const prevAimVis = this.aimRing.visible;
    const prevRainVis = this.rainPoints.visible;
    const prevSnowVis = this.snowPoints.visible;
    const prevDustVis = this.dustMotes.visible;
    const prevWaterRt = this.water.material.uniforms.uRtEnabled.value;
    this.playerRig.group.visible = false;
    this.rodRig.pivot.visible = false;
    this.aimRing.visible = false;
    this.rainPoints.visible = false;
    this.snowPoints.visible = false;
    this.dustMotes.visible = false;
    this.water.material.uniforms.uRtEnabled.value = 0;

    const rt = this.giCubeRT;
    const prevRT = this.renderer.getRenderTarget();
    const prevFace = this.renderer.getActiveCubeFace();
    const prevMip = this.renderer.getActiveMipmapLevel();
    rt.texture.generateMipmaps = face === 5; // mip chain only after the last face (same trick as CubeCamera)
    this.renderer.setRenderTarget(rt, face);
    this.renderer.render(this.scene, cam);
    rt.texture.generateMipmaps = true;
    this.renderer.setRenderTarget(prevRT, prevFace, prevMip);

    this.playerRig.group.visible = prevPlayerVis;
    this.rodRig.pivot.visible = prevRodVis;
    this.aimRing.visible = prevAimVis;
    this.rainPoints.visible = prevRainVis;
    this.snowPoints.visible = prevSnowVis;
    this.dustMotes.visible = prevDustVis;
    this.water.material.uniforms.uRtEnabled.value = prevWaterRt;
  }

  /** Cube map -> PMREM environment + LightProbe spherical harmonics. */
  private finishGiCapture() {
    const nextRT = this.pmremGen.fromCubemap(this.giCubeRT.texture);
    const nextEnv = nextRT.texture;
    this.scene.environment = nextEnv; // swap first, then free the old target
    this.dynamicEnvRT?.dispose();
    this.dynamicEnvRT = nextRT;
    this.dynamicEnvTex = nextEnv;

    void LightProbeGenerator.fromCubeRenderTarget(this.renderer, this.giCubeRT).then((probe) => {
      if (!this.disposed) this.giProbe.sh.copy(probe.sh);
    });
  }

  /**
   * Advances a periodic GI refresh by one step (one cube face, then PMREM). Steps are skipped on frames that
   * already carry the shadow-map refresh or the planar mirror pass, so heavy work never stacks into one long frame.
   */
  private advanceGiCapture(busy: boolean) {
    if (this.giStage < 0) return;
    if (this.inShop || this.inHouse || this.inspectFish) {
      this.giStage = -1;
      this.lastPmremElev = -99; // recapture (all at once) when back outdoors
      return;
    }
    if (busy) return;
    // Spread mobile cube-face work across frames; this reduces recurring frame-time spikes.
    if (this.isMobile && this.frameNo % 3 !== 0) return;
    if (this.giStage < 6) {
      this.renderGiFace(this.giStage++);
      return;
    }
    this.finishGiCapture();
    this.giStage = -1;
  }

  /** Queues every not-yet-uploaded texture used by scene materials. */
  private collectTextures() {
    const slots = [
      'map',
      'normalMap',
      'roughnessMap',
      'bumpMap',
      'metalnessMap',
      'aoMap',
      'emissiveMap',
      'alphaMap',
      'clearcoatNormalMap',
      'sheenColorMap',
    ];
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        const rec = mat as unknown as Record<string, unknown>;
        for (const k of slots) {
          const t = rec[k] as THREE.Texture | null | undefined;
          if (t && t.isTexture && t.image && !this.texQueued.has(t)) {
            this.texQueued.add(t);
            this.texQueue.push(t);
          }
        }
      }
    });
  }

  /** Uploads up to `max` queued textures to the GPU. */
  private pumpTextureQueue(max: number) {
    while (max-- > 0 && this.texQueue.length > 0) {
      const t = this.texQueue.pop()!;
      try {
        this.renderer.initTexture(t);
      } catch {
        // ignore: the texture uploads lazily on first draw instead
      }
    }
  }

  /** True when the shadow map is re-rendered on the given frame number (pure: no side effects). */
  private shadowRefreshDue(frame: number): boolean {
    if (this.isSoftwareGl || !this.renderer.shadowMap.enabled) return false;
    // Mobile GPUs refresh the shadow atlas only every 8 frames. Desktop keeps the more responsive 4-frame
    // cadence and movement-triggered updates.
    const mobileRefresh = this.isMobile && (frame & 7) === 0;
    const desktopRefresh =
      !this.isMobile &&
      (this.shadowsDirty ||
        this.playerPos.distanceToSquared(this.lastShadowPos) > 0.04 ||
        this._boatPos2D.distanceToSquared(this.lastShadowBoat) > 0.0004 ||
        (frame & 3) === 0);
    const initialRefresh = frame === 1 && this.shadowsDirty;
    return mobileRefresh || desktopRefresh || initialRefresh;
  }

  private renderScene() {
    // IBL is the biggest ambient term: dim it outdoors for contrasty shadow sides, full strength indoors
    this.scene.environmentIntensity = this.inShop || this.inHouse || this.inspectFish ? 1 : 0.6;
    this.frameNo++;
    if (this.shadowRefreshDue(this.frameNo)) {
      // shadowMap.autoUpdate is false: the shadow map is re-rendered only on demand
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsDirty = false;
      this.lastShadowPos.copy(this.playerPos);
      this.lastShadowBoat.copy(this._boatPos2D);
      this.lastShadowClock = this.t;
    }
    if (this.isComposerActive() && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.cam);
    }
  }

  private renderDirty() {
    if (this.disposed) return;
    this.stepSimulation(0.016);
    this.renderWaterReflection(true);
    this.renderScene();
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.tick();
      });
    } else {
      this.frameId = requestAnimationFrame(this.onFrame);
    }
  }

  /**
   * rAF entry point with the frame limiter. The display keeps calling us at its own rate (60 / 90 / 120 / 144 Hz);
   * a frame is only simulated and drawn once a full limit interval has passed. The remainder is carried over
   * (lastFrameTs = ts - elapsed % interval), so the cadence does not drift and 60 FPS on a 60 Hz panel is not lost
   * to timer jitter (1 ms tolerance). Skipped callbacks cost nothing: no simulation, no draw calls.
   */
  private onFrame = (ts: number) => {
    if (this.disposed) return;
    this.sampleVsync(ts);
    const limit = this.save.fpsLimit;
    if (limit > 0) {
      if (this.vsyncMs > 0) {
        // Pace on whole vsyncs: draw every N-th refresh. Timer-style pacing (e.g. 60 FPS on a 90 Hz panel) gives
        // uneven 22 / 11 ms frames = visible judder. When the cap is not a clean divisor of the refresh rate the
        // game simply runs at the display rate (90 Hz + cap 60 -> 90 FPS) instead of stuttering.
        const hz = 1000 / this.vsyncMs;
        const div = Math.max(1, Math.floor(hz / limit + 0.15));
        const vsyncs = Math.round((ts - this.lastFrameTs) / this.vsyncMs);
        if (vsyncs < div) {
          this.frameId = requestAnimationFrame(this.onFrame);
          return;
        }
        this.lastFrameTs = ts;
      } else {
        const interval = 1000 / limit;
        const elapsed = ts - this.lastFrameTs;
        if (elapsed < interval - 1) {
          this.frameId = requestAnimationFrame(this.onFrame);
          return;
        }
        this.lastFrameTs = elapsed > interval * 4 ? ts : ts - (elapsed % interval); // long stall: resync instead of bursting
      }
    } else {
      this.lastFrameTs = ts;
    }
    this.tick(ts);
  };

  /** Measures the display refresh interval from rAF deltas (25th percentile of the last 30, snapped to a known rate). */
  private sampleVsync(ts: number) {
    const prev = this.vsyncPrevTs;
    this.vsyncPrevTs = ts;
    if (prev <= 0) return;
    const d = ts - prev;
    if (d < 3 || d > 40) return; // hidden tab / long stall: not a vsync interval
    this.vsyncRing[this.vsyncCount % 30] = d;
    this.vsyncCount++;
    if (this.vsyncCount < 30 || this.vsyncCount % 30 !== 0) return;
    const sorted = this.vsyncScratch;
    sorted.set(this.vsyncRing);
    sorted.sort();
    // missed vsyncs only make an interval longer, never shorter -> a low percentile is the real refresh interval
    let hz = 1000 / sorted[7];
    for (const r of FishingEngine.REFRESH_RATES) {
      if (Math.abs(hz - r) / r < 0.06) {
        hz = r;
        break;
      }
    }
    this.vsyncMs = 1000 / hz;
  }

  public setFpsLimit(limit: FpsLimit) {
    const next = sanitizeFpsLimit(limit, this.save.fpsLimit);
    if (next === this.save.fpsLimit) return;
    this.save.fpsLimit = next;
    this.lastFrameTs = 0;
    persistSaveState(this.save);
    this.emitHud(); // the settings modal reads the value from the save
  }

  private afterDraw(cb: () => void) {
    try {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 75);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } catch {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick(ts?: number) {
    if (this.disposed) return;
    // the rAF timestamp is vsync-aligned: steadier dt (smoother motion) than performance.now() inside the callback
    const now = ts ?? performance.now();
    const rawDtSec = Math.max(0.001, (now - this.lastPerf) / 1000);
    const dt = Math.min(0.05, rawDtSec);
    this.lastPerf = now;

    this.stepSimulation(dt);

    const measureGpu = this.save.showPerfMonitor;
    const prevAutoReset = this.renderer.info.autoReset;
    if (measureGpu) {
      this.renderer.info.autoReset = false;
      this.renderer.info.reset();
    }

    // Heavy periodic jobs never share a frame: the mirror pass waits one frame when the shadow map is refreshed now,
    // and a staged GI step only runs on frames with neither of the two.
    const shadowBusy = this.shadowRefreshDue(this.frameNo + 1);
    const mirrored = this.renderWaterReflection(false, shadowBusy); // planar mirror pass, throttled
    this.advanceGiCapture(mirrored || shadowBusy);
    this.renderScene();
    // Texture uploads can cause periodic GPU/driver stalls on Android. Keep them to one small
    // upload per idle frame, and never combine them with a shadow, mirror or GI capture.
    if (this.texQueue.length > 0 && !this.isMobile) this.pumpTextureQueue(2);
    else if (this.texQueue.length > 0 && !shadowBusy && !mirrored && this.giStage < 0 && (!this.isMobile || this.frameNo % 3 === 0)) this.pumpTextureQueue(1);

    if (measureGpu) {
      this.dispDrawCalls = this.renderer.info.render.calls;
      this.renderer.info.autoReset = prevAutoReset;
    }

    this.dispFpsTime += rawDtSec;
    this.dispFpsFrames++;
    if (this.dispFpsTime >= 0.4) {
      this.dispFps = Math.max(1, Math.round(this.dispFpsFrames / this.dispFpsTime));
      this.dispFrameMs = Math.round(((this.dispFpsTime * 1000) / this.dispFpsFrames) * 10) / 10;
      this.dispFpsTime = 0;
      this.dispFpsFrames = 0;
    }

    if (
      this.save.auto60Fps &&
      !this.isSoftwareGl &&
      this.save.fpsLimit !== 30 &&
      this.screen === 'playing' &&
      !this.inShop &&
      !this.inHouse &&
      !this.inspectFish
    ) {
      if (this.autoFpsCooldown > 0) {
        this.autoFpsCooldown -= rawDtSec;
      } else {
        this.autoFpsTime += rawDtSec;
        this.autoFpsFrames++;
        if (this.autoFpsTime >= 2.0) {
          const avgFps = this.autoFpsFrames / this.autoFpsTime;
          this.autoFpsTime = 0;
          this.autoFpsFrames = 0;
          if (avgFps < 50 && this.autoDowngradeLevel < 3) {
            this.stepAutoDowngrade();
          }
        }
      }
    } else {
      this.autoFpsTime = 0;
      this.autoFpsFrames = 0;
    }

    this.hudEmitClock += dt;
    if (this.hudEmitClock >= 0.1) {
      this.hudEmitClock = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private stepAutoDowngrade() {
    const g = this.save.gfx;
    const rtOn = this.isRtEnabled();
    const profile = getQualityProfile(this.save.gfxQuality ?? 'medium', this.isPtEnabled());
    let nextLevel = this.autoDowngradeLevel;
    let label = '';

    if (nextLevel < 1) {
      nextLevel = 1;
      if (rtOn && g.ao !== 'off' && g.aoIntensity > 0.01) {
        label = 'N8AO';
      }
    }
    if (!label && nextLevel < 2) {
      nextLevel = 2;
      if (rtOn && this.save.godRays && profile.godRaysAllowed) {
        label = 'God Rays';
      }
    }
    if (!label && nextLevel < 3) {
      nextLevel = 3;
      if (g.aa === 'smaa') {
        label = 'SMAA';
      }
    }

    if (nextLevel !== this.autoDowngradeLevel) {
      this.autoDowngradeLevel = nextLevel;
      this.autoFpsCooldown = 2.0;
      this.applyRtSettings();
      if (label) {
        this.toast(`⚡ Авто-60 FPS: отключён ${label} для плавности`, 1800);
      }
      this.emitHud();
    }
  }

  private stepSimulation(dt: number) {
    this.t += dt;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastMsg = null;
      }
    }
    if (this.twitchCooldown > 0) {
      this.twitchCooldown = Math.max(0, this.twitchCooldown - dt);
    }
    if (this.twitchAnimT > 0) {
      this.twitchAnimT = Math.max(0, this.twitchAnimT - dt);
    }

    // Splashes
    for (const sp of this.splashes) {
      if (!sp.m.visible) continue;
      sp.l -= dt;
      if (sp.l <= 0 || sp.m.position.y < 0) {
        sp.m.visible = false;
        continue;
      }
      sp.v.y -= 9.5 * dt;
      sp.m.position.addScaledVector(sp.v, dt);
      (sp.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, sp.l * 1.4);
    }

    if (this.inspectFish) {
      if (this.inspectMesh) {
        this.inspectMesh.position.y = Math.sin(this.t * 2.1) * 0.045;
        this.inspectMesh.rotation.z = Math.sin(this.t * 1.4) * 0.03;
        if (this.inspectMesh.userData.tail) {
          (this.inspectMesh.userData.tail as THREE.Mesh).rotation.y = Math.sin(this.t * 4.5) * 0.14;
        }
      }
      const r = this.inspectDist;
      const cosP = Math.cos(this.inspectPitch);
      this.cam.position.set(
        this.inspectOriginX + Math.sin(this.inspectYaw) * cosP * r,
        1.42 + Math.sin(this.inspectPitch) * r,
        Math.cos(this.inspectYaw) * cosP * r
      );
      this.cam.lookAt(this.inspectOriginX, 1.42, 0);
      return;
    }

    if (this.inShop) {
      const rotDamp = 1 - Math.exp(-24 * dt);
      this.shopYaw += (this.targetShopYaw - this.shopYaw) * rotDamp;
      this.shopPitch += (this.targetShopPitch - this.shopPitch) * rotDamp;
      this.shopEnv.update(dt, this.t, this.save.season);
      const speed = this.moveSprint ? 4.3 : 2.55;
      const hasInput = Math.abs(this.moveX) > 0.02 || Math.abs(this.moveY) > 0.02;
      if (hasInput) {
        const fwdX = -Math.sin(this.shopYaw);
        const fwdZ = -Math.cos(this.shopYaw);
        const rightX = Math.cos(this.shopYaw);
        const rightZ = -Math.sin(this.shopYaw);
        const vx = fwdX * this.moveY + rightX * this.moveX;
        const vz = fwdZ * this.moveY + rightZ * this.moveX;
        const len = Math.max(1, Math.hypot(vx, vz));
        const clamped = clampShopPosition(
          this.shopPos.x + (vx / len) * speed * dt,
          this.shopPos.z + (vz / len) * speed * dt
        );
        this.shopPos.set(clamped.x, 0, clamped.z);
        this.playerSpeed = speed;
        this.walkPhase += dt * (this.moveSprint ? 13.8 : 8.0);
      } else {
        this.playerSpeed = 0;
      }

      this.nearInteractable = findShopInteractable(
        this.shopPos.x,
        this.shopPos.z,
        this.save.fishBag.length,
        getFishBagTotalValue(this.save.fishBag)
      );
      this.shopEnv.setHighlight(this.nearInteractable?.id ?? null);

      const isThird = this.save.cameraView === 'third';
      this.rodRig.pivot.visible = false;
      this.playerRig.group.visible = isThird;
      if (isThird) {
        this.playerRig.group.position.set(this.shopEnv.originX + this.shopPos.x, 0, this.shopPos.z);
        this.playerRig.group.rotation.y = this.shopYaw;
        animatePlayerRig(
          this.playerRig,
          this.t,
          this.walkPhase,
          this.playerSpeed > 0 ? (this.moveSprint ? 1.32 : 1) : 0,
          this.shopPitch,
          false,
          0,
          0
        );
        const shoulderX = Math.cos(this.shopYaw) * 0.48;
        const shoulderZ = -Math.sin(this.shopYaw) * 0.48;
        const targetX = THREE.MathUtils.clamp(
          this.shopEnv.originX + this.shopPos.x + Math.sin(this.shopYaw) * 2.45 + shoulderX,
          this.shopEnv.originX - 7.1,
          this.shopEnv.originX + 7.1
        );
        const targetY = 2.08 - Math.sin(this.shopPitch) * 0.85;
        const targetZ = THREE.MathUtils.clamp(
          this.shopPos.z + Math.cos(this.shopYaw) * 2.45 + shoulderZ,
          -6.2,
          6.2
        );
        const dampK = 1 - Math.exp(-10 * dt);
        this.cam3rdSmooth.x += (targetX - this.cam3rdSmooth.x) * dampK;
        this.cam3rdSmooth.y += (targetY - this.cam3rdSmooth.y) * dampK;
        this.cam3rdSmooth.z += (targetZ - this.cam3rdSmooth.z) * dampK;
        this.cam.position.copy(this.cam3rdSmooth);
        this.cam.lookAt(
          this.shopEnv.originX + this.shopPos.x - Math.sin(this.shopYaw) * 1.45 + shoulderX * 0.3,
          1.38 + Math.sin(this.shopPitch) * 0.72,
          this.shopPos.z - Math.cos(this.shopYaw) * 1.45 + shoulderZ * 0.3
        );
      } else {
        const shopBobY = this.playerSpeed > 0 ? Math.abs(Math.sin(this.walkPhase)) * (this.moveSprint ? 0.045 : 0.02) : 0;
        const shopBobRoll = this.playerSpeed > 0 ? Math.sin(this.walkPhase) * (this.moveSprint ? 0.015 : 0.006) : 0;
        this.cam.position.set(this.shopEnv.originX + this.shopPos.x, 1.68 + shopBobY, this.shopPos.z);
        this.cam.rotation.set(this.shopPitch, this.shopYaw, shopBobRoll);
      }
      return;
    }

    if (this.inHouse) {
      const rotDamp = 1 - Math.exp(-24 * dt);
      this.houseYaw += (this.targetHouseYaw - this.houseYaw) * rotDamp;
      this.housePitch += (this.targetHousePitch - this.housePitch) * rotDamp;
      this.houseEnv.update(dt, this.t, this.save.season);
      const speed = this.moveSprint ? 4.4 : 2.5;
      const hasInput = Math.abs(this.moveX) > 0.02 || Math.abs(this.moveY) > 0.02;
      if (hasInput) {
        const fwdX = -Math.sin(this.houseYaw);
        const fwdZ = -Math.cos(this.houseYaw);
        const rightX = Math.cos(this.houseYaw);
        const rightZ = -Math.sin(this.houseYaw);
        const vx = fwdX * this.moveY + rightX * this.moveX;
        const vz = fwdZ * this.moveY + rightZ * this.moveX;
        const len = Math.max(1, Math.hypot(vx, vz));
        const clamped = clampHousePosition(
          this.housePos.x + (vx / len) * speed * dt,
          this.housePos.z + (vz / len) * speed * dt
        );
        this.housePos.set(clamped.x, 0, clamped.z);
        this.playerSpeed = speed;
        this.walkPhase += dt * (this.moveSprint ? 13.8 : 8.0);
      } else {
        this.playerSpeed = 0;
      }

      this.nearInteractable = findNearestInteractable(
        true,
        this.housePos.x,
        this.housePos.z,
        this.save.house.items
      );

      const isThird = this.save.cameraView === 'third';
      this.rodRig.pivot.visible = false;
      this.playerRig.group.visible = isThird;
      if (isThird) {
        this.playerRig.group.position.set(this.houseEnv.originX + this.housePos.x, 0, this.housePos.z);
        this.playerRig.group.rotation.y = this.houseYaw;
        animatePlayerRig(
          this.playerRig,
          this.t,
          this.walkPhase,
          this.playerSpeed > 0 ? (this.moveSprint ? 1.32 : 1) : 0,
          this.housePitch,
          false,
          0,
          0
        );
        const shoulderX = Math.cos(this.houseYaw) * 0.48;
        const shoulderZ = -Math.sin(this.houseYaw) * 0.48;
        const targetX = THREE.MathUtils.clamp(
          this.houseEnv.originX + this.housePos.x + Math.sin(this.houseYaw) * 2.35 + shoulderX,
          this.houseEnv.originX - 5.8,
          this.houseEnv.originX + 5.8
        );
        const targetY = 2.08 - Math.sin(this.housePitch) * 0.82;
        const targetZ = THREE.MathUtils.clamp(
          this.housePos.z + Math.cos(this.houseYaw) * 2.35 + shoulderZ,
          -4.5,
          5.5
        );
        const dampK = 1 - Math.exp(-10 * dt);
        this.cam3rdSmooth.x += (targetX - this.cam3rdSmooth.x) * dampK;
        this.cam3rdSmooth.y += (targetY - this.cam3rdSmooth.y) * dampK;
        this.cam3rdSmooth.z += (targetZ - this.cam3rdSmooth.z) * dampK;
        this.cam.position.copy(this.cam3rdSmooth);
        this.cam.lookAt(
          this.houseEnv.originX + this.housePos.x - Math.sin(this.houseYaw) * 1.45 + shoulderX * 0.3,
          1.38 + Math.sin(this.housePitch) * 0.72,
          this.housePos.z - Math.cos(this.houseYaw) * 1.45 + shoulderZ * 0.3
        );
      } else {
        const houseBobY = this.playerSpeed > 0 ? Math.abs(Math.sin(this.walkPhase)) * (this.moveSprint ? 0.048 : 0.022) : 0;
        const houseBobRoll = this.playerSpeed > 0 ? Math.sin(this.walkPhase) * (this.moveSprint ? 0.016 : 0.007) : 0;
        this.cam.position.set(this.houseEnv.originX + this.housePos.x, 1.68 + houseBobY, this.housePos.z);
        this.cam.rotation.set(this.housePitch, this.houseYaw, houseBobRoll);
      }
      return;
    }

    if (this.save.house.pcForecastBoost > 0) {
      this.save.house.pcForecastBoost = Math.max(0, this.save.house.pcForecastBoost - dt);
    }
    this.noiseLevel = stepShoreNoise(this.noiseLevel, dt);
    this.shoreFleeBoost = Math.max(0, this.shoreFleeBoost - dt);

    this.hour = (this.hour + dt * 0.12) % 24;
    const day = Math.max(0, Math.sin(((this.hour - 6) / 12) * Math.PI));
    const sunAngle = ((this.hour - 6) / 12) * Math.PI;
    const loc = LOCATIONS[this.save.loc] ?? LOCATIONS[0];
    this.wind += (WEATHER_MODES[this.weatherIdx].wind + loc.wb - this.wind) * dt;

    const rtOn = this.isRtEnabled();
    const ptOn = this.isPtEnabled();
    const q = this.save.gfxQuality ?? 'medium';
    const profile = getQualityProfile(q, ptOn);
    const storm = this.weatherIdx >= 2 ? 1 : 0;

    // Dredge / Firewatch painterly sky palette weights by hour
    const dawnW = Math.exp(-Math.pow((this.hour - 6.2) / 1.15, 2));
    const sunsetW = Math.exp(-Math.pow((this.hour - 18.2) / 1.15, 2));
    const night = 1 - Math.min(1, day * 3.8);
    const clearDayW = Math.max(0, 1 - night - Math.max(dawnW, sunsetW) * 0.85);

    // Multi-stop sky colors (strictly <= 0.85 luminance so Bloom never blows out sky/clouds!)
    const _zCol = this._cSkyZenith.setHex(0x1e4d7b);
    const _mCol = this._c1.setHex(0x4b87b6);
    const _hCol = this._cSkyHorizon.setHex(0xa2cde0);

    if (dawnW > 0.02) {
      _zCol.lerp(this._c2.setHex(0x28385e), dawnW * 0.75);
      _mCol.lerp(this._c2.setHex(0xa8647c), dawnW * 0.82);
      _hCol.lerp(this._c2.setHex(0xdf895a), dawnW * 0.88);
    }
    if (sunsetW > 0.02) {
      _zCol.lerp(this._c2.setHex(0x231a3d), sunsetW * 0.82);
      _mCol.lerp(this._c2.setHex(0xa33b52), sunsetW * 0.88);
      _hCol.lerp(this._c2.setHex(0xe06d38), sunsetW * 0.92);
    }
    if (night > 0.02) {
      _zCol.lerp(this._c2.setHex(0x050a14), night);
      _mCol.lerp(this._c2.setHex(0x0b172a), night);
      _hCol.lerp(this._c2.setHex(0x152538), night);
    }
    if (storm > 0) {
      const stormDark = 0.25 + 0.3 * day;
      _zCol.lerp(this._c2.setScalar(stormDark * 0.55), 0.65);
      _mCol.lerp(this._c2.setScalar(stormDark * 0.75), 0.68);
      _hCol.lerp(this._c2.setScalar(stormDark * 0.92), 0.68);
    }

    if (this.staminaRegenBoostT > 0) {
      this.staminaRegenBoostT = Math.max(0, this.staminaRegenBoostT - dt);
    }
    this.tiredDebuff = this.save.hunger < 25 || this.save.thirst < 25;

    this._cSky.copy(_hCol);
    const fogDensity =
      0.0044 +
      dawnW * 0.0052 +
      sunsetW * 0.0036 +
      (this.save.season === 3 ? 0.0016 : 0) +
      (storm ? 0.0058 : 0);
    if (this.isDiving) {
      this.scene.background = this._cUnderwater;
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(this._cUnderwater);
        this.scene.fog.density = 0.095;
      }
    } else {
      this.scene.background = this._cSky;
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(this._cSkyHorizon);
        this.scene.fog.density = fogDensity;
      }
    }

    // Winter extras: aurora at night + ambient snowfall
    {
      const winterOn = this.save.season === 3 && !this.inShop && !this.inHouse && !this.inspectFish;
      const auroraMat = this.auroraMesh.material as THREE.ShaderMaterial;
      const auroraA = winterOn && q !== 'low' ? Math.max(0, (night - 0.55) / 0.45) * (storm ? 0 : 1) : 0;
      this.auroraMesh.visible = auroraA > 0.01;
      if (this.auroraMesh.visible) {
        auroraMat.uniforms.uTime.value = this.t;
        auroraMat.uniforms.uAlpha.value = auroraA;
        this.auroraMesh.position.x = this.cam.position.x;
      }
      const snowOn = winterOn && this.weatherIdx < 2;
      this.snowPoints.visible = snowOn;
      if (snowOn) {
        const cnt = q === 'low' ? 300 : q === 'ultra' || q === 'max' ? 900 : 600;
        this.snowPoints.geometry.setDrawRange(0, cnt);
        const snowWind = this.windDir * this.wind * 2.2;
        for (let i = 0; i < cnt; i++) {
          this.snowPos[i * 3 + 1] -= (1.4 + (i % 7) * 0.22) * dt;
          this.snowPos[i * 3] += (Math.sin(this.t * 0.7 + i) * 0.55 + snowWind) * dt;
          if (this.snowPos[i * 3 + 1] < 0) this.snowPos[i * 3 + 1] = 26;
        }
        this.snowPoints.geometry.attributes.position.needsUpdate = true;
        this.snowPoints.position.set(this.cam.position.x, 0, this.cam.position.z);
      }
    }

    // 3-Point Outdoor Lighting: Key (Sun/Moon), Fill (Hemisphere), Atmospheric Horizon Rim
    this.sun.position.set(-Math.cos(sunAngle) * 120, Math.sin(sunAngle) * 120, -60);
    const sl = Math.min(1, day * 2.8);
    this.sun.color.setRGB(1, 0.58 + 0.4 * sl, 0.36 + 0.6 * sl);
    this.sun.intensity = day * (ptOn ? 1.32 : 1.16) * (q === 'ultra' || q === 'max' ? 1.05 : 1.0) * (storm ? 0.35 : 1.0) * (this.save.season === 3 ? 0.7 : 1);
    this.moon.position.set(Math.cos(sunAngle) * 120, -Math.sin(sunAngle) * 120, 40);
    this.moon.intensity = 0.36 * (1 - day);

    this.flash = Math.max(0, this.flash - dt * 3);
    this.hemi.intensity = ((ptOn ? 0.34 : 0.26) + (ptOn ? 0.52 : 0.44) * day) * 0.55 + this.flash * 2.0; // -45% fill for deeper shadow sides
    this.hemi.color.copy(this._cSkyHorizon).lerp(this._c2.setScalar(0.95), 0.3);
    this.hemi.groundColor.setHex(night > 0.5 ? 0x0b141a : 0x2a3622);

    this.rimLight.intensity = (0.28 + 0.38 * (dawnW + sunsetW) + 0.22 * clearDayW) * (storm ? 0.35 : 1);
    this.rimLight.color.copy(dawnW + sunsetW > 0.2 ? this._c2.setHex(0xff9f60) : this._c2.setHex(0xffe4bd));
    if (night > 0.65) {
      this.rimLight.intensity = 0.24;
      this.rimLight.color.setHex(0x6c90cf);
    }

    this.ptBounceFill.intensity = ptOn && this.save.season !== 3 ? (0.36 + 0.92 * day) * (storm ? 0.45 : 1) : 0;
    this.ptWarmRim.intensity = ptOn ? (0.32 + 0.72 * day) * (storm ? 0.4 : 1) : 0;
    this.sunM.position.copy(this.sun.position).normalize().multiplyScalar(360);
    this.moonM.position.copy(this.moon.position).normalize().multiplyScalar(360);
    this.sunM.visible = false; // Sun disc + atmospheric corona are rendered crisply inside skyDome shader
    this.moonM.visible = night > 0.12 && storm === 0;

    this._sunDir.copy(this.sun.position).normalize();
    this._moonDir.copy(this.moon.position).normalize();
    this._cSun.setRGB(1, 0.64 + 0.32 * sl, 0.38 + 0.56 * sl);
    this.updateSunShadowFollow();

    // Unified Dredge/Firewatch Procedural Sky Dome active at all hours
    this.skyObj.visible = false;
    this.skyDome.visible = true;
    this.skyUniforms.uTime.value = this.t;
    this.skyUniforms.uWindDir.value = this.windDir;
    // Keep cloud octave detail consistent across desktop/mobile. The previous 0.65 cap
    // truncated FBM to two octaves and made mobile clouds look blocky/low-poly.
    this.skyUniforms.uDetail.value = Math.max(0.72, profile.waterDetail);
    this.skyUniforms.sunDir.value.copy(this._sunDir);
    this.skyUniforms.moonDir.value.copy(this._moonDir);
    this.skyUniforms.nightAmt.value = night;
    this.skyUniforms.overcast.value = storm ? 0.85 : 0.0;
    this.skyUniforms.midColor.value.copy(_mCol);
    this.skyUniforms.sunCol.value.copy(this._cSun);

    // Cloud albedo & lit sunset undersides capped below bloom threshold
    this.skyUniforms.cloudColor.value
      .copy(this._cSkyHorizon)
      .lerp(this._c2.setHex(night > 0.5 ? 0x1b2b42 : 0xd6e2ec), 0.65);
    this.skyUniforms.cloudLitColor.value
      .copy(dawnW + sunsetW > 0.15 ? this._c2.setHex(0xe89368) : this._c2.setHex(night > 0.5 ? 0x3b5478 : 0xede6d8));

    // GPU wind sway + shared terrain caustics / cloud-shadow uniforms
    this.reedShaderUniforms.uTime.value = this.t;
    this.reedShaderUniforms.uWind.value = this.wind;
    this.reedShaderUniforms.uWindDir.value = this.windDir;
    sharedWorldEnvUniforms.uCausticsTime.value = this.t;
    sharedWorldEnvUniforms.uCausticsStrength.value =
      rtOn && this.save.season !== 3 && day > 0.08 ? (ptOn ? 0.48 : 0.34) * day * (storm ? 0.35 : 1) : 0;
    sharedWorldEnvUniforms.uCloudCoverage.value = storm ? 0.55 : 0.24;
    sharedWorldEnvUniforms.uCloudOffset.value.set(
      (this.t * 0.012 * this.windDir) % 100,
      Math.sin(this.t * 0.008) * 0.4
    );
    sharedWorldEnvUniforms.uSunColor.value.copy(this._cSun);

    // Throttled outdoor CubeCamera GI bounce -> PMREM environment + LightProbe SH
    const envStep = q === 'low' ? 99 : q === 'medium' ? 0.18 : q === 'ultra' ? 0.11 : 0.07;
    // Rebuilt at most once per 3 s (and only when the sun moved enough); a scene/season switch resets lastPmremElev and forces it.
    const envForced = this.lastPmremElev === -99;
    if (
      !this.isSoftwareGl &&
      this.giStage < 0 &&
      (envForced || this.t - this.lastPmremT >= 3) &&
      Math.abs(day - this.lastPmremElev) > envStep
    ) {
      this.giCubeCam.position.set(this.playerPos.x, 2.2, Math.min(2.0, this.playerPos.z - 2.5));
      this.lastPmremElev = day;
      this.lastPmremT = this.t;
      if (envForced && !this.isMobile) {
        // Desktop can afford the initial synchronous capture without a visible hitch.
        for (let f = 0; f < 6; f++) this.renderGiFace(f);
        this.finishGiCapture();
      } else {
        // Mobile spreads even the first capture over multiple frames to avoid a startup hitch.
        this.giStage = 0;
      }
    }

    // Volumetric sun-tracking god rays (screen-space GodRaysEffect + sky cones)
    this.godRaySunMesh.position.copy(this._sunDir).multiplyScalar(320);
    (this.godRaySunMesh.material as THREE.MeshBasicMaterial).color.copy(this._cSun).multiplyScalar(1.38);
    const godRaysWant =
      this.save.godRays &&
      rtOn &&
      profile.godRaysAllowed &&
      this.autoDowngradeLevel < 2 &&
      day > 0.16 &&
      storm === 0;
    this.godRaySunMesh.visible = godRaysWant;
    if (this.godRaysPass) {
      const wantPass = false; // Keep the post-process GodRays pass disabled; the per-frame update must not re-enable it.
      if (this.godRaysPass.enabled !== wantPass) {
        this.godRaysPass.enabled = wantPass;
        this.syncComposerPasses();
      }
    }
    this.godRays.visible = godRaysWant;
    if (this.godRays.visible) {
      this.godRays.position.x = -Math.cos(sunAngle) * 24;
      this.godRays.rotation.z = Math.cos(sunAngle) * 0.28;
      this.rayMat.opacity = (ptOn ? 0.17 : 0.12) * (q === 'ultra' || q === 'max' ? 1.15 : 0.88) * day;
    }

    // Daytime sun-lit floating dust / pollen motes
    const dustOn = day > 0.22 && storm === 0 && this.save.season !== 3 && q !== 'low';
    this.dustMotes.visible = dustOn;
    if (dustOn) {
      const dn = this.dustBase.length;
      const windPush = this.wind * this.windDir * 0.45;
      for (let i = 0; i < dn; i++) {
        const b = this.dustBase[i];
        this.dustPos[i * 3] = b[0] + Math.sin(this.t * 0.35 + b[3]) * 0.9 + Math.sin(this.t * 0.12 + b[3]) * windPush;
        this.dustPos[i * 3 + 1] = b[1] + Math.sin(this.t * 0.55 + b[3] * 1.7) * 0.35;
        this.dustPos[i * 3 + 2] = b[2] + Math.cos(this.t * 0.3 + b[3]) * 0.85;
      }
      this.dustMotes.geometry.attributes.position.needsUpdate = true;
      (this.dustMotes.material as THREE.PointsMaterial).opacity = (0.14 + dawnW * 0.14 + sunsetW * 0.14) * day;
    }

    // Post-rain rainbow arc across far mountain bay
    this.postRainTimer = Math.max(0, this.postRainTimer - dt);
    const rbAlpha = computeRainbowVisibility(day, this.weatherIdx, this.postRainTimer);
    this.rainbowArc.visible = rbAlpha > 0.02;
    this.rainbowMat.opacity = rbAlpha;

    // Hanging pier lantern wind sway + warm night volumetric light cone
    const sway = computeWindSwayAngle(this.t, this.wind, 0.4);
    this.lampPivot.rotation.z = sway;
    this.lampPivot.rotation.x = Math.cos(this.t * 1.45) * Math.abs(sway) * 0.45;
    this.kioskSign.rotation.x = computeWindSwayAngle(this.t, this.wind, 1.7) * 0.75;

    const starFade = Math.max(0, (night - 0.32) / 0.68);
    (this.stars.material as THREE.PointsMaterial).opacity = starFade * (storm ? 0 : 0.85);
    this.lamp.intensity = night * 3.2;
    this.lampM.visible = true;
    (this.lampM.material as THREE.MeshStandardMaterial).emissiveIntensity = night > 0.2 ? 2.1 : 0.12;
    this.lampHalo.material.opacity = night > 0.2 && profile.godRaysAllowed ? 0.42 + Math.sin(this.t * 4) * 0.05 : 0;
    this.lampRayCone.visible = this.save.godRays && rtOn && profile.godRaysAllowed && night > 0.18 && this.save.season !== 3;
    this.lampRayMat.opacity = night * (ptOn ? 0.19 : 0.13);
    this.shoreCabin.porchLight.intensity = night * 2.6;
    this.scWinMat.color.setHex(night > 0.25 ? 0xffcf77 : 0x3b4d5e);

    // Tent lantern glow
    this.tentLanternLight.intensity = (0.3 + night * 1.7) * (0.9 + Math.sin(this.t * 3.5) * 0.1);
    this.tentLanternHalo.material.opacity = 0.18 + night * 0.34;

    // Campfire & chimney smoke
    const fireStrength = 0.32 + night * 0.88;
    this.fireLight.intensity = fireStrength * (2.3 + Math.sin(this.t * 13) * 0.4);
    this.flameMesh.scale.set(1 + Math.sin(this.t * 11) * 0.15, 1 + Math.cos(this.t * 15) * 0.22, 1);
    (this.flameMesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
      1.9 + night * 0.45 + Math.sin(this.t * 17) * 0.15;
    this.fireHalo.material.opacity = 0.28 + night * 0.35;

    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      this.smokeT = 0.45;
      let puff: (typeof this.smokePuffs)[number] | undefined;
      for (let i = 0; i < this.smokePuffs.length; i++) {
        if (this.smokePuffs[i].life <= 0) {
          puff = this.smokePuffs[i];
          break;
        }
      }
      if (puff) {
        this._vTmp.copy(this.shoreCabin.chimneyTop).applyMatrix4(this.shoreCabin.group.matrixWorld);
        puff.s.position.copy(this._vTmp);
        puff.s.scale.setScalar(0.45);
        puff.s.visible = true;
        puff.life = puff.maxLife;
      }
    }
    for (const p of this.smokePuffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.s.visible = false;
        continue;
      }
      const k = 1 - p.life / p.maxLife;
      p.s.position.y += dt * 1.15;
      p.s.position.x += dt * this.windDir * (0.4 + this.wind);
      p.s.scale.setScalar(0.45 + k * 1.9);
      (p.s.material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI) * 0.24;
    }

    // Morning / evening mist over water
    const mistStrength = Math.exp(-Math.pow((this.hour - 6.2) / 1.4, 2)) + Math.exp(-Math.pow((this.hour - 20.5) / 1.5, 2)) * 0.7;
    for (const m of this.mistSprites) {
      m.s.position.x = m.baseX + Math.sin(this.t * 0.15 + m.ph) * 4;
      (m.s.material as THREE.SpriteMaterial).opacity = Math.min(0.2, mistStrength * 0.2) * (storm ? 0.4 : 1);
    }

    // Real Wave Buoyancy Physics + swaying bow lantern on moored boat (frozen flat in winter)
    const boatGrp = this.shoreBoat.group;
    const isWinterNow = this.save.season === 3;
    const boatSurf = isWinterNow
      ? { height: 0, slopeX: 0, slopeZ: 0, pitch: 0, roll: 0 }
      : waveSurfaceAt(boatGrp.position.x, boatGrp.position.z, this.t, this.wind);
    const dampRot = 1 - Math.exp(-6 * dt);
    boatGrp.position.y += (boatSurf.height + 0.04 - boatGrp.position.y) * dampRot;
    this.boatPitch += (boatSurf.pitch * 0.85 - this.boatPitch) * dampRot;
    this.boatRoll += (boatSurf.roll * 0.95 - this.boatRoll) * dampRot;
    boatGrp.rotation.x = this.boatPitch;
    boatGrp.rotation.z = this.boatRoll;
    this._boatPos2D.set(boatGrp.position.x, boatGrp.position.z);

    // Swaying Dredge-inspired bow lantern reacting to waves + wind
    const boatLanternActive = night > 0.18 || storm > 0;
    this.shoreBoat.lanternPivot.rotation.z = -this.boatRoll * 0.9 + sway * 1.15;
    this.shoreBoat.lanternPivot.rotation.x = -this.boatPitch * 0.9 + Math.sin(this.t * 2.1) * 0.05;
    this.shoreBoat.filamentMat.emissiveIntensity = boatLanternActive ? 1.85 : 0.12;
    this.shoreBoat.bowLight.intensity = boatLanternActive ? (0.8 + night * 1.85) : 0;
    this.shoreBoat.bowHalo.material.opacity = boatLanternActive && profile.godRaysAllowed ? (0.28 + night * 0.34) : 0;

    this.vane.rotation.y = Math.sin(this.t * 0.7) * 0.25 + (this.windDir > 0 ? 0 : Math.PI);

    for (const n of this.npcs) {
      if (n.withBoat) {
        const surf = isWinterNow
          ? { height: 0, pitch: 0, roll: 0 }
          : waveSurfaceAt(n.g.position.x, n.g.position.z, this.t, this.wind);
        n.g.position.y = surf.height + n.baseY;
        n.g.rotation.x = surf.pitch * 0.78;
        n.g.rotation.z = surf.roll * 0.88;
        if (n.lantern) n.lantern.visible = night > 0.25;
      }
      n.arm.rotation.x = Math.sin(this.t * 0.9 + n.phase) * 0.14;
    }

    if (!isWinterNow) {
      this.farBoat.position.x += 2.2 * dt;
      if (this.farBoat.position.x > 95) this.farBoat.position.x = -95;
      const fbSurf = waveSurfaceAt(this.farBoat.position.x, this.farBoat.position.z, this.t, this.wind);
      this.farBoat.position.y = fbSurf.height + 0.05;
      this.farBoat.rotation.x = fbSurf.pitch * 0.6;
      this.farBoat.rotation.z = fbSurf.roll * 0.75;
      this.farBoatWakeT -= dt;
      if (this.farBoatWakeT <= 0) {
        this.farBoatWakeT = 0.65;
        this.ripple(this.farBoat.position.x - 1.7, this.farBoat.position.z, 1.35, 1.4);
      }
    }
    this.farBoatLight.visible = !isWinterNow && night > 0.3;

    this.hotspotTimer -= dt;
    if (this.hotspotTimer <= 0) this.moveHotspot();
    this.hotspot.visible = this.save.season !== 3;
    this.hotspot.position.y = waveHeightAt(this.hotspot.position.x, this.hotspot.position.z, this.t, this.wind) + 0.04;
    this.hsRing.scale.setScalar(0.85 + Math.sin(this.t * 3) * 0.15);
    this.hotspot.rotation.y += dt * 1.2;

    if (night > 0.6) {
      this.shootT -= dt;
      if (this.shootT <= 0) {
        this.shootT = 14 + Math.random() * 18;
        this.shootActive = 0.9;
        this.shootStar.position.set((Math.random() - 0.5) * 120, 65 + Math.random() * 35, -160);
        this.shootStar.rotation.z = -0.45;
      }
    }
    if (this.shootActive > 0) {
      this.shootActive -= dt;
      this.shootStar.position.x += 65 * dt;
      this.shootStar.position.y -= 28 * dt;
      (this.shootStar.material as THREE.MeshBasicMaterial).opacity = Math.min(1, this.shootActive * 2);
    } else {
      (this.shootStar.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    this.causticsTex.offset.x += dt * 0.04;
    this.causticsTex.offset.y += dt * 0.03;
    (this.causticsPlane.material as THREE.MeshBasicMaterial).opacity =
      rtOn && this.save.season !== 3 && day > 0.08 ? (ptOn ? 0.26 * day : 0.18 * day) : 0;

    this.water.updateUniforms({
      time: this.t,
      wind: this.wind,
      windDir: this.windDir,
      rtEnabled: rtOn,
      ptEnabled: ptOn,
      linearOutput: this.isComposerActive(),
      detail: profile.waterDetail,
      waterColor: this._cWater,
      deepColor: this._cDeep,
      skyHorizon: this._cSkyHorizon,
      skyZenith: this._cSkyZenith,
      sunDir: this._sunDir,
      sunColor: this._cSun,
      sunIntensity: day * (storm ? 0.35 : 1),
      moonDir: this._moonDir,
      moonIntensity: night * (storm ? 0.15 : 0.72),
      boatPos: this._boatPos2D,
      farBoatWake: this._farBoatWake.set(
        this.farBoat.position.x,
        this.farBoat.position.z,
        1,
        this.save.season === 3 ? 0 : 0.92
      ),
      bobberPos: this._bobberPosU,
      lineEntry: this._lineEntryU,
      cloudCoverage: storm ? 0.55 : 0.24,
      fogColor: this._cSkyHorizon,
      fogDensity,
      isWinter: this.save.season === 3,
    });

    if (this.xmasGrp.visible) {
      for (const b of this.garlandBulbs) {
        const pulse = 0.55 + 0.45 * Math.sin(this.t * 4 + b.idx);
        (b.m.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5 + pulse * 1.4;
      }
      this.xmasLight.intensity = 2.1 + Math.sin(this.t * 3) * 0.45;
    }

    if (this.autumnDockGrp.visible) {
      for (let i = 0; i < this.autumnPumpkins.length; i++) {
        this.autumnPumpkins[i].light.intensity = (0.45 + night * 1.15) * (0.85 + Math.sin(this.t * 8 + i) * 0.15);
      }
    }

    if (this.seasonPetals.visible) {
      const pn = this.seasonPetalsVel.length;
      for (let i = 0; i < pn; i++) {
        const v = this.seasonPetalsVel[i];
        this.seasonPetalsPos[i * 3] += (v.vx * this.windDir + Math.sin(this.t * 1.5 + v.ph) * 0.35) * dt;
        this.seasonPetalsPos[i * 3 + 1] -= v.vy * dt;
        if (this.seasonPetalsPos[i * 3 + 1] < 0.08) {
          this.seasonPetalsPos[i * 3] = (Math.random() - 0.5) * 32;
          this.seasonPetalsPos[i * 3 + 1] = 8 + Math.random() * 5;
          this.seasonPetalsPos[i * 3 + 2] = 2 - Math.random() * 24;
        }
      }
      this.seasonPetals.geometry.attributes.position.needsUpdate = true;
    }

    for (const l of this.leaves) {
      l.position.x += this.wind * 0.45 * this.windDir * dt;
      if (Math.abs(l.position.x) > 25) l.position.x *= -0.95;
      const leafSurf = waveSurfaceAt(l.position.x, l.position.z, this.t, this.wind);
      l.position.y = leafSurf.height + 0.03;
      l.rotation.x = leafSurf.pitch * 0.85;
      l.rotation.z = leafSurf.roll * 0.85;
    }

    for (const df of this.dragonflies) {
      df.g.visible = day > 0.3 && this.weatherIdx < 2 && this.save.season < 3;
      if (df.g.visible) {
        df.g.position.x = df.base.x + Math.sin(this.t * 1.6 + df.ph) * 1.4;
        df.g.position.y = df.base.y + Math.sin(this.t * 4.2 + df.ph) * 0.14;
        df.g.position.z = df.base.z + Math.cos(this.t * 1.3 + df.ph) * 1.1;
      }
    }

    // Living World: Mallard duck family, drifting bottle, lily-pad frogs, daytime butterflies & night moths
    if (this.save.season !== 3) {
      for (const d of this.ducks) {
        d.g.visible = true;
        const ang = this.t * d.speed + d.phase - d.offsetLag;
        const dx = d.cx + Math.cos(ang) * d.radiusX;
        const dz = d.cz + Math.sin(ang * 2) * d.radiusZ * 0.65;
        const nx = -Math.sin(ang) * d.radiusX;
        const nz = Math.cos(ang * 2) * 2 * d.radiusZ * 0.65;
        const dSurf = waveSurfaceAt(dx, dz, this.t, this.wind);
        d.g.position.set(dx, dSurf.height + 0.025, dz);
        d.g.rotation.y = Math.atan2(nx, nz);
        d.g.rotation.x = dSurf.pitch * 0.65;
        d.g.rotation.z = dSurf.roll * 0.65;
        d.wakeT -= dt;
        if (d.wakeT <= 0) {
          d.wakeT = d.offsetLag === 0 ? 0.62 : 1.05;
          this.ripple(dx, dz, d.offsetLag === 0 ? 0.85 : 0.48, 1.0);
        }
      }

      const bSurf = waveSurfaceAt(this.driftBottle.position.x, this.driftBottle.position.z, this.t, this.wind);
      this.driftBottle.position.y = bSurf.height + 0.015;
      this.driftBottle.rotation.z = bSurf.roll * 0.8 + Math.sin(this.t * 1.1) * 0.08;
      this.driftBottle.rotation.y += dt * 0.14;

      for (const fr of this.frogs) {
        fr.g.visible = true;
        if (fr.hopT > 0) {
          fr.hopT = Math.max(0, fr.hopT - dt / 0.55);
          const k = 1 - fr.hopT;
          const hx = fr.home.x + Math.sin(k * Math.PI) * fr.dirX * 0.45;
          const hz = fr.home.z + Math.sin(k * Math.PI) * fr.dirZ * 0.45;
          const hSurf = waveSurfaceAt(hx, hz, this.t, this.wind);
          fr.g.position.set(hx, hSurf.height + 0.04 + Math.sin(k * Math.PI) * 0.28, hz);
          fr.g.rotation.y = Math.atan2(fr.dirX, fr.dirZ);
          if (fr.hopT <= 0) {
            this.ripple(fr.home.x, fr.home.z, 0.55, 0.75);
          }
        } else {
          const fSurf = waveSurfaceAt(fr.home.x, fr.home.z, this.t, this.wind);
          fr.g.position.set(fr.home.x, fSurf.height + 0.03, fr.home.z);
          fr.cooldown -= dt;
          if (fr.cooldown <= 0) {
            fr.hopT = 1;
            fr.cooldown = 3.2 + Math.random() * 5.2;
            const ang = Math.random() * Math.PI * 2;
            fr.dirX = Math.cos(ang);
            fr.dirZ = Math.sin(ang);
          }
        }
      }
    }

    for (const bf of this.butterflies) {
      bf.g.visible = day > 0.25 && this.weatherIdx < 2 && this.save.season < 3;
      if (bf.g.visible) {
        bf.g.position.x = bf.base.x + Math.sin(this.t * 1.3 + bf.ph) * 0.85;
        bf.g.position.y = bf.base.y + Math.sin(this.t * 2.6 + bf.ph) * 0.24;
        bf.g.position.z = bf.base.z + Math.cos(this.t * 1.1 + bf.ph) * 0.75;
        bf.g.rotation.y = Math.sin(this.t * 0.8 + bf.ph) * 1.4;
        const flap = Math.sin(this.t * 22 + bf.ph) * 0.75;
        bf.lw.rotation.z = flap;
        bf.rw.rotation.z = -flap;
      }
    }

    const showMoths = night > 0.25 && this.weatherIdx < 2 && this.save.season < 3;
    if (showMoths) {
      this.lampPivot.getWorldPosition(this._vTmp);
      for (const mt of this.lampMoths) {
        mt.m.visible = true;
        const a = this.t * mt.spd + mt.ph;
        mt.m.position.set(
          this._vTmp.x + Math.cos(a) * mt.r,
          this._vTmp.y - 0.14 + Math.sin(a * 1.8) * 0.08 + mt.yOff,
          this._vTmp.z + Math.sin(a) * mt.r
        );
        mt.m.rotation.y = -a;
      }
    } else {
      for (const mt of this.lampMoths) mt.m.visible = false;
    }

    for (let i = 0; i < 50; i++) {
      const f = this.fliesBase[i];
      this.fliesPos[i * 3] = f[0] + Math.sin(this.t * 0.7 + f[3]) * 1.2;
      this.fliesPos[i * 3 + 1] = f[1] + Math.sin(this.t * 1.3 + f[3] * 2) * 0.4;
      this.fliesPos[i * 3 + 2] = f[2] + Math.cos(this.t * 0.5 + f[3]) * 1.2;
    }
    this.flies.geometry.attributes.position.needsUpdate = true;
    const fliesFade = Math.max(0, (night - 0.4) / 0.6);
    (this.flies.material as THREE.PointsMaterial).opacity = this.save.season > 1 ? 0 : fliesFade;

    this.rainPoints.visible = this.weatherIdx >= 2;
    if (this.rainPoints.visible) {
      const rainWind = this.windDir * this.wind * (this.save.season === 3 ? 2.4 : 4.2);
      for (let i = 0; i < 1800; i++) {
        this.rainPos[i * 3 + 1] -= (this.save.season === 3 ? 10 : 28) * dt;
        this.rainPos[i * 3] +=
          (Math.sin(this.t * 2 + i) * (this.save.season === 3 ? 0.8 : 0.35) + rainWind) * dt;
        if (this.rainPos[i * 3 + 1] < 0) this.rainPos[i * 3 + 1] = 30;
      }
      this.rainPoints.geometry.attributes.position.needsUpdate = true;
      this.rainPoints.position.set(this.cam.position.x, 0, this.cam.position.z);
      this.ripT -= dt;
      if (this.ripT < 0 && this.save.season !== 3) {
        this.ripT = 0.035;
        this.ripple((Math.random() - 0.5) * 30, -3 - Math.random() * 25, 0.5, 0.7);
      }
      if (this.weatherIdx === 3 && Math.random() < 0.004) {
        this.flash = 1;
        window.clearTimeout(this.thunderTimerId);
        this.thunderTimerId = window.setTimeout(() => {
          if (!this.disposed) soundEngine.noise(1.2, 150, 0.45);
        }, 380);
      }
    }

    if (this.weatherIdx < 2 && day > 0.15) {
      this.birdT -= dt;
      if (this.birdT < 0) {
        soundEngine.birdChirp();
        this.birdT = 2.8 + Math.random() * 5;
      }
    }
    if (night > 0.45) {
      this.nightSoundT -= dt;
      if (this.nightSoundT <= 0) {
        if (Math.random() < 0.55) soundEngine.owlHoot();
        else soundEngine.wolfHowl();
        this.nightSoundT = 11 + Math.random() * 14;
      }
    }
    if ((this.hour > 18 || this.hour < 6) && this.save.season < 3) {
      this.frogT -= dt;
      if (this.frogT <= 0) {
        soundEngine.frogCroak();
        this.frogT = 7 + Math.random() * 9;
      }
    }

    for (const fl of this.flocks) {
      fl.g.position.x += fl.spd * dt;
      if (fl.g.position.x > 58) fl.g.position.x = -58;
      const glideWave = Math.sin(this.t * 0.48 + fl.glideOffset);
      const gliding = glideWave > 0.62;
      for (const b of fl.birds) {
        animateFlyingBirdRig(b.rig, this.t, b.ph, gliding, 7.6);
        b.rig.group.position.y = b.baseY + Math.sin(this.t * 1.4 + b.ph) * 0.12;
      }
    }

    if (this.save.season !== 3) {
      this.jfTimer -= dt;
      if (this.jfTimer <= 0) {
        this.jfTimer = 10 + Math.random() * 12;
        this.jfLife = 0.85;
        this.jfX = (Math.random() - 0.5) * 34;
        this.jfZ = -14 - Math.random() * 20;
        this.jumpFish.visible = true;
        this.spawnSplash(this.jfX, this.jfZ, 8, 0.7);
        this.ripple(this.jfX, this.jfZ, 1.4, 1.1);
      }
      if (this.jfLife > 0) {
        this.jfLife -= dt;
        const k = 1 - this.jfLife / 0.85;
        this.jumpFish.position.set(this.jfX + k * 1.5, Math.sin(k * Math.PI) * 1.6, this.jfZ);
        this.jumpFish.rotation.z = (0.5 - k) * 1.8;
        if (this.jfLife <= 0) {
          this.jumpFish.visible = false;
          this.spawnSplash(this.jfX + 1.5, this.jfZ, 10, 0.8);
          this.ripple(this.jfX + 1.5, this.jfZ, 1.5, 1.2);
        }
      }
    }

    if (this.gullT > 0) {
      this.gullT -= dt;
      this.gull.visible = true;
      this.gull.rotation.y = Math.PI * 0.45 + Math.sin(this.t * 2) * 0.35;
      animateFlyingBirdRig(this.gullRig, this.t, 0, false, 6.2);
      if (this.gullT <= 0) this.gull.visible = false;
    }

    if (this.mosqTimer > 0) {
      this.mosqTimer -= dt;
    }

    const fishFleeMul = 1 + this.shoreFleeBoost * 2.2;
    for (const f of this.shoreFish) {
      f.g.position.x = Math.sin(this.t * f.speed * fishFleeMul + f.phase) * 5.5;
      f.g.position.z = f.baseZ + Math.cos(this.t * f.speed * 0.7 * fishFleeMul + f.phase) * 0.7 - (this.shoreFleeBoost > 0 ? 1.5 : 0);
      f.g.rotation.y = Math.cos(this.t * f.speed * fishFleeMul + f.phase) > 0 ? Math.PI : 0;
      f.g.position.y = -0.18 + Math.sin(this.t * 3 + f.phase) * 0.025;
    }

    for (const m of this.rips) {
      if (!m.visible) continue;
      const u = m.userData as { l: number; L: number; s: number };
      u.l -= dt;
      if (u.l <= 0) {
        m.visible = false;
        continue;
      }
      const k = 1 - u.l / u.L;
      m.scale.setScalar(0.2 + k * u.s * 2);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.6;
    }

    if (this.locBayGrp.visible) {
      this.bayBeacon.rotation.y += dt * 0.65;
    }
    if (this.horizonVillage) {
      this.horizonVillage.lighthouseBeacon.rotation.y += dt * 0.52;
      this.horizonVillage.windowMat.emissiveIntensity = night > 0.15 ? 0.35 + night * 1.45 : 0.08;
      this.horizonVillage.beamMat.opacity = night > 0.2 ? 0.22 : 0.04;
    }
    if (this.locFjordGrp.visible) {
      for (const b of this.fjordIcebergs) {
        if (this.save.season === 3) {
          b.m.position.y = b.baseY;
          b.m.rotation.x = 0;
          b.m.rotation.z = 0;
        } else {
          const surf = waveSurfaceAt(b.m.position.x, b.m.position.z, this.t, this.wind);
          b.m.position.y = b.baseY + surf.height * 0.55 + Math.sin(this.t * 0.9 + b.ph) * 0.06;
          b.m.rotation.x = surf.pitch * 0.35;
          b.m.rotation.z = surf.roll * 0.35;
        }
      }
      this.fjordAuroraMat.opacity = night > 0.15 ? (0.14 + night * 0.24) * (0.8 + Math.sin(this.t * 1.1) * 0.2) : 0.04;
    }

    if (this.chumBoost > 0) this.chumBoost = Math.max(0, this.chumBoost - dt);

    // Title screen unobstructed pier panorama (forward of lampArm at z=2.1 so nothing clips frame)
    if (this.screen === 'title') {
      const targetYaw = Math.sin(this.t * 0.2) * 0.3;
      const targetCamX = Math.sin(this.t * 0.16) * 0.55;
      this.cam.position.x = THREE.MathUtils.damp(this.cam.position.x, targetCamX, 3, dt);
      this.cam.position.y = THREE.MathUtils.damp(this.cam.position.y, 2.08, 3, dt);
      this.cam.position.z = THREE.MathUtils.damp(this.cam.position.z, 1.45, 3, dt);
      this.cam.rotation.set(-0.1, targetYaw, 0);
      this.rodRig.pivot.visible = false;
      this.playerRig.group.visible = false;
      this.nearInteractable = null;
      return;
    }

    // Smooth exponential camera rotation damping to eliminate pointer/touch micro-stutter
    const rotDamp = 1 - Math.exp(-24 * dt);
    this.yaw += (this.targetYaw - this.yaw) * rotDamp;
    this.playerPitch += (this.targetPlayerPitch - this.playerPitch) * rotDamp;
    if (this.camRotatingTimer > 0) {
      this.camRotatingTimer = Math.max(0, this.camRotatingTimer - dt);
    }

    // Outdoor free-roaming on pier, shoreline boardwalk & shore swimming/diving (enabled in idle phase)
    const speedTiredMul = this.tiredDebuff ? 0.72 : 1;
    if (this.phase === 'idle') {
      if (this.isSwimming && this.save.season === 3) {
        this.isSwimming = false;
        this.isDiving = false;
        this.diveInput = false;
        this.diveDepth = 0;
      }

      const hasInput = Math.abs(this.moveX) > 0.02 || Math.abs(this.moveY) > 0.02;
      if (this.isSwimming) {
        const swimSpeed = (this.moveSprint ? 3.9 : 2.35) * speedTiredMul;
        if (hasInput) {
          const fwdX = -Math.sin(this.yaw);
          const fwdZ = -Math.cos(this.yaw);
          const rightX = Math.cos(this.yaw);
          const rightZ = -Math.sin(this.yaw);
          const vx = fwdX * this.moveY + rightX * this.moveX;
          const vz = fwdZ * this.moveY + rightZ * this.moveX;
          const len = Math.max(1, Math.hypot(vx, vz));
          const clamped = clampSwimPosition(
            this.playerPos.x + (vx / len) * swimSpeed * dt,
            this.playerPos.z + (vz / len) * swimSpeed * dt
          );
          this.playerPos.x = clamped.x;
          this.playerPos.z = clamped.z;
          this.playerSpeed = swimSpeed;
          this.walkPhase += dt * (this.moveSprint ? 10 : 6.5);
          if (clamped.exitedWater && !this.diveInput) {
            this.isSwimming = false;
            this.isDiving = false;
            this.diveDepth = 0;
            const dry = clampOutdoorPosition(clamped.x, 8.2);
            this.playerPos.set(dry.x, outdoorGroundHeight(dry.x, dry.z), dry.z);
            this.toast('🏖️ Вы вышли на берег', 1300);
          }
        } else {
          this.playerSpeed = 0;
        }

        const wantDive = this.diveInput && this.oxygen > 2;
        if (this.diveInput && this.oxygen <= 2) {
          this.diveInput = false;
          this.toast('🫧 Кислород на исходе — всплываем!', 1600);
        }
        const targetDive = wantDive ? 2.05 : 0;
        this.diveDepth = THREE.MathUtils.damp(this.diveDepth, targetDive, 5.2, dt);
        this.isDiving = this.diveDepth > 0.38;
        if (this.isDiving) {
          this.oxygen = Math.max(0, this.oxygen - dt * 6.8);
        } else {
          this.oxygen = Math.min(100, this.oxygen + dt * 20);
        }
        const wSurf = waveHeightAt(this.playerPos.x, this.playerPos.z, this.t, this.wind);
        this.playerPos.y = wSurf - 0.88 - this.diveDepth;
        this.isOnPier = false;

        this.swimSplashCd -= dt;
        if (this.swimSplashCd <= 0 && (this.playerSpeed > 0.1 || this.isDiving)) {
          this.swimSplashCd = this.moveSprint ? 0.34 : 0.62;
          if (!this.isDiving) {
            this.ripple(this.playerPos.x, this.playerPos.z, 1.05, 0.9);
            this.spawnSplash(this.playerPos.x, this.playerPos.z, 4, 0.45);
          }
        }
        this.nearInteractable = null;
      } else {
        if (hasInput) {
          const speed = (this.moveSprint ? 5.15 : 2.95) * speedTiredMul;
          const fwdX = -Math.sin(this.yaw);
          const fwdZ = -Math.cos(this.yaw);
          const rightX = Math.cos(this.yaw);
          const rightZ = -Math.sin(this.yaw);
          const vx = fwdX * this.moveY + rightX * this.moveX;
          const vz = fwdZ * this.moveY + rightZ * this.moveX;
          const len = Math.max(1, Math.hypot(vx, vz));
          let nextX = this.playerPos.x + (vx / len) * speed * dt;
          let nextZ = this.playerPos.z + (vz / len) * speed * dt;
          if (this.playerPos.z >= 7.85 && Math.abs(nextX) > 1.75 && nextZ < 7.85) {
            if (this.save.season !== 3) {
              this.isSwimming = true;
              this.oxygen = 100;
              this.playerPos.set(nextX, -0.88, Math.min(7.55, nextZ));
              this.isOnPier = false;
              this.spawnSplash(nextX, 7.45, 9, 0.7);
              this.ripple(nextX, 7.45, 1.4, 1.0);
              soundEngine.splash(0.75);
              this.toast('🏊 Вход в воду · [Space / C] Нырять', 1800);
            } else {
              nextZ = 7.85;
            }
          } else if (this.playerPos.z >= 7.85 && Math.abs(nextX) > 1.24 && nextZ < 7.85) {
            nextZ = 7.85;
          }
          if (!this.isSwimming) {
            const clamped = clampOutdoorPosition(nextX, nextZ);
            const gy = outdoorGroundHeight(clamped.x, clamped.z);
            this.playerPos.set(clamped.x, gy, clamped.z);
            this.isOnPier = clamped.onPier;
            this.playerSpeed = speed;
            this.walkPhase += dt * (this.moveSprint ? 14.5 : 8.2) * speedTiredMul;
          }
        } else {
          this.playerSpeed = 0;
        }
        this.nearInteractable = findNearestInteractable(
          false,
          this.playerPos.x,
          this.playerPos.z,
          this.save.house.items
        );
      }
    } else {
      this.playerSpeed = 0;
      this.nearInteractable = null;
    }

    this.bubblePoints.visible = this.isDiving && !this.inShop && !this.inHouse;
    if (this.bubblePoints.visible) {
      const bn = this.bubblePos.length / 3;
      for (let i = 0; i < bn; i++) {
        this.bubblePos[i * 3 + 1] += dt * (0.65 + (i % 4) * 0.18);
        if (this.bubblePos[i * 3 + 1] > -0.15) {
          this.bubblePos[i * 3] = this.playerPos.x + (Math.random() - 0.5) * 7;
          this.bubblePos[i * 3 + 1] = -3.1;
          this.bubblePos[i * 3 + 2] = this.playerPos.z + (Math.random() - 0.5) * 7;
        }
      }
      this.bubblePoints.geometry.attributes.position.needsUpdate = true;
    }

    const isThird = this.save.cameraView === 'third';
    this.rodRig.pivot.visible = !isThird && !this.isSwimming;
    this.playerRig.group.visible = isThird;

    if (isThird) {
      this.playerRig.group.position.copy(this.playerPos);
      this.playerRig.group.rotation.y = this.yaw;
      const targetX = this.playerPos.x + Math.sin(this.yaw) * 3.1;
      const targetY = this.playerPos.y + (this.isSwimming ? 1.55 : 2.02) - Math.sin(this.playerPitch) * 1.25;
      const targetZ = this.playerPos.z + Math.cos(this.yaw) * 3.1;
      const dampK = 1 - Math.exp(-9.5 * dt);
      this.cam3rdSmooth.x += (targetX - this.cam3rdSmooth.x) * dampK;
      this.cam3rdSmooth.y += (targetY - this.cam3rdSmooth.y) * dampK;
      this.cam3rdSmooth.z += (targetZ - this.cam3rdSmooth.z) * dampK;
      this.cam.position.copy(this.cam3rdSmooth);
      this.cam.lookAt(
        this.playerPos.x - Math.sin(this.yaw) * 1.5,
        this.playerPos.y + (this.isSwimming ? 0.65 : 1.38) + Math.sin(this.playerPitch) * 1.0,
        this.playerPos.z - Math.cos(this.yaw) * 1.5
      );
    } else {
      const targetEyeY = this.playerPos.y + (this.isSwimming ? 1.2 : 1.52);
      const dampK = 1 - Math.exp(-12 * dt);
      this.cam.position.x += (this.playerPos.x - this.cam.position.x) * dampK;
      this.cam.position.y += (targetEyeY - this.cam.position.y) * dampK;
      this.cam.position.z += (this.playerPos.z - this.cam.position.z) * dampK;
      this.cam.rotation.set(this.playerPitch, this.yaw, 0);
    }

    // Living Cinematic Camera: subtle breathing / pier micro-sway, sprint footsteps bobbing, critical tension vibration, fatigue woozy sway & FOV
    this.camShake = Math.max(0, this.camShake - dt * 2.4);
    if (this.phase === 'fight' && this.tension > 0.72) {
      const critShake = (this.tension - 0.7) * 1.35;
      this.camShake = Math.max(this.camShake, critShake);
    }
    const breathSway = Math.sin(this.t * 1.35) * 0.008;
    const walkBobY =
      this.playerSpeed > 0 && !this.isSwimming
        ? Math.abs(Math.sin(this.walkPhase)) * (this.moveSprint ? 0.048 : 0.02)
        : 0;
    const walkBobRoll =
      this.playerSpeed > 0 && !this.isSwimming
        ? Math.sin(this.walkPhase) * (this.moveSprint ? 0.016 : 0.006)
        : 0;
    const fatigueSway = this.tiredDebuff ? Math.sin(this.t * 1.65) * 0.018 : 0;
    const rollSway = Math.sin(this.t * 0.95) * 0.0038 + Math.cos(this.t * 1.7) * 0.0022 + fatigueSway;
    const shakeSq = this.camShake * this.camShake;
    const sx = (Math.sin(this.t * 47.0) + Math.cos(this.t * 31.0)) * 0.032 * shakeSq;
    const sy = (Math.cos(this.t * 53.0) + Math.sin(this.t * 23.0)) * 0.028 * shakeSq;
    if (!isThird) {
      this.cam.position.y += breathSway + walkBobY + sy;
      this.cam.position.x += sx;
      this.cam.rotation.z += rollSway + walkBobRoll + sx * 0.85;
    } else if (shakeSq > 0.0005) {
      this.cam.position.x += sx * 0.8;
      this.cam.position.y += sy * 0.8;
    }

    let targetFov = 58;
    if (this.phase === 'charge') {
      targetFov = 58 - this.castPower * 3.5;
    } else if (this.phase === 'fly') {
      targetFov = 61.5;
    } else if (this.phase === 'fight') {
      targetFov = 58 + Math.max(0, this.tension - 0.42) * 9.5 + (this.fightJumpT > 0 ? 3.2 : 0);
    } else if (this.phase === 'idle' && this.moveSprint && this.playerSpeed > 0) {
      targetFov = 62.0;
    }
    this.camFov = THREE.MathUtils.damp(this.camFov, targetFov, 7, dt);
    if (Math.abs(this.cam.fov - this.camFov) > 0.04) {
      this.cam.fov = this.camFov;
      this.cam.updateProjectionMatrix();
    }

    let bend = -1.14;
    let rodFlex = 0;
    let rodTipSideFlex = 0;

    if (this.phase === 'charge') {
      this.castPower += this.castDir * dt * 1.1;
      if (this.castPower > 1) {
        this.castPower = 1;
        this.castDir = -1;
      }
      if (this.castPower < 0) {
        this.castPower = 0;
        this.castDir = 1;
      }
      bend = -1.14 + this.castPower * 0.42;
      rodFlex = -this.castPower * 0.06;

      // Show cast aim ring on water (or inside the ice hole in winter)
      const previewDist = computeCastDistance(this.castPower, this.save.rod);
      this.castPreviewDist = previewDist;
      const drift = computeWindDrift(previewDist, this.windDir, this.wind + loc.wb);
      let ax = this.playerPos.x - Math.sin(this.yaw) * previewDist + Math.cos(this.yaw) * drift;
      let az = this.playerPos.z - Math.cos(this.yaw) * previewDist - Math.sin(this.yaw) * drift;
      if (this.save.season === 3) {
        const angleOffset = Math.sin(this.yaw) * 0.6;
        const holeRad = 0.25 + this.castPower * 1.65;
        ax = -Math.sin(angleOffset) * holeRad;
        az = -7.5 - Math.cos(angleOffset) * holeRad * 0.75;
      }
      const aimSurf =
        this.save.season === 3
          ? { height: 0, pitch: 0, roll: 0 }
          : waveSurfaceAt(ax, az, this.t, this.wind);
      this.aimRing.visible = true;
      this.aimRing.position.set(ax, aimSurf.height + 0.06, az);
      this.aimRing.rotation.x = aimSurf.pitch;
      this.aimRing.rotation.z = aimSurf.roll;
      const nearSpot =
        this.save.season !== 3 &&
        Math.hypot(ax - this.hotspot.position.x, az - this.hotspot.position.z) < 2.8;
      (this.aimRing.material as THREE.MeshBasicMaterial).color.setHex(nearSpot ? 0x69ffa0 : 0x8ff4ff);
      this.aimRing.scale.setScalar(nearSpot ? 1.25 + Math.sin(this.t * 8) * 0.1 : 1);
    }

    if (this.phase === 'fly') {
      this.castT += dt / 0.9;
      const k = Math.min(1, this.castT);
      this.bob.position.lerpVectors(this._vStart, this._vTarget, k);
      this.bob.position.y += Math.sin(k * Math.PI) * (3 + this.castPower * 5);
      bend = -1.14 - 0.22 * (1 - k);
      if (k >= 1) {
        this.inHotspot =
          this.save.season !== 3 &&
          Math.hypot(this._vTarget.x - this.hotspot.position.x, this._vTarget.z - this.hotspot.position.z) < 2.8;
        const surf =
          this.save.season === 3
            ? { height: 0, pitch: 0, roll: 0 }
            : waveSurfaceAt(this._vTarget.x, this._vTarget.z, this.t, this.wind);
        this.bobY = surf.height - 0.18;
        this.bobVelY = -2.2;
        this.ripple(this._vTarget.x, this._vTarget.z, 2.2, 1.4);
        this.spawnSplash(this._vTarget.x, this._vTarget.z, 10, 0.9);
        soundEngine.splash(0.95);
        // Loud splash adds minor noise
        this.noiseLevel = addShoreNoise(this.noiseLevel, 0.14);
        const houseBonuses = computeHouseBonuses(this.save.house);
        const speedMul =
          (1 + this.save.bait * 0.4) *
          (this.weatherIdx >= 2 ? 1.25 : 1) *
          (this.chumBoost > 0 ? 1.45 : 1) *
          (this.inHotspot ? 1.65 : 1) *
          houseBonuses.biteSpeedBoost;
        this.biteT = (2.8 + Math.random() * 5.8) / speedMul;
        this.isLoot = Math.random() < 0.08;
        const weights = computeFishWeights({
          locIdx: this.save.loc,
          seasonIdx: this.save.season,
          rodTier: this.save.rod,
          dist: this.castDist,
          hour: this.hour,
          weatherIdx: this.weatherIdx,
          chumBoost: this.chumBoost,
          chumKind: this.save.activeChum || 'chum',
          boatTier: this.save.boat || 0,
          inHotspot: this.inHotspot,
        });
        this.fishIdx = pickSpeciesIndex(weights);
        const sp = SPECIES[this.fishIdx];
        this.fishWeight =
          sp.w[0] + (sp.w[1] - sp.w[0]) * Math.pow(Math.random(), this.inHotspot ? 1.4 : 2.3);
        if (this.inHotspot) this.toast('🫧 Отлично! Заброс прямо в косяк рыб!', 1900);
        this.updateRadar();
        this.phase = 'wait';
      }
    }

    if (this.phase === 'wait' || this.phase === 'nibble' || this.phase === 'bite') {
      // Wind-driven subtle surface drift while waiting (disabled on calm ice-hole water)
      if (this.phase === 'wait' && this.save.season !== 3) {
        this._vTarget.x += this.windDir * this.wind * 0.08 * dt;
        this.clampTargetClearOfBoat(this._vTarget);
      }
      const surf =
        this.save.season === 3
          ? { height: 0, pitch: 0, roll: 0 }
          : waveSurfaceAt(this._vTarget.x, this._vTarget.z, this.t, this.wind);
      let targetBobY = surf.height + 0.06;

      if (this.phase === 'wait') {
        if (this.twitchAnimT > 0) {
          bend = -1.14 - Math.sin((this.twitchAnimT / 0.36) * Math.PI) * 0.28;
        }
        this.biteT -= dt;
        if (this.biteT < 1.8 && Math.random() < dt * 3) this.ripple(this._vTarget.x, this._vTarget.z, 0.7, 0.8);
        if (this.biteT <= 0) {
          this.nibbleT = 1.0 + Math.random() * 1.1;
          this.bobVelY = -1.4;
          soundEngine.nibbleTap();
          this.ripple(this._vTarget.x, this._vTarget.z, 0.9, 0.7);
          this.phase = 'nibble';
        }
      } else if (this.phase === 'nibble') {
        targetBobY -= 0.07 + Math.abs(Math.sin(this.t * 14)) * 0.06;
        this.rodRig.bellGroup.rotation.z = Math.sin(this.t * 28) * 0.2;
        if (Math.random() < dt * 4) this.ripple(this._vTarget.x, this._vTarget.z, 0.8, 0.6);
        this.nibbleT -= dt;
        if (this.nibbleT <= 0) {
          this.biteWin = 2.2;
          this.bobVelY = -3.0;
          soundEngine.biteBell();
          this.spawnSplash(this._vTarget.x, this._vTarget.z, 7, 0.7);
          this.phase = 'bite';
        }
      } else {
        targetBobY -= 0.25 + Math.sin(this.t * 32) * 0.05;
        this.rodRig.bellGroup.rotation.z = Math.sin(this.t * 40) * 0.42;
        if (Math.random() < dt * 8) this.ripple(this._vTarget.x, this._vTarget.z, 1.1, 0.7);
        this.biteWin -= dt;
        if (this.biteWin <= 0) this.lost('Рыба ушла…');
      }

      const buoy = stepBuoyancy(this.bobY, this.bobVelY, targetBobY, 55, 7.2, dt);
      this.bobY = buoy.pos;
      this.bobVelY = buoy.vel;
      this.bob.position.set(this._vTarget.x, this.bobY, this._vTarget.z);
      this.bob.rotation.x = surf.pitch * 0.9;
      this.bob.rotation.z = surf.roll * 0.9;
    } else {
      this.rodRig.bellGroup.rotation.z = 0;
    }

    let lineTargetWorld: THREE.Vector3 | null = null;
    let lineSag = 0;
    let lineVib = 0;
    let lineBow = 0;

    if (this.phase === 'fight') {
      this.save.energy = Math.max(0, this.save.energy - dt * 0.5);
      this.save.thirst = Math.max(0, this.save.thirst - dt * 0.4);
      this.save.hunger = Math.max(0, this.save.hunger - dt * 0.28);

      // Gentle return toward center when player isn't actively steering
      this.rodLean += (0 - this.rodLean) * Math.min(1, dt * 1.15);

      // Fatigue rhythm: surges shorten as fish tires, rest windows become longer
      this.pullT -= dt;
      if (this.pullT <= 0) {
        this.pull = !this.pull;
        const fatigueRatio = 0.45 + 0.55 * this.fishStamina;
        this.pullT = this.pull
          ? (0.65 + Math.random() * 1.05) * fatigueRatio
          : (0.85 + Math.random() * 1.1) * (1.25 - 0.35 * this.fishStamina);
        if (this.pull) {
          this.fishPullDir = Math.random() < 0.5 ? -1 : 1;
          this.spawnSplash(this.bob.position.x, this.bob.position.z, 6, 0.75);
        } else {
          this.fishPullDir = 0;
        }
      }

      // Surface breach jump event on strong fish (only on open water, not through ice hole)
      this.nextJumpCooldown -= dt;
      if (this.save.season !== 3 && this.fightJumpT <= 0 && !this.isLoot && this.nextJumpCooldown <= 0 && this.fishStamina > 0.2) {
        this.fightJumpT = 0.95;
        this.nextJumpCooldown = 5.5 + Math.random() * 4;
        this.fightStage = 'jump';
        this.camShake = Math.max(this.camShake, 0.52);
        this.spawnSplash(this.bob.position.x, this.bob.position.z, 14, 1.15);
        this.ripple(this.bob.position.x, this.bob.position.z, 1.7, 1.0);
        soundEngine.splash(1.05);
        this.toast('💥 СВЕЧА! Ослабь подмотку на секунду!', 1300);
      }
      if (this.fightJumpT > 0) {
        this.fightJumpT = Math.max(0, this.fightJumpT - dt);
        if (this.fightJumpT <= 0) {
          this.fightStage = 'reel';
          this.spawnSplash(this.bob.position.x, this.bob.position.z, 12, 0.95);
        }
      }

      const tiredPenalty = this.save.hunger < 25 || this.save.thirst < 25 || this.save.energy < 15 ? 0.72 : 1;
      const step = stepFightPhysics({
        dt,
        tension: this.tension,
        fishStamina: this.fishStamina,
        lineDist: this.lineDist,
        castDist: this.castDist,
        fishWeight: this.fishWeight,
        rodTier: this.save.rod,
        lineTier: this.save.line || 0,
        reelTier: this.save.reel,
        reeling: this.reeling,
        pulling: this.pull,
        isJumping: this.fightJumpT > 0,
        fishPullDir: this.fishPullDir,
        rodLean: this.rodLean,
        tiredPenalty,
        breakT: this.breakT,
        slackT: this.slackT,
      });

      this.sprayBurstCooldown = Math.max(0, this.sprayBurstCooldown - dt);
      const tDelta = step.tension - this.prevTension;
      this.prevTension = step.tension;

      this.tension = step.tension;
      this.fishStamina = step.fishStamina;
      this.lineDist = step.lineDist;
      this.breakT = step.breakT;
      this.slackT = step.slackT;

      if (this.pull && this.tension > 0.74) {
        this.camShake = Math.max(this.camShake, (this.tension - 0.72) * 0.52);
      }

      if (this.reeling && this.fightJumpT <= 0) {
        this.rodRig.reelBody.rotation.x += dt * 14;
      }
      if ((this.reeling || this.pull) && this.tension > 0.35) {
        this.dragClickT -= dt;
        if (this.dragClickT < 0) {
          soundEngine.dragClick(this.pull ? 1.15 : 0.92);
          this.dragClickT = this.pull ? 0.055 : 0.085;
        }
      }

      const frac = Math.max(0, this.lineDist) / Math.max(1, this.castDist);
      const maxSweep = this.save.season === 3 ? 1.35 : 3.1 * frac;
      const targetSweep = this.fishPullDir * maxSweep + Math.sin(this.t * 2.6) * (this.save.season === 3 ? 0.35 : 0.95 * frac);
      const sweepSpring = stepBuoyancy(this.fishSweepX, this.fishSweepVel, targetSweep, 22, 6.2, dt);
      this.fishSweepX = sweepSpring.pos;
      this.fishSweepVel = sweepSpring.vel;

      let bx = this.playerPos.x + (this._vTarget.x - this.playerPos.x) * frac + this.fishSweepX;
      let bz = this.playerPos.z + (this._vTarget.z - this.playerPos.z) * frac;
      if (this.save.season === 3) {
        // Keep fighting fish/bobber inside the open ice hole in winter
        const hdx = bx;
        const hdz = bz + 7.5;
        const hr = Math.hypot(hdx, hdz);
        if (hr > 1.95) {
          bx = (hdx / hr) * 1.95;
          bz = -7.5 + (hdz / hr) * 1.95;
        }
      } else {
        this._vTmp.set(bx, 0, bz);
        this.clampTargetClearOfBoat(this._vTmp);
        bx = this._vTmp.x;
        bz = this._vTmp.z;
      }
      const surf =
        this.save.season === 3
          ? { height: 0, pitch: 0, roll: 0 }
          : waveSurfaceAt(bx, bz, this.t, this.wind);
      this.bob.position.set(bx, surf.height + 0.04, bz);

      // Dynamic water spray & wakes when fish darts left-right or tension spikes
      if (this.pull && Math.abs(this.fishSweepVel) > 1.3 && this.sprayBurstCooldown <= 0) {
        this.spawnSplash(bx, bz, 5, 0.7);
        this.ripple(bx, bz, 1.05, 0.8);
        this.sprayBurstCooldown = 0.2;
      } else if (tDelta > 0.06 && this.tension > 0.56 && this.sprayBurstCooldown <= 0) {
        this.spawnSplash(bx, bz, 6, 0.65);
        this.ripple(bx, bz, 0.95, 0.78);
        this.sprayBurstCooldown = 0.26;
      }

      // Show thrashing 3D fish during fight close to pier OR when jumping mid-air!
      const showFish = !this.isLoot && (this.lineDist < 11 || this.fightJumpT > 0);
      if (showFish) {
        if (!this.fightFishMesh) {
          this.fightFishMesh = buildFishMesh(SPECIES[this.fishIdx], this.fishWeight, this.loadedTexSize, this.maxAniso);
          this.fightFishMesh.scale.multiplyScalar(0.65);
          this.scene.add(this.fightFishMesh);
        }
        const jumpArc = this.fightJumpT > 0 ? Math.sin((this.fightJumpT / 0.95) * Math.PI) * 1.45 : -0.15;
        this.fightFishMesh.visible = true;
        this.fightFishMesh.position.set(bx, this.bob.position.y + jumpArc, bz);
        this.fightFishMesh.rotation.y = Math.sin(this.t * 10) * 0.5 + (this.fishPullDir < 0 ? Math.PI : 0);
        this.fightFishMesh.rotation.z = this.fightJumpT > 0 ? Math.sin(this.t * 16) * 0.45 : 0;
        if (this.fightFishMesh.userData.tail) {
          (this.fightFishMesh.userData.tail as THREE.Mesh).rotation.y = Math.sin(this.t * 28) * 0.45;
        }
      } else if (this.fightFishMesh) {
        this.fightFishMesh.visible = false;
      }

      this.ripT -= dt;
      if (this.pull && this.ripT < 0) {
        this.ripple(bx, bz, 1.25, 0.8);
        this.ripT = 0.25;
      }

      if (step.outcome === 'break') {
        this.lost('Леска порвалась!');
      } else if (step.outcome === 'slack') {
        this.lost('Рыба сошла — слабина!');
      } else if (step.outcome === 'landed') {
        this.landCatch();
      }

      const cap = getMaxLineCapacity(this.save.rod, this.save.line || 0);
      const weightLoad = 0.8 + Math.min(0.65, this.fishWeight / Math.max(1, cap) * 0.55);
      const tipJitter = this.pull ? Math.sin(this.t * 36) * 0.025 * this.tension : 0;
      bend = -1.14 + this.tension * 0.28 + tipJitter * 0.4;
      rodFlex = -this.tension * 0.16 * weightLoad + tipJitter;
      rodTipSideFlex = -this.fishPullDir * 0.055 * this.tension + this.rodLean * 0.035;
    } else {
      this.rodLean = 0;
    }

    if (this.phase === 'land' && this.landedFishMesh && !this.pendingCatch) {
      this.landT += dt / 0.9;
      const k = Math.min(1, this.landT);
      this._vTmp.set(
        this.playerPos.x - Math.sin(this.yaw) * 1.4,
        1.55,
        this.playerPos.z - Math.cos(this.yaw) * 1.4
      );
      this.landedFishMesh.position.lerpVectors(this._vLand0, this._vTmp, k);
      this.landedFishMesh.position.y += Math.sin(k * Math.PI) * 2.0;
      this.landedFishMesh.rotation.z = Math.sin(this.t * 25) * 0.35;
      this.landedFishMesh.rotation.y = -this.yaw + Math.PI / 2;
      if (this.landedFishMesh.userData.tail) {
        (this.landedFishMesh.userData.tail as THREE.Mesh).rotation.y = Math.sin(this.t * 32) * 0.45;
      }
      if (k >= 1) this.showFishCard();
    }

    // Update rod & 3rd-person rig poses BEFORE computing exact rod-tip world position for the fishing line!
    this.rodRig.pivot.rotation.x += (bend - this.rodRig.pivot.rotation.x) * Math.min(1, dt * 11);
    const targetRodYaw = 0.12 - this.rodLean * 0.45;
    const targetRodRoll = 0.16 - this.rodLean * 0.32;
    this.rodRig.pivot.rotation.y += (targetRodYaw - this.rodRig.pivot.rotation.y) * Math.min(1, dt * 11);
    this.rodRig.pivot.rotation.z += (targetRodRoll - this.rodRig.pivot.rotation.z) * Math.min(1, dt * 11);

    for (let i = 0; i < this.rodRig.rodSegs.length; i++) {
      const seg = this.rodRig.rodSegs[i];
      const taperFlex = Math.pow((i + 1) / this.rodRig.rodSegs.length, 1.35) * 1.85;
      seg.rotation.x += (rodFlex * taperFlex - seg.rotation.x) * Math.min(1, dt * 12);
      seg.rotation.z += (rodTipSideFlex * taperFlex - seg.rotation.z) * Math.min(1, dt * 11);
    }

    if (isThird) {
      animatePlayerRig(
        this.playerRig,
        this.t,
        this.walkPhase,
        this.playerSpeed > 0 ? (this.moveSprint ? 1.32 : 1) : 0,
        this.playerPitch,
        !this.isSwimming && (this.isOnPier || this.phase !== 'idle'),
        this.phase === 'charge' ? this.castPower : 0,
        this.rodLean,
        Math.min(1, Math.abs(rodFlex) * 4.5),
        this.isSwimming,
        this.isDiving
      );
    }

    // Synchronize fishing line strictly from bending rod tip -> bobber / jumping fish
    if (this.phase === 'fly') {
      lineTargetWorld = this.bob.position;
      lineSag = 0.25 * (1 - Math.min(1, this.castT));
      lineVib = 0;
      lineBow = 0;
    } else if (this.phase === 'wait' || this.phase === 'nibble' || this.phase === 'bite') {
      lineTargetWorld = this.bob.position;
      const dist = this.bob.position.distanceTo(this.playerPos);
      const baseSag = Math.min(1.25, Math.max(0.24, dist * 0.042));
      lineSag = this.twitchAnimT > 0 ? baseSag * 0.25 : baseSag;
      lineVib = this.phase === 'bite' ? 0.012 : 0;
      lineBow = this.windDir * this.wind * 0.22;
    } else if (this.phase === 'fight') {
      lineTargetWorld =
        this.fightFishMesh && this.fightFishMesh.visible && this.fightJumpT > 0
          ? this.fightFishMesh.position
          : this.bob.position;
      const taut = Math.max(0, Math.min(1, this.tension));
      lineSag = Math.pow(1 - taut, 1.8) * 0.42 + 0.012;
      lineVib = taut > 0.48 ? (taut - 0.45) * 0.042 : 0;
      lineBow = this.fishSweepX * 0.14;
    }

    if (lineTargetWorld && this.bob.visible) {
      this.lineMesh.visible = true;
      this.tipPos(this._vTmp);
      this.drawLine(this._vTmp, lineTargetWorld, lineSag, lineVib, lineBow);
    } else if (this.phase === 'idle' || this.phase === 'charge') {
      this.lineMesh.visible = false;
    }

    // Update live bobber & line-movement ripples in the water shader
    const inWater =
      !this.inShop &&
      !this.inHouse &&
      !this.inspectFish &&
      (this.phase === 'wait' || this.phase === 'nibble' || this.phase === 'bite' || this.phase === 'fight');
    if (inWater && this.bob.visible) {
      const bx = this.bob.position.x;
      const bz = this.bob.position.z;
      const bobSpeed = Math.hypot(bx - this.prevBobX, bz - this.prevBobZ) / Math.max(0.005, dt);
      this.prevBobX = bx;
      this.prevBobZ = bz;

      let bobActivity = 0.28 + Math.min(0.65, Math.abs(this.bobVelY) * 0.35);
      if (this.phase === 'nibble') bobActivity = 0.78 + Math.abs(Math.sin(this.t * 12)) * 0.35;
      else if (this.phase === 'bite') bobActivity = 1.3;
      else if (this.phase === 'fight') bobActivity = 0.72 + Math.min(1.1, bobSpeed * 0.24);
      if (this.twitchAnimT > 0) bobActivity += 0.55;

      this._bobberPosU.set(bx, bz, bobActivity);

      // Line-water entry point sits slightly ahead of the bobber toward the angler
      const lx = bx + (this.playerPos.x - bx) * 0.1;
      const lz = bz + (this.playerPos.z - bz) * 0.1;
      const targetLineMotion = Math.min(
        1.6,
        bobSpeed * 0.32 +
          (this.reeling ? 0.42 : 0) +
          (this.twitchAnimT > 0 ? 0.85 : 0) +
          (this.phase === 'fight' ? Math.abs(this.rodLean) * 0.28 + (this.pull ? 0.35 : 0) : 0) +
          this.wind * 0.14
      );
      this.lineMotionSmooth += (targetLineMotion - this.lineMotionSmooth) * Math.min(1, dt * 8);
      this._lineEntryU.set(lx, lz, this.lineMotionSmooth, 0);
    } else {
      this._bobberPosU.set(0, 0, 0);
      this._lineEntryU.set(0, 0, 0, 0);
      this.lineMotionSmooth = 0;
      this.prevBobX = this.bob.position.x;
      this.prevBobZ = this.bob.position.z;
    }

    // Needs decay + campfire/house comfort bonuses + exhaustion collapse at 0%
    this.needClock += dt;
    this.warnCooldown = Math.max(0, this.warnCooldown - dt);
    if (this.needClock >= 1.6) {
      this.needClock = 0;
      const nearFire = night > 0.35 && this.phase === 'idle' && !this.isSwimming;
      const houseBonuses = computeHouseBonuses(this.save.house);
      const decayed = applyNeedDecay(this.save, this.save.season, nearFire, {
        sprinting: this.moveSprint && this.playerSpeed > 0.1,
        fighting: this.phase === 'fight',
        swimming: this.isSwimming,
        regenBoost: this.staminaRegenBoostT > 0,
      });
      this.save.hunger = decayed.hunger;
      this.save.thirst = decayed.thirst;
      const eDelta = decayed.energy - this.save.energy;
      this.save.energy = eDelta < 0
        ? Math.max(0, this.save.energy + eDelta * houseBonuses.energyDecayMul)
        : decayed.energy;
      if (this.save.hunger <= 0 || this.save.thirst <= 0) {
        this.triggerExhaustionCollapse();
        return;
      }
      if (this.warnCooldown <= 0) {
        if (this.save.energy < 18) {
          this.toast('😴 Глаза слипаются! Отдохни в палатке ⛺ или дома 🏠', 2400);
          this.warnCooldown = 18;
        } else if (this.save.thirst < 25) {
          this.toast('💧 Жажда <25%! Выпей воды или чая — скорость снижена', 2400);
          this.warnCooldown = 16;
        } else if (this.save.hunger < 25) {
          this.toast('🍔 Голод <25%! Перекуси — скорость снижена', 2400);
          this.warnCooldown = 16;
        }
      }
      persistSaveState(this.save);
    }

    this.weatherClock -= dt;
    if (this.weatherClock <= 0) {
      const prevW = this.weatherIdx;
      this.weatherIdx = Math.floor(Math.random() * WEATHER_MODES.length);
      if (prevW >= 2 && this.weatherIdx < 2) {
        this.postRainTimer = 42;
      }
      this.wind = WEATHER_MODES[this.weatherIdx].wind;
      this.weatherClock = 50 + Math.random() * 55;
      this.toast(`Погода: ${WEATHER_MODES[this.weatherIdx].icon} ${WEATHER_MODES[this.weatherIdx].name}`, 2000);
    }

    // Sneeze telegraph countdown + wooden pier creak while fishing
    if (this.sneezeTimer > 0) {
      this.sneezeTimer -= dt;
      if (this.sneezeTimer <= 0) {
        this.triggerSneeze();
      }
    } else if (this.phase === 'wait' || this.phase === 'nibble') {
      this.sneezeDelay -= dt;
      if (this.sneezeDelay <= 0) {
        this.sneezeTimer = 3.2;
        this.sneezeDelay = 36 + Math.random() * 28;
        this.toast('🤧 Щекочет в носу… нажми [Q] чтобы сдержать чих!', 2400);
      }
      this.creakClock -= dt;
      if (this.creakClock <= 0) {
        this.creakClock = 24 + Math.random() * 20;
        soundEngine.woodCreak();
        this.raiseNoise(0.18, 'скрип мостка пирса 🪵');
      }
    }

    if (this.distractDelay > 0) {
      this.distractDelay -= dt;
    } else {
      this.notifyClock -= dt;
      if (this.notifyClock <= 0) {
        if (this.phase === 'wait') {
          const r = Math.random();
          if (r < 0.28) this.triggerCall();
          else if (r < 0.56) this.pushNotification();
          else if (r < 0.8) this.spawnMosquito();
          else {
            this.gullT = 9;
            soundEngine.gullCall();
            this.toast('🦅 На пирс села чайка!', 1800);
          }
        }
        this.notifyClock = 28 + Math.random() * 26;
      }
    }
  }

  public dispose() {
    this.disposed = true;
    if (this.gfxApplyTimer) window.clearTimeout(this.gfxApplyTimer);
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.clearTimeout(this.thunderTimerId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.water.dispose();
    this.waterNormTex.dispose();
    this.causticsTex.dispose();
    Object.values(this.worldSets).forEach((s) => disposePbrSet(s));
    this.dustMotes.geometry.dispose();
    (this.dustMotes.material as THREE.Material).dispose();
    this.giCubeRT.dispose();
    this.dynamicEnvRT?.dispose();
    this.dynamicEnvTex = null;
    this.roomEnvTex.dispose();
    this.pmremGen.dispose();
    if (!this.hdrHasFxaa) this.fxaaEffect?.dispose();
    this.n8aoPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
