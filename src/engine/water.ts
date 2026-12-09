import * as THREE from 'three';
import { computeWaveSurface, type WaveSurfaceSample } from '../game/rules';
import type { GfxQuality } from '../game/types';

export interface WaterSystem {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  reflectionRT: THREE.WebGLRenderTarget;
  mirrorCam: THREE.PerspectiveCamera;
  textureMatrix: THREE.Matrix4;
  triggerRipple: (x: number, z: number, amp?: number) => void;
  /**
   * Renders the planar mirror pass. Runs every 3rd frame (or 4th while the camera is rotating) unless
   * `force` is set. Returns true when a pass was actually rendered.
   */
  updateReflection: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCam: THREE.PerspectiveCamera,
    hideOnReflect: THREE.Object3D[],
    force?: boolean,
    isCameraRotating?: boolean,
    deferWhenBusy?: boolean
  ) => boolean;
  /** 0 = basic glints only, 1 = sky reflection, 2 = real planar reflection */
  setReflectionMode: (mode: 0 | 1 | 2) => void;
  /** square render-target side in px (256 Medium · 320 High · 512 Ultra · 768 Max) */
  setReflectionRes: (res: number) => void;
  updateUniforms: (params: {
    time: number;
    wind: number;
    windDir: number;
    rtEnabled: boolean;
    ptEnabled: boolean;
    detail?: number;
    linearOutput: boolean;
    waterColor: THREE.Color;
    deepColor: THREE.Color;
    skyHorizon: THREE.Color;
    skyZenith: THREE.Color;
    sunDir: THREE.Vector3;
    sunColor: THREE.Color;
    sunIntensity: number;
    moonDir: THREE.Vector3;
    moonIntensity: number;
    boatPos: THREE.Vector2;
    farBoatWake?: THREE.Vector4;
    bobberPos?: THREE.Vector3;
    lineEntry?: THREE.Vector4;
    cloudCoverage?: number;
    fogColor: THREE.Color;
    fogDensity: number;
    isWinter: boolean;
  }) => void;
  resize: (width: number, height: number, isSoftwareGl: boolean, quality?: GfxQuality) => void;
  dispose: () => void;
}

const BIAS_MATRIX = new THREE.Matrix4().set(
  0.5, 0.0, 0.0, 0.5,
  0.0, 0.5, 0.0, 0.5,
  0.0, 0.0, 0.5, 0.5,
  0.0, 0.0, 0.0, 1.0
);

const _lookTarget = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.04);
// Reused every mirror pass: no per-frame arrays / closures (keeps the GC quiet)
const _clipPlanes: THREE.Plane[] = [_clipPlane];
const _hiddenPrev: boolean[] = [];

export function waveSurfaceAt(
  x: number,
  z: number,
  t: number,
  wind: number
): WaveSurfaceSample {
  return computeWaveSurface(x, z, t, wind);
}

export function waveHeightAt(x: number, z: number, t: number, wind: number): number {
  return computeWaveSurface(x, z, t, wind).height;
}

export function createWaterSystem(
  normalMap: THREE.Texture,
  isSoftwareGl: boolean
): WaterSystem {
  let reflRes = 256;
  let reflFrame = 0;
  let forceNext = true;
  let deferred = false;
  const reflectionRT = new THREE.WebGLRenderTarget(reflRes, reflRes, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    generateMipmaps: false,
  });

  const mirrorCam = new THREE.PerspectiveCamera(64, 1, 0.1, 650);
  const textureMatrix = new THREE.Matrix4();

  const geo = new THREE.PlaneGeometry(260, 260, 128, 128);
  geo.rotateX(-Math.PI / 2);

  const rippleArray = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -999, 0));
  let rippleIdx = 0;

  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: 0.12 },
    uWindDir: { value: 1 },
    uRtEnabled: { value: 1 },
    uPtEnabled: { value: 0 },
    uReflMode: { value: 2 },
    uDetail: { value: 0.72 },
    uLinearOutput: { value: 0 },
    uIsWinter: { value: 0 },
    uReflectionMap: { value: reflectionRT.texture },
    uNormalMap: { value: normalMap },
    uTextureMatrix: { value: textureMatrix },
    uWaterColor: { value: new THREE.Color(0x115873) },
    uDeepColor: { value: new THREE.Color(0x052436) },
    uSkyHorizon: { value: new THREE.Color(0xbce2f8) },
    uSkyZenith: { value: new THREE.Color(0x1b5ca0) },
    uSunDir: { value: new THREE.Vector3(0, 0.4, -1) },
    uSunColor: { value: new THREE.Color(0xfff1c9) },
    uSunIntensity: { value: 1.0 },
    uMoonDir: { value: new THREE.Vector3(0, 0.5, -1) },
    uMoonIntensity: { value: 0.0 },
    uBoatPos: { value: new THREE.Vector2(4.5, -2.8) },
    uFarBoatWake: { value: new THREE.Vector4(18, -32, 1, 0.7) },
    uBobberPos: { value: new THREE.Vector3(0, 0, 0) },
    uLineEntry: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCloudCoverage: { value: 0.25 },
    uRipples: { value: rippleArray },
    uFogColor: { value: new THREE.Color(0x8ec9ee) },
    uFogDensity: { value: 0.005 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    precision: 'highp',
    transparent: true,
    vertexShader: `
      uniform float uTime;
      uniform float uWind;
      uniform float uDetail;
      uniform float uIsWinter;
      uniform mat4 uTextureMatrix;

      varying vec3 vWorldPos;
      varying vec4 vReflectUv;
      varying vec2 vUv;
      varying float vWaveH;
      varying vec2 vWaveSlope;

      float waveFn(vec2 p, float t, float w, out vec2 slope) {
        float amp = 0.045 + w * 0.24;
        float p1 = p.x * 0.25 + t * 1.35;
        float p2 = p.y * 0.31 - t * 1.08;
        float p3 = (p.x - p.y) * 0.36 + t * 2.05;
        slope.x = amp * (0.25 * 0.52 * cos(p1) + 0.36 * 0.24 * cos(p3));
        slope.y = amp * (-0.31 * 0.44 * sin(p2) - 0.36 * 0.24 * cos(p3));
        float h = amp * (sin(p1) * 0.52 + cos(p2) * 0.44 + sin(p3) * 0.24);
        float p4 = (p.x * 0.72 + p.y * 0.64) - t * 2.8;
        float microAmp = (0.008 + w * 0.014) * smoothstep(0.3, 0.75, uDetail);
        h += microAmp * sin(p4);
        slope.x += microAmp * 0.72 * cos(p4);
        slope.y += microAmp * 0.64 * cos(p4);
        return h;
      }

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vec2 slope = vec2(0.0);
        float h = 0.0;
        if (uIsWinter < 0.5) {
          h = waveFn(worldPos.xz, uTime, uWind, slope);
        }
        worldPos.y += h;
        vWaveH = h;
        vWaveSlope = slope;
        vWorldPos = worldPos.xyz;
        vReflectUv = uTextureMatrix * worldPos;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWind;
      uniform float uWindDir;
      uniform float uRtEnabled;
      uniform float uPtEnabled;
      uniform float uReflMode;
      uniform float uDetail;
      uniform float uLinearOutput;
      uniform float uIsWinter;
      uniform sampler2D uReflectionMap;
      uniform sampler2D uNormalMap;
      uniform vec3 uWaterColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyZenith;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunIntensity;
      uniform vec3 uMoonDir;
      uniform float uMoonIntensity;
      uniform vec2 uBoatPos;
      uniform vec4 uFarBoatWake;
      uniform vec3 uBobberPos;
      uniform vec4 uLineEntry;
      uniform float uCloudCoverage;
      uniform vec4 uRipples[8];
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying vec4 vReflectUv;
      varying vec2 vUv;
      varying float vWaveH;
      varying vec2 vWaveSlope;

      // Compact 2D Simplex noise for organic ripples, cloud shadows and foam edges
      vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
      vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
      vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

      float snoise(vec2 v) {
        const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
        vec2 i  = floor(v + dot(v, C.yy));
        vec2 x0 = v - i + dot(i, C.xx);
        vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
        vec4 x12 = x0.xyxy + C.xxzz;
        x12.xy -= i1;
        i = mod289(i);
        vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
        vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
        m = m * m;
        m = m * m;
        vec3 x = 2.0 * fract(p * C.www) - 1.0;
        vec3 h = abs(x) - 0.5;
        vec3 ox = floor(x + 0.5);
        vec3 a0 = x - ox;
        m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
        vec3 g;
        g.x  = a0.x  * x0.x  + h.x  * x0.y;
        g.yz = a0.yz * x12.xz + h.yz * x12.yw;
        return 130.0 * dot(m, g);
      }

      float fbmNoise(vec2 p) {
        float v = snoise(p) * 0.65;
        if (uDetail > 0.5) {
          v += snoise(p * 2.15 + vec2(3.7, -2.1)) * 0.35;
        }
        return v;
      }

      // Fast analytical wave-interference caustics (zero nested loops, bright refractive light webs)
      float causticWaveBand(vec2 p, float t) {
        vec2 a = vec2(
          p.x * 1.15 + sin(p.y * 0.85 + t * 1.1) * 0.65,
          p.y * 1.15 - cos(p.x * 0.78 - t * 0.95) * 0.65
        );
        float w1 = sin(a.x * 2.1 + a.y * 1.7 + t * 1.45);
        float w2 = cos(a.x * 1.85 - a.y * 2.35 - t * 1.25);
        float ridge = clamp(1.0 - abs(w1 + w2) * 0.5, 0.0, 1.0);
        float r2 = ridge * ridge;
        return r2 * r2;
      }
      float doubleVoronoiCaustic(vec2 xz, float t) {
        float c1 = causticWaveBand(xz * 0.92 + vec2(t * 0.12, -t * 0.08), t);
        float c2 = causticWaveBand(xz * 1.34 - vec2(t * 0.09, t * 0.11) + vec2(2.7, 1.4), t * 0.88);
        return clamp(c1 * 0.62 + c2 * 0.65, 0.0, 1.0);
      }

      void main() {
        vec2 wp = vWorldPos.xz;
        vec2 uv1 = wp * 0.055 + vec2(uTime * 0.024 * uWindDir, uTime * 0.017);
        vec2 uv2 = wp * 0.115 - vec2(uTime * 0.019 * uWindDir, -uTime * 0.022);
        vec3 n1 = texture2D(uNormalMap, uv1).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(uNormalMap, uv2).xyz * 2.0 - 1.0;

        vec2 uv3 = wp * 0.24 + vec2(-uTime * 0.032, uTime * 0.027 * uWindDir);
        vec3 n3 = texture2D(uNormalMap, uv3).xyz * 2.0 - 1.0;
        vec2 uv4 = wp * 0.63 + vec2(uTime * 0.045 * uWindDir, -uTime * 0.05);
        vec3 n4 = texture2D(uNormalMap, uv4).xyz * 2.0 - 1.0;
        float capGain = uDetail * (0.45 + 0.55 * max(uRtEnabled, uPtEnabled));

        float sN0 = 0.0;
        vec2 sSlope = vec2(0.0);
        if (uDetail > 0.45) {
          vec2 sp = wp * 0.38 + vec2(uTime * 0.18 * uWindDir, -uTime * 0.14);
          sN0 = fbmNoise(sp);
          float eps = 0.12;
          sSlope.x = (snoise(sp + vec2(eps, 0.0)) - sN0) / eps;
          sSlope.y = (snoise(sp + vec2(0.0, eps)) - sN0) / eps;
        }

        // Expanding concentric ripples from bobber splash, line-tension sprays, nibbles, fish jumps
        vec2 rippleSlope = vec2(0.0);
        float rippleFoam = 0.0;
        for (int i = 0; i < 8; i++) {
          vec4 rip = uRipples[i];
          float age = uTime - rip.z;
          if (age >= 0.0 && age < 3.6 && rip.w > 0.01) {
            vec2 dVec = wp - rip.xy;
            float d = length(dVec);
            float front = age * 2.4;
            float distFromFront = d - front;
            float band = exp(-distFromFront * distFromFront * 1.9);
            float fade = (1.0 - age / 3.6) * clamp(rip.w, 0.2, 2.2);
            float phase = distFromFront * 9.5;
            float ringWave = sin(phase) * band * fade;
            vec2 dir = d > 0.02 ? dVec / d : vec2(0.0);
            rippleSlope += dir * cos(phase) * band * fade * 0.42;
            rippleFoam += max(0.0, ringWave) * 0.38;
          }
        }

        // Continuous dynamic concentric circles radiating from the floating bobber (works in winter ice hole too!)
        if (uBobberPos.z > 0.01) {
          vec2 bVec = wp - uBobberPos.xy;
          float bDist = length(bVec);
          if (bDist < 4.5) {
            float bIntensity = clamp(uBobberPos.z, 0.0, 2.0) * (uIsWinter > 0.5 ? 0.65 : 1.0);
            float bAtten = exp(-bDist * 1.25) * smoothstep(4.5, 0.25, bDist);
            float bPhase1 = bDist * 13.5 - uTime * 5.2;
            float bPhase2 = bDist * 22.0 - uTime * 7.8;
            vec2 bDir = bDist > 0.02 ? bVec / bDist : vec2(0.0);
            float bWave = sin(bPhase1) * 0.72 + sin(bPhase2) * 0.28;
            rippleSlope += bDir * (cos(bPhase1) * 0.72 + cos(bPhase2) * 0.35) * bAtten * bIntensity * 0.36;
            rippleFoam += max(0.0, bWave) * bAtten * bIntensity * 0.28;
          }
        }

        // Fine dynamic ripples generated where the moving fishing line cuts/skims the water surface
        if (uLineEntry.z > 0.01) {
          vec2 lVec = wp - uLineEntry.xy;
          float lDist = length(lVec);
          if (lDist < 3.2) {
            float lIntensity = clamp(uLineEntry.z, 0.0, 1.8) * (uIsWinter > 0.5 ? 0.65 : 1.0);
            float lAtten = exp(-lDist * 1.85) * smoothstep(3.2, 0.15, lDist);
            float lPhase = lDist * 19.0 - uTime * 7.4;
            vec2 lDir = lDist > 0.02 ? lVec / lDist : vec2(0.0);
            rippleSlope += lDir * cos(lPhase) * lAtten * lIntensity * 0.30;
            rippleFoam += max(0.0, sin(lPhase)) * lAtten * lIntensity * 0.22;
          }
        }

        // V-shaped Kelvin wake trailing behind moving boats (uFarBoatWake.xy = pos, z = travel dir X, w = speed)
        vec2 wakeSlope = vec2(0.0);
        float wakeFoam = 0.0;
        if (uIsWinter < 0.5) {
          float dirX = sign(uFarBoatWake.z);
          if (abs(dirX) < 0.1) dirX = 1.0;
          float speed = clamp(uFarBoatWake.w, 0.0, 2.0);
          vec2 rel = wp - uFarBoatWake.xy;
          float behind = -rel.x * dirX;
          if (behind > -1.2 && behind < 26.0 && abs(rel.y) < 12.0 && speed > 0.05) {
            float armDist = abs(rel.y) - (0.38 + max(behind, 0.0) * 0.36);
            float armMask = exp(-armDist * armDist * 2.6) * smoothstep(-0.9, 0.7, behind) * (1.0 - smoothstep(11.0, 26.0, behind));
            float wakePhase = behind * 2.8 - uTime * 3.8;
            float sternWash = exp(-rel.y * rel.y * 2.4) * smoothstep(0.0, 1.2, behind) * (1.0 - smoothstep(3.5, 11.5, behind));
            float kelvinWave = (sin(wakePhase) * 0.65 + 0.55) * armMask * speed;
            wakeFoam = (armMask * 0.52 + sternWash * 0.68) * speed;
            wakeSlope.x += -dirX * cos(wakePhase) * armMask * 0.28 * speed;
            wakeSlope.y += sign(rel.y) * cos(wakePhase) * armMask * 0.42 * speed;
            wakeFoam += kelvinWave * 0.18;
          }

          // Subtle drift Kelvin V-ripple behind the moored fishing boat when rocked by wind/waves
          vec2 sbRel = wp - uBoatPos;
          float sbBack = sbRel.y;
          if (sbBack > -1.2 && sbBack < 7.5 && abs(sbRel.x) < 4.5) {
            float sbArm = abs(sbRel.x) - (0.55 + max(sbBack, 0.0) * 0.32);
            float sbMask = exp(-sbArm * sbArm * 3.8) * smoothstep(-0.5, 0.6, sbBack) * (1.0 - smoothstep(2.8, 7.5, sbBack));
            float sbWave = sin(sbBack * 4.5 - uTime * 2.4);
            wakeSlope += vec2(sign(sbRel.x), 0.7) * sbWave * sbMask * (0.14 + uWind * 0.16);
            wakeFoam += max(0.0, sbWave) * sbMask * (0.16 + uWind * 0.22);
          }
        }

        float rippleGain = (0.44 + uWind * 0.6 + uPtEnabled * 0.14) * (1.0 - uIsWinter * 0.92);
        vec3 normal = normalize(vec3(
          (n1.x + n2.x * 0.68 + n3.x * 0.34 * capGain + n4.x * 0.22 * capGain + sSlope.x * 0.14 * uDetail) * rippleGain - vWaveSlope.x * 0.95 - rippleSlope.x - wakeSlope.x,
          2.18,
          (n1.y + n2.y * 0.68 + n3.y * 0.34 * capGain + n4.y * 0.22 * capGain + sSlope.y * 0.14 * uDetail) * rippleGain - vWaveSlope.y * 0.95 - rippleSlope.y - wakeSlope.y
        ));

        vec3 viewVec = cameraPosition - vWorldPos;
        float dist = length(viewVec);
        vec3 V = normalize(viewVec);

        // Schlick Fresnel: transparent overhead revealing depth/seabed, mirror reflective at grazing angles
        float NdotV = max(dot(normal, V), 0.0);
        float fresnel = 0.02 + 0.96 * pow(1.0 - NdotV, mix(3.55, 3.1, uPtEnabled));

        vec3 R = reflect(-V, normal);
        float skyGrad = clamp(R.y * 0.85 + 0.1, 0.0, 1.0);
        vec3 fallbackRefl = mix(uSkyHorizon, uSkyZenith, skyGrad);

        vec2 projUv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
        // Wave normals bend the mirror image; stronger at grazing angles (Fresnel) where the surface is a true mirror
        vec2 distOffset = normal.xz * (0.044 + uWind * 0.036) * mix(1.55, 0.7, NdotV);
        vec2 rawReflUv = projUv + distOffset;
        vec2 edgeMargin = min(rawReflUv, 1.0 - rawReflUv);
        float edgeFade = smoothstep(0.0, 0.095, min(edgeMargin.x, edgeMargin.y)) * step(0.0, vReflectUv.w);
        vec2 reflUv = clamp(rawReflUv, vec2(0.004), vec2(0.996));
        vec3 planarSample = texture2D(uReflectionMap, reflUv).rgb;
        vec3 planarRefl = mix(fallbackRefl, planarSample, edgeFade);

        vec3 ptBounceRefl = planarRefl * (1.03 + 0.12 * (1.0 - NdotV)) + mix(uSkyHorizon, uSunColor, 0.2) * (0.04 * max(uSunIntensity, 0.12));
        vec3 chosenPlanar = mix(planarRefl, ptBounceRefl, uPtEnabled);
        vec3 basicRefl = mix(uSkyHorizon, uSkyZenith, 0.3) * 0.72;
        vec3 reflection = uReflMode > 1.5 ? chosenPlanar : (uReflMode > 0.5 ? fallbackRefl : basicRefl);

        // Turquoise-sandy shallows transitioning smoothly into deep emerald-blue
        float shoreDepth = clamp((-vWorldPos.z + 5.8) / 23.0, 0.0, 1.0);
        float bankProx = min(
          length(wp - vec2(-16.5, -17.5)) / 10.5,
          length(wp - vec2(15.5, -14.5)) / 9.5
        );
        float effectiveDepth = clamp(min(shoreDepth, smoothstep(0.75, 1.55, bankProx)), 0.0, 1.0);

        float cloudShade = 1.0;
        if (uCloudCoverage > 0.01) {
          vec2 clUv = wp * 0.042 + vec2(uTime * 0.018 * uWindDir, uTime * 0.009);
          float clM = snoise(clUv) * 0.65 + snoise(clUv * 2.1 + vec2(3.1, -1.7)) * 0.35;
          cloudShade = 1.0 - smoothstep(0.08, 0.62, clM) * uCloudCoverage * 0.34;
        }

        float dayLight = clamp(uSunIntensity * 1.05 + uMoonIntensity * 0.16 + 0.12, 0.13, 1.0);
        vec3 sandyTurquoise = mix(vec3(0.18, 0.56, 0.56), uWaterColor * 1.32 + vec3(0.05, 0.09, 0.06), 0.45);
        vec3 emeraldDepth = mix(uWaterColor, vec3(0.01, 0.19, 0.30), 0.58);
        vec3 beerExtinction = exp(-effectiveDepth * vec3(2.9, 1.05, 0.55));
        vec3 shallowMix = mix(emeraldDepth, sandyTurquoise, beerExtinction * (0.65 + 0.3 * uPtEnabled));
        vec3 waterBody = mix(uDeepColor, shallowMix, 1.0 - effectiveDepth * 0.9) * dayLight * cloudShade;

        // Shallow underwater double Voronoi caustics near dock & beach
        float shallowMask = (1.0 - smoothstep(0.0, 0.58, effectiveDepth)) * (1.0 - uIsWinter);
        if (shallowMask > 0.01 && uDetail > 0.35) {
          float causticPattern = doubleVoronoiCaustic(wp + normal.xz * 0.45, uTime);
          waterBody += uSunColor * causticPattern * shallowMask * (0.14 + 0.22 * uPtEnabled) * uDetail * max(uSunIntensity, 0.0) * cloudShade;
        }

        // Subtle emerald subsurface wave-crest glow
        vec3 L = normalize(uSunDir);
        float sss = pow(max(dot(V, -L), 0.0), 2.8) * max(vWaveH * 4.4 + 0.32, 0.0);
        float crestTranslucency = smoothstep(-0.015, 0.14, vWaveH) * (0.22 + 0.45 * uPtEnabled);
        waterBody += mix(uWaterColor, vec3(0.14, 0.68, 0.62), 0.45) * (sss * 0.36 + crestTranslucency * 0.22) * max(uSunIntensity, 0.05) * cloudShade;

        // Calibrated sun specular glints strictly capped below Bloom threshold (1.05) so water never creates white halos
        vec3 H = normalize(L + V);
        float NdotH = max(dot(normal, H), 0.0);
        float specPinpoint = pow(NdotH, mix(165.0, 440.0, max(uRtEnabled, uPtEnabled)));
        float specGoldenPath = pow(NdotH, mix(30.0, 18.0, uPtEnabled));
        vec3 sunSpec = uSunColor * (specPinpoint * (0.86 + 0.26 * uPtEnabled) + specGoldenPath * (0.09 + 0.08 * uPtEnabled)) * max(uSunIntensity, 0.0) * cloudShade;

        // Silvery moon reflection path at dusk/night
        vec3 Lm = normalize(uMoonDir);
        vec3 Hm = normalize(Lm + V);
        float NdotHm = max(dot(normal, Hm), 0.0);
        float moonSpec = pow(NdotHm, 95.0) * 0.62 + pow(NdotHm, 22.0) * 0.12;
        vec3 nightSpec = vec3(0.76, 0.86, 1.0) * moonSpec * uMoonIntensity;

        vec3 specular = clamp(sunSpec + nightSpec, vec3(0.0), vec3(1.01));

        // Organic noise-modulated foam: shore beach, banks, boat hull perimeter, ripples, Kelvin wake & crests
        float foamNoise = snoise(wp * 1.45 + vec2(uTime * 0.35, -uTime * 0.25)) * 0.5 + 0.5;
        float swash = 0.5 + 0.5 * sin(uTime * 1.3 + wp.x * 0.7 + foamNoise * 3.0);
        float beachFoam = smoothstep(4.6, 7.4, wp.y + swash * 0.35) * smoothstep(0.3, 0.74, foamNoise + n4.x * 0.2 + sin(wp.x * 1.2 + uTime * 2.1) * 0.16);
        float bankFoamL = (1.0 - smoothstep(8.2, 10.6, length(wp - vec2(-16.5, -17.5)))) * smoothstep(0.38, 0.82, foamNoise);
        float bankFoamR = (1.0 - smoothstep(7.2, 9.6, length(wp - vec2(15.5, -14.5)))) * smoothstep(0.38, 0.82, foamNoise);

        vec2 bDelta = wp - uBoatPos;
        float boatEllip = length(vec2(bDelta.x * 1.15, bDelta.y * 0.55));
        float boatFoam = (1.0 - smoothstep(0.7, 1.55, boatEllip)) * smoothstep(0.24, 0.74, foamNoise + 0.2 + n4.y * 0.15);

        float pierDist = max(abs(wp.x) - 1.45, max(0.9 - wp.y, wp.y - 11.4));
        float pierFoam = (1.0 - smoothstep(-0.15, 0.45, abs(pierDist))) * smoothstep(0.45, 0.85, foamNoise) * step(wp.y, 6.2);

        float crestFoam = smoothstep(0.115, 0.23, vWaveH) * (0.32 + uWind * 0.65) * smoothstep(0.35, 0.8, foamNoise);
        float foam = clamp(beachFoam * 0.55 + bankFoamL * 0.5 + bankFoamR * 0.5 + boatFoam * 0.65 + pierFoam * 0.45 + crestFoam + rippleFoam + wakeFoam * smoothstep(0.22, 0.72, foamNoise + 0.25), 0.0, 0.88) * (1.0 - uIsWinter);

        vec3 reflSample = clamp(reflection * cloudShade, vec3(0.0), vec3(0.98));
        vec3 color = mix(waterBody, reflSample, clamp(fresnel * (1.04 + 0.06 * uPtEnabled), 0.05, 0.96)) + specular;
        vec3 foamTint = mix(vec3(0.84, 0.91, 0.94), uSkyHorizon * 0.85, 0.5) * mix(0.28, 1.0, dayLight) * mix(0.82, 1.0, cloudShade);
        color = mix(color, foamTint, foam * 0.68);
        color = min(color, vec3(1.02));

        // Exponential squared fog matching scene.fog seamlessly
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

        float alpha = mix(0.34, 0.985, clamp(smoothstep(0.0, 0.9, effectiveDepth) * 0.85 + fresnel * 0.35, 0.0, 1.0));
        if (uIsWinter > 0.5) {
          // Dark icy water visible inside the open fishing hole (rest of lake is covered by solid iceMesh)
          color = mix(color, vec3(0.03, 0.11, 0.16) * dayLight + reflSample * 0.35, 0.65);
          color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));
          alpha = 0.94;
        }
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        if (uLinearOutput > 0.5) {
          gl_FragColor = vec4(color, alpha);
        }
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;

  function triggerRipple(x: number, z: number, amp = 1.0) {
    const slot = rippleArray[rippleIdx % rippleArray.length];
    rippleIdx++;
    slot.set(x, z, uniforms.uTime.value, amp);
  }

  function updateReflection(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCam: THREE.PerspectiveCamera,
    hideOnReflect: THREE.Object3D[],
    force = false,
    isCameraRotating = false,
    deferWhenBusy = false
  ): boolean {
    // Throttled planar update: every 3rd frame (every 4th while the camera rotates) to slash mobile fill/draw cost
    reflFrame++;
    const interval = isCameraRotating ? 4 : 3;
    const periodic = reflFrame % interval === 0;
    if (!force && !forceNext && !deferred && !periodic) return false;
    // another heavy job (shadow-map refresh) owns this frame: slide the mirror pass by one frame, never twice
    if (!force && !forceNext && !deferred && deferWhenBusy) {
      deferred = true;
      return false;
    }
    deferred = false;
    forceNext = false;

    mainCam.updateMatrixWorld();
    mainCam.getWorldDirection(_camForward);

    mirrorCam.fov = mainCam.fov + 8;
    mirrorCam.aspect = mainCam.aspect;
    mirrorCam.near = mainCam.near;
    mirrorCam.far = mainCam.far;
    mirrorCam.updateProjectionMatrix();

    mirrorCam.position.set(mainCam.position.x, -mainCam.position.y, mainCam.position.z);
    _lookTarget.set(
      mainCam.position.x + _camForward.x * 12,
      -(mainCam.position.y + _camForward.y * 12),
      mainCam.position.z + _camForward.z * 12
    );
    mirrorCam.up.set(0, 1, 0);
    mirrorCam.lookAt(_lookTarget);
    mirrorCam.updateMatrixWorld();

    textureMatrix.copy(BIAS_MATRIX);
    textureMatrix.multiply(mirrorCam.projectionMatrix);
    textureMatrix.multiply(mirrorCam.matrixWorldInverse);

    // Small particles, grass, shore rocks, rod and the aim ring are skipped in the mirror pass
    const hideN = hideOnReflect.length;
    for (let i = 0; i < hideN; i++) {
      _hiddenPrev[i] = hideOnReflect[i].visible;
      hideOnReflect[i].visible = false;
    }
    mesh.visible = false;

    const prevRT = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevShadowEnabled = renderer.shadowMap.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevShadowFlag = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false; // never evaluate/render shadows in the mirror pass
    renderer.clippingPlanes = _clipPlanes;
    renderer.setRenderTarget(reflectionRT);
    renderer.clear();
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(prevRT);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.enabled = prevShadowEnabled;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.shadowMap.needsUpdate = prevShadowFlag;

    mesh.visible = true;
    for (let i = 0; i < hideN; i++) {
      hideOnReflect[i].visible = _hiddenPrev[i];
    }
    return true;
  }

  function setReflectionMode(mode: 0 | 1 | 2) {
    if (uniforms.uReflMode.value !== mode) {
      uniforms.uReflMode.value = mode;
      if (mode === 2) forceNext = true; // RT may hold stale pixels from before: refresh on the very next frame
    }
  }

  function setReflectionRes(res: number) {
    const r = Math.max(128, Math.min(1024, Math.round(res)));
    if (r === reflRes) return;
    reflRes = r;
    reflectionRT.setSize(r, r);
    forceNext = true;
  }

  function updateUniforms(params: {
    time: number;
    wind: number;
    windDir: number;
    rtEnabled: boolean;
    ptEnabled: boolean;
    detail?: number;
    linearOutput: boolean;
    waterColor: THREE.Color;
    deepColor: THREE.Color;
    skyHorizon: THREE.Color;
    skyZenith: THREE.Color;
    sunDir: THREE.Vector3;
    sunColor: THREE.Color;
    sunIntensity: number;
    moonDir: THREE.Vector3;
    moonIntensity: number;
    boatPos: THREE.Vector2;
    farBoatWake?: THREE.Vector4;
    bobberPos?: THREE.Vector3;
    lineEntry?: THREE.Vector4;
    cloudCoverage?: number;
    fogColor: THREE.Color;
    fogDensity: number;
    isWinter: boolean;
  }) {
    uniforms.uTime.value = params.time;
    uniforms.uWind.value = params.wind;
    uniforms.uWindDir.value = params.windDir;
    uniforms.uRtEnabled.value = params.rtEnabled ? 1 : 0;
    uniforms.uPtEnabled.value = params.ptEnabled ? 1 : 0;
    uniforms.uDetail.value = params.detail ?? 0.72;
    uniforms.uLinearOutput.value = params.linearOutput ? 1 : 0;
    uniforms.uWaterColor.value.copy(params.waterColor);
    uniforms.uDeepColor.value.copy(params.deepColor);
    uniforms.uSkyHorizon.value.copy(params.skyHorizon);
    uniforms.uSkyZenith.value.copy(params.skyZenith);
    uniforms.uSunDir.value.copy(params.sunDir);
    uniforms.uSunColor.value.copy(params.sunColor);
    uniforms.uSunIntensity.value = params.sunIntensity;
    uniforms.uMoonDir.value.copy(params.moonDir);
    uniforms.uMoonIntensity.value = params.moonIntensity;
    uniforms.uBoatPos.value.copy(params.boatPos);
    if (params.farBoatWake) uniforms.uFarBoatWake.value.copy(params.farBoatWake);
    if (params.bobberPos) {
      uniforms.uBobberPos.value.copy(params.bobberPos);
    } else {
      uniforms.uBobberPos.value.set(0, 0, 0);
    }
    if (params.lineEntry) {
      uniforms.uLineEntry.value.copy(params.lineEntry);
    } else {
      uniforms.uLineEntry.value.set(0, 0, 0, 0);
    }
    if (params.cloudCoverage !== undefined) uniforms.uCloudCoverage.value = params.cloudCoverage;
    uniforms.uFogColor.value.copy(params.fogColor);
    uniforms.uFogDensity.value = params.fogDensity;
    uniforms.uIsWinter.value = params.isWinter ? 1 : 0;
  }

  function resize(_width: number, _height: number, swGl: boolean, _quality: GfxQuality = 'medium') {
    // The mirror RT is a fixed small square (set via setReflectionRes), independent of the screen size.
    if (swGl) setReflectionRes(256);
  }

  function dispose() {
    geo.dispose();
    material.dispose();
    reflectionRT.dispose();
  }

  return {
    mesh,
    material,
    reflectionRT,
    mirrorCam,
    textureMatrix,
    triggerRipple,
    updateReflection,
    setReflectionMode,
    setReflectionRes,
    updateUniforms,
    resize,
    dispose,
  };
}
