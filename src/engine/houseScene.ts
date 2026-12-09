import * as THREE from 'three';
import type { HouseState } from '../game/types';
import { stdMat } from './models';
import {
  disposePbrSet,
  enableEonDiffuse,
  makeBrushedMetalTextures,
  makeFabricWeaveTextures,
  makeHaloTexture,
  makeRugTexture,
  makeStoneTextures,
  makeWoodTextures,
  type PbrTextureSet,
} from './textures';

export interface HouseEnvironment {
  originX: number;
  root: THREE.Group;
  syncState: (house: HouseState, seasonIdx: number, ptEnabled: boolean) => void;
  setTextureQuality: (texSize: number) => void;
  setActive: (active: boolean) => void;
  update: (dt: number, t: number, seasonIdx: number) => void;
}

function makePcScreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, '#071c30');
    grad.addColorStop(1, '#0c3554');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Sonar grid lines
    ctx.strokeStyle = 'rgba(76, 224, 255, 0.18)';
    ctx.lineWidth = 2;
    for (let x = 32; x < 512; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 32; y < 256; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Bite activity curve
    ctx.strokeStyle = '#5ef0a8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 20; x <= 492; x += 12) {
      const y = 148 - Math.sin(x * 0.025) * 42 - Math.cos(x * 0.011) * 24;
      if (x === 20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Header bar & fish blip dots
    ctx.fillStyle = '#4ce0ff';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('RYBAK OS · ЭХОЛОТ И ПРОГНОЗ КЛЁВА', 24, 40);
    for (const [bx, by] of [
      [150, 128],
      [285, 92],
      [390, 144],
    ]) {
      ctx.fillStyle = '#ffd859';
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHouseEnvironment(
  scene: THREE.Scene,
  maxAniso = 4,
  texSize = 512,
  isSoftwareGl = false
): HouseEnvironment {
  const HX = -500;
  const root = new THREE.Group();
  root.position.set(HX, 0, 0);
  scene.add(root);

  let wallWood: PbrTextureSet = makeWoodTextures('#7d5a3b', '#6d4d31', '#382412', 4, 2, maxAniso, texSize);
  let floorWood: PbrTextureSet = makeWoodTextures('#5d3e24', '#4e331c', '#241409', 5, 5, maxAniso, texSize);
  let stoneTex: PbrTextureSet = makeStoneTextures(maxAniso, texSize);
  let metalTex: PbrTextureSet = makeBrushedMetalTextures('#c4cfd8', 2, 2, maxAniso, texSize);
  const fabricTex = makeFabricWeaveTextures('#ffffff', 5, 5, maxAniso, 256);
  const rugTex = makeRugTexture(maxAniso);
  const haloTex = makeHaloTexture();
  const pcScreenTex = makePcScreenTexture();

  // Interior lighting rig (downward SpotLight key handles real shadows cleanly on mobile GL)
  const ceilingLight = new THREE.PointLight(0xffe1b0, 0, 28, 1);
  ceilingLight.position.set(0, 4.4, 0.2);
  root.add(ceilingLight);

  const keyShadowSpot = new THREE.SpotLight(0xffe6bd, 0, 24, 1.18, 0.72, 1);
  keyShadowSpot.position.set(0, 5.15, 0.35);
  keyShadowSpot.target.position.set(0, 0.2, -1.6);
  keyShadowSpot.castShadow = !isSoftwareGl;
  keyShadowSpot.shadow.mapSize.set(512, 512);
  keyShadowSpot.shadow.bias = -0.0008;
  keyShadowSpot.shadow.normalBias = 0.025;
  keyShadowSpot.shadow.camera.near = 0.5;
  keyShadowSpot.shadow.camera.far = 16;
  root.add(keyShadowSpot, keyShadowSpot.target);

  const fireLight = new THREE.PointLight(0xff8433, 0, 16, 1);
  fireLight.position.set(-4.3, 1.4, -4.3);
  root.add(fireLight);

  const pcGlowLight = new THREE.PointLight(0x45d8ff, 0, 10, 1);
  pcGlowLight.position.set(3.2, 1.8, -3.2);
  root.add(pcGlowLight);

  const aquaGlowLight = new THREE.PointLight(0x4de6ff, 0, 10, 1);
  aquaGlowLight.position.set(-0.2, 2.0, -4.7);
  root.add(aquaGlowLight);

  const ptSunFill = new THREE.PointLight(0xffdfb0, 0, 18, 1);
  ptSunFill.position.set(-1.6, 2.8, -2.8);
  root.add(ptSunFill);

  // Architectural shell (14m x 5.6m x 12m)
  const wallMat = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: wallWood.map,
      bumpMap: wallWood.bumpMap,
      bumpScale: 0.032,
      roughnessMap: wallWood.roughnessMap,
      roughness: 0.82,
      side: THREE.BackSide,
    }),
    0.84
  );
  const shell = new THREE.Mesh(new THREE.BoxGeometry(14, 5.6, 12), wallMat);
  shell.position.set(0, 2.8, 0);
  shell.receiveShadow = true;
  root.add(shell);

  const floorMat = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: floorWood.map,
      bumpMap: floorWood.bumpMap,
      bumpScale: 0.026,
      roughnessMap: floorWood.roughnessMap,
      roughness: 0.68,
      metalness: 0.04,
    }),
    0.72
  );
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 12).rotateX(-Math.PI / 2), floorMat);
  floor.position.y = 0.01;
  floor.receiveShadow = true;
  root.add(floor);

  const timberMat = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0x9b7048,
      map: floorWood.map,
      bumpMap: floorWood.bumpMap,
      bumpScale: 0.02,
      roughnessMap: floorWood.roughnessMap,
      roughness: 0.8,
    }),
    0.82
  );
  const stoneMat = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: stoneTex.map,
      bumpMap: stoneTex.bumpMap,
      bumpScale: 0.045,
      roughnessMap: stoneTex.roughnessMap,
      roughness: 0.9,
    }),
    0.92
  );
  const brushedSteelMat = new THREE.MeshPhysicalMaterial({
    color: 0xbcc6d0,
    map: metalTex.map,
    bumpMap: metalTex.bumpMap,
    bumpScale: 0.008,
    roughnessMap: metalTex.roughnessMap,
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: 0.4,
  });
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd6a64c,
    map: metalTex.map,
    bumpMap: metalTex.bumpMap,
    bumpScale: 0.006,
    roughnessMap: metalTex.roughnessMap,
    roughness: 0.22,
    metalness: 0.88,
    clearcoat: 0.45,
  });

  // Base hanging Edison bulb (always present)
  const baseCord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.2, 6), stdMat(0x1b1d20, 0.8));
  baseCord.position.set(0, 5.0, -0.4);
  const baseBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0xffe6aa,
      emissive: 0xffc668,
      emissiveIntensity: 2.1,
      roughness: 0.2,
    })
  );
  baseBulb.position.set(0, 4.4, -0.4);
  root.add(baseCord, baseBulb);

  // Level 1+: Woven Rug + Window overlooking the Lake
  const lv1Grp = new THREE.Group();
  root.add(lv1Grp);
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 3.4).rotateX(-Math.PI / 2),
    enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: rugTex,
        bumpMap: fabricTex.bumpMap,
        bumpScale: 0.015,
        roughness: 0.92,
        sheen: 0.65,
        sheenRoughness: 0.88,
        sheenColor: new THREE.Color(0x9ac6d8),
      }),
      0.92
    )
  );
  rug.position.set(0, 0.03, -0.4);
  rug.receiveShadow = true;
  lv1Grp.add(rug);

  const houseWin = new THREE.Group();
  houseWin.position.set(-2.0, 2.75, -5.92);
  root.add(houseWin);
  const winSky = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 1.8),
    new THREE.MeshStandardMaterial({
      color: 0x6cb5e4,
      emissive: 0x5aa6d8,
      emissiveIntensity: 0.72,
      roughness: 0.8,
    })
  );
  const winLake = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.72),
    new THREE.MeshStandardMaterial({
      color: 0x1b6282,
      emissive: 0x16526d,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.2,
    })
  );
  winLake.position.set(0, -0.54, 0.01);
  houseWin.add(winSky, winLake);
  for (const fx of [-1.3, 0, 1.3]) {
    houseWin.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.9, 0.09), timberMat).translateX(fx).translateZ(0.04));
  }
  for (const fy of [-0.9, 0, 0.9]) {
    houseWin.add(new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.09, 0.1), timberMat).translateY(fy).translateZ(0.04));
  }

  // Exit front door (z = +5.92) + braided doormat so roaming players clearly see the way out
  const exitDoor = new THREE.Group();
  exitDoor.position.set(0, 0, 5.91);
  root.add(exitDoor);
  exitDoor.add(new THREE.Mesh(new THREE.BoxGeometry(1.36, 2.48, 0.14), timberMat).translateY(1.24));
  exitDoor.add(new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.26, 0.18), stdMat(0x4f3018, 0.72)).translateY(1.2));
  exitDoor.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), brassMat).translateX(0.38).translateY(1.12).translateZ(-0.11));
  const doorMat = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.78), stdMat(0x7c5c38, 0.95));
  doorMat.position.set(0, 0.025, 5.18);
  root.add(doorMat);

  // Volumetric window sunbeam shaft & golden floor sun patch visible in Path Tracing (PT)
  const ptSunBeam = new THREE.Group();
  root.add(ptSunBeam);
  const sunConeMat = new THREE.MeshBasicMaterial({
    color: 0xffe4a8,
    transparent: true,
    opacity: 0.11,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sunCone = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 1.85, 5.1, 18, 1, true), sunConeMat);
  sunCone.position.set(-1.6, 1.48, -3.55);
  sunCone.rotation.x = 0.72;
  sunCone.rotation.z = -0.14;
  const sunFloorPatch = new THREE.Mesh(
    new THREE.PlaneGeometry(2.9, 2.4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0xffdf9c,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  sunFloorPatch.position.set(-1.35, 0.04, -2.0);
  ptSunBeam.add(sunCone, sunFloorPatch);

  // Level 2+: Ceiling Beams & Cozy Fireplace
  const lv2Grp = new THREE.Group();
  root.add(lv2Grp);
  for (let bx = -4.5; bx <= 4.5; bx += 3) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 12), timberMat);
    beam.position.set(bx, 5.45, 0);
    lv2Grp.add(beam);
  }
  const fpGrp = new THREE.Group();
  fpGrp.position.set(-4.65, 0, -4.65);
  fpGrp.rotation.y = 0.62;
  lv2Grp.add(fpGrp);
  fpGrp.add(new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.95, 1.05), stoneMat).translateY(0.98));
  fpGrp.add(new THREE.Mesh(new THREE.BoxGeometry(1.05, 3.6, 0.78), stoneMat).translateY(3.75));
  fpGrp.add(new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 1.18), timberMat).translateY(2.0).translateZ(0.05));
  fpGrp.add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 0.45), stdMat(0x160e0a, 0.95)).translateY(0.48).translateZ(0.32));
  const fpFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.55, 8),
    new THREE.MeshStandardMaterial({
      color: 0xff8c28,
      emissive: 0xff6210,
      emissiveIntensity: 2.0,
      roughness: 0.3,
    })
  );
  fpFlame.position.set(0, 0.42, 0.42);
  fpGrp.add(fpFlame);

  // Level 3: Brass Chandelier + Extra Lake Panorama Accent
  const lv3Grp = new THREE.Group();
  root.add(lv3Grp);
  const chand = new THREE.Group();
  chand.position.set(0, 4.45, -0.4);
  chand.add(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 8, 24).rotateX(Math.PI / 2), brassMat));
  const chandBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe8b0,
    emissive: 0xffcc68,
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), chandBulbMat);
    b.position.set(Math.cos(a) * 0.55, 0.08, Math.sin(a) * 0.55);
    chand.add(b);
  }
  const chandHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      color: 0xffd284,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  chandHalo.scale.set(2.4, 2.4, 1);
  chand.add(chandHalo);
  lv3Grp.add(chand);

  // =========================================================================
  // Furniture: BED (Left Wall, cleanly inside wide view)
  // =========================================================================
  const bedT1 = new THREE.Group();
  bedT1.position.set(-3.75, 0, -2.5);
  bedT1.rotation.y = 0.18;
  root.add(bedT1);
  bedT1.add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 2.05), stdMat(0x475c3c, 0.9)).translateY(0.24));
  bedT1.add(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.4), stdMat(0xdce6ed, 0.85)).translateY(0.46).translateZ(-0.75));

  const bedT2 = new THREE.Group();
  bedT2.position.set(-3.75, 0, -2.5);
  bedT2.rotation.y = 0.18;
  root.add(bedT2);
  bedT2.add(new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.38, 2.25), timberMat).translateY(0.24));
  bedT2.add(new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.95, 0.12), timberMat).translateY(0.55).translateZ(-1.08));
  bedT2.add(new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.22, 2.08), stdMat(0x2d5478, 0.84)).translateY(0.48));
  bedT2.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.42), stdMat(0xf2efe8, 0.88)).translateY(0.64).translateZ(-0.78));

  const bedT3 = new THREE.Group();
  bedT3.position.set(-3.7, 0, -2.5);
  bedT3.rotation.y = 0.18;
  root.add(bedT3);
  bedT3.add(new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.44, 2.35), stdMat(0x4b2b15, 0.72)).translateY(0.24));
  bedT3.add(new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.15, 0.14), stdMat(0x4b2b15, 0.72)).translateY(0.62).translateZ(-1.12));
  bedT3.add(new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 2.15), stdMat(0x9a362c, 0.82)).translateY(0.52));
  bedT3.add(new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.18, 0.44), stdMat(0xf8f4ec, 0.86)).translateY(0.72).translateZ(-0.8));
  bedT3.add(new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.56, 0.48), timberMat).translateX(1.25).translateY(0.28).translateZ(-0.85));
  bedT3.add(
    new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.22, 12),
      new THREE.MeshStandardMaterial({
        color: 0xffd98c,
        emissive: 0xffb84c,
        emissiveIntensity: 0.9,
        roughness: 0.5,
      })
    )
      .translateX(1.25)
      .translateY(0.76)
      .translateZ(-0.85)
  );

  // =========================================================================
  // Furniture: PC / COMPUTER DESK (Back-Right)
  // =========================================================================
  const pcScrMat = new THREE.MeshStandardMaterial({
    map: pcScreenTex,
    emissiveMap: pcScreenTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.75,
    roughness: 0.14,
    metalness: 0.1,
  });

  const pcT1 = new THREE.Group();
  pcT1.position.set(3.2, 0, -4.15);
  pcT1.rotation.y = -0.34;
  root.add(pcT1);
  pcT1.add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.78), timberMat).translateY(0.76));
  for (const lx of [-0.6, 0.6]) {
    for (const lz of [-0.3, 0.3]) {
      pcT1.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 8), brushedSteelMat).translateX(lx).translateY(0.375).translateZ(lz));
    }
  }
  const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.32), brushedSteelMat);
  laptopBase.position.set(0, 0.82, 0.05);
  const laptopLid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.025), stdMat(0x28303a, 0.3, 0.8));
  laptopLid.position.set(0, 0.96, -0.1);
  laptopLid.rotation.x = -0.22;
  const laptopScr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.25), pcScrMat);
  laptopScr.position.set(0, 0.96, -0.084);
  laptopScr.rotation.x = -0.22;
  pcT1.add(laptopBase, laptopLid, laptopScr);

  const pcT2 = new THREE.Group();
  pcT2.position.set(3.2, 0, -4.15);
  pcT2.rotation.y = -0.34;
  root.add(pcT2);
  pcT2.add(new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.09, 0.88), stdMat(0x38281c, 0.55)).translateY(0.76));
  for (const lx of [-0.8, 0.8]) {
    pcT2.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 0.78), stdMat(0x1e242c, 0.4, 0.7)).translateX(lx).translateY(0.38));
  }
  const mon1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.05), stdMat(0x161a20, 0.25, 0.6));
  mon1.position.set(-0.08, 1.18, -0.22);
  const mon1Scr = new THREE.Mesh(new THREE.PlaneGeometry(0.89, 0.5), pcScrMat);
  mon1Scr.position.set(-0.08, 1.18, -0.19);
  const tower2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.52, 0.48), brushedSteelMat);
  tower2.position.set(0.62, 1.06, -0.1);
  const towerLed2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.42, 0.46),
    new THREE.MeshStandardMaterial({
      color: 0x38e2ff,
      emissive: 0x22ccff,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    })
  );
  towerLed2.position.set(0.49, 1.06, -0.1);
  const kb2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.025, 0.18),
    new THREE.MeshStandardMaterial({
      color: 0x38d8ff,
      emissive: 0x22b8e8,
      emissiveIntensity: 1.1,
      roughness: 0.3,
    })
  );
  kb2.position.set(-0.12, 0.82, 0.16);
  const chair2 = new THREE.Group();
  chair2.position.set(-0.46, 0, 0.86);
  chair2.rotation.y = 0.62;
  chair2.add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.44, 8), brushedSteelMat).translateY(0.22));
  chair2.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.48), stdMat(0x284e78, 0.75)).translateY(0.46));
  chair2.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.1), stdMat(0x284e78, 0.75)).translateY(0.82).translateZ(0.2));
  pcT2.add(mon1, mon1Scr, tower2, towerLed2, kb2, chair2);

  const pcT3 = new THREE.Group();
  pcT3.position.set(3.2, 0, -4.15);
  pcT3.rotation.y = -0.34;
  root.add(pcT3);
  pcT3.add(new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.09, 0.94), stdMat(0x20262e, 0.32, 0.4)).translateY(0.76));
  for (const lx of [-0.96, 0.96]) {
    pcT3.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.75, 0.84), brushedSteelMat).translateX(lx).translateY(0.38));
  }
  const mLeft = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.48, 0.05), stdMat(0x14181e, 0.25, 0.65));
  mLeft.position.set(-0.52, 1.16, -0.2);
  mLeft.rotation.y = 0.18;
  const mLeftScr = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.42), pcScrMat);
  mLeftScr.position.set(-0.52, 1.16, -0.172);
  mLeftScr.rotation.y = 0.18;
  const mRight = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.48, 0.05), stdMat(0x14181e, 0.25, 0.65));
  mRight.position.set(0.32, 1.16, -0.22);
  mRight.rotation.y = -0.14;
  const mRightScr = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.42), pcScrMat);
  mRightScr.position.set(0.32, 1.16, -0.192);
  mRightScr.rotation.y = -0.14;
  const tower3 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.56, 0.5), brushedSteelMat);
  tower3.position.set(0.84, 1.08, -0.06);
  const rgbStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.48, 0.46),
    new THREE.MeshStandardMaterial({
      color: 0xff62d8,
      emissive: 0xff42c8,
      emissiveIntensity: 1.75,
      roughness: 0.2,
    })
  );
  rgbStrip.position.set(0.7, 1.08, -0.06);
  const chair3 = new THREE.Group();
  chair3.position.set(-0.46, 0, 0.88);
  chair3.rotation.y = 0.62;
  chair3.add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.44, 8), brushedSteelMat).translateY(0.22));
  chair3.add(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.52), stdMat(0x1e242c, 0.5)).translateY(0.46));
  chair3.add(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.82, 0.12), stdMat(0xd6482c, 0.6)).translateY(0.88).translateZ(0.22));
  pcT3.add(mLeft, mLeftScr, mRight, mRightScr, tower3, rgbStrip, chair3);

  // =========================================================================
  // Furniture: KITCHEN (Left-Front Angle, visible in studio panorama)
  // =========================================================================
  const kitGrp = new THREE.Group();
  kitGrp.position.set(-4.35, 0, -0.15);
  kitGrp.rotation.y = 1.08;
  root.add(kitGrp);
  const kitCounter = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.92, 0.78), timberMat);
  kitCounter.position.y = 0.46;
  const kitTop = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.84), stdMat(0xc4b59b, 0.38));
  kitTop.position.y = 0.96;
  const kitKettle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.22, 12), brushedSteelMat);
  kitKettle.position.set(-0.45, 1.11, 0);
  const kitCupboard = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.8, 0.4), timberMat);
  kitCupboard.position.set(0, 2.25, -0.18);
  const kitOvenGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 0.36),
    new THREE.MeshStandardMaterial({
      color: 0xff9438,
      emissive: 0xff7818,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    })
  );
  kitOvenGlow.position.set(0.45, 0.48, 0.4);
  kitGrp.add(kitCounter, kitTop, kitKettle, kitCupboard, kitOvenGlow);

  // =========================================================================
  // Furniture: TROPHY WALL & AQUARIUM (Center-Back)
  // =========================================================================
  const trophyT1 = new THREE.Group();
  trophyT1.position.set(0.2, 2.55, -5.82);
  root.add(trophyT1);
  trophyT1.add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.54, 0.08), timberMat));
  const pikeT = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 8),
    new THREE.MeshPhysicalMaterial({ color: 0x4c733d, roughness: 0.25, metalness: 0.35, clearcoat: 0.9 })
  );
  pikeT.scale.set(2.3, 0.55, 0.45);
  pikeT.position.z = 0.1;
  trophyT1.add(pikeT);

  const aquaGrp = new THREE.Group();
  aquaGrp.position.set(0.15, 0, -5.15);
  root.add(aquaGrp);
  aquaGrp.add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.98, 0.86), stdMat(0x283440, 0.6)).translateY(0.49));
  aquaGrp.add(new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.12, 0.72), stdMat(0xb6a47c, 0.95)).translateY(1.04));
  const aquaGlass = new THREE.Mesh(
    new THREE.BoxGeometry(2.34, 1.05, 0.8),
    new THREE.MeshPhysicalMaterial({
      color: 0x4ee2ff,
      transparent: true,
      opacity: 0.34, // cheap translucent glass: real transmission re-renders the whole scene
      transmission: 0,
      ior: 1.5,
      thickness: 0.22,
      roughness: 0.05,
      clearcoat: 1,
      depthWrite: false,
    })
  );
  aquaGlass.position.y = 1.54;
  aquaGrp.add(aquaGlass);
  const houseFish: Array<{ m: THREE.Mesh; ph: number; baseY: number }> = [];
  for (let i = 0; i < 6; i++) {
    const f = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 10, 8),
      new THREE.MeshPhysicalMaterial({
        color: [0xff7b33, 0xffe044, 0x44ffaa, 0xff66b5, 0x55d8ff, 0xffb84d][i],
        roughness: 0.24,
        metalness: 0.35,
        clearcoat: 0.9,
      })
    );
    f.scale.set(1.9, 0.72, 0.45);
    const baseY = 1.24 + (i % 3) * 0.22;
    f.position.set((i - 2.5) * 0.34, baseY, (i % 2 ? 1 : -1) * 0.12);
    aquaGrp.add(f);
    houseFish.push({ m: f, ph: i * 1.15, baseY });
  }

  // =========================================================================
  // Furniture: SOFA, TV & PLANTS (Right Front Angle)
  // =========================================================================
  const tvGrp = new THREE.Group();
  tvGrp.position.set(4.15, 0, -1.4);
  tvGrp.rotation.y = -1.15;
  root.add(tvGrp);
  // Plush sofa
  tvGrp.add(new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.92), stdMat(0x285675, 0.88)).translateY(0.24));
  tvGrp.add(new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.56, 0.22), stdMat(0x285675, 0.88)).translateY(0.65).translateZ(-0.35));
  for (const sx of [-0.94, 0.94]) {
    tvGrp.add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.52, 0.92), stdMat(0x20455e, 0.88)).translateX(sx).translateY(0.48));
  }
  // Potted plant beside sofa
  tvGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.38, 12), stdMat(0xb65d38, 0.75)).translateX(1.38).translateY(0.19));
  for (let pi = 0; pi < 5; pi++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), stdMat(0x368442, 0.7));
    leaf.scale.set(0.65, 1.4, 0.55);
    leaf.position.set(1.38 + Math.sin(pi * 1.3) * 0.15, 0.58 + (pi % 2) * 0.14, Math.cos(pi * 1.3) * 0.15);
    tvGrp.add(leaf);
  }
  // Wall TV
  const tvScreen = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.82, 0.06),
    stdMat(0x161a20, 0.2, 0.6)
  );
  tvScreen.position.set(0, 2.25, -0.45);
  const tvGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.72), pcScrMat);
  tvGlow.position.set(0, 2.25, -0.415);
  tvGrp.add(tvScreen, tvGlow);

  // Seasonal interior decoration in the House
  const hSpring = new THREE.Group();
  root.add(hSpring);
  const hVase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.25, 10), stdMat(0x5cb8d6, 0.25));
  hVase.position.set(-2.0, 1.98, -5.7);
  hSpring.add(hVase);
  hSpring.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshStandardMaterial({
        color: 0xffb2ce,
        emissive: 0x441a2a,
        emissiveIntensity: 0.18,
        roughness: 0.7,
      })
    )
      .translateX(-2.0)
      .translateY(2.18)
      .translateZ(-5.7)
  );

  const hAutumn = new THREE.Group();
  hAutumn.position.set(-1.95, 0.18, -4.95);
  root.add(hAutumn);
  const pumpBody = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), stdMat(0xe86a18, 0.58));
  pumpBody.scale.set(1.2, 0.85, 1.2);
  hAutumn.add(pumpBody);
  hAutumn.add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.12, 6), stdMat(0x3a5220, 0.85)).translateY(0.21));
  hAutumn.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.05, 0.03),
      new THREE.MeshStandardMaterial({
        color: 0xffd152,
        emissive: 0xffa820,
        emissiveIntensity: 1.5,
        roughness: 0.3,
      })
    )
      .translateY(0.03)
      .translateZ(0.26)
  );

  const hWinter = new THREE.Group();
  root.add(hWinter);
  for (let tier = 0; tier < 3; tier++) {
    hWinter.add(new THREE.Mesh(new THREE.ConeGeometry(0.48 - tier * 0.12, 0.64, 8), stdMat(0x185828, 0.8)).translateX(-3.1).translateY(0.36 + tier * 0.38).translateZ(-4.7));
  }
  hWinter.add(
    new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffe44d,
        emissive: 0xffcf20,
        emissiveIntensity: 1.8,
        roughness: 0.22,
      })
    )
      .translateX(-3.1)
      .translateY(1.56)
      .translateZ(-4.7)
  );

  let houseActive = false;
  let ptBounce = false;
  let cachedState: HouseState = {
    level: 0,
    items: { bed: 0, pc: 0, kitchen: 0, trophyWall: 0, tv: 0 },
    pcForecastBoost: 0,
    pcLastUsedAt: 0,
  };

  function setTextureQuality(nextTexSize: number) {
    const oldWall = wallWood;
    const oldFloor = floorWood;
    const oldStone = stoneTex;
    const oldMetal = metalTex;

    wallWood = makeWoodTextures('#7d5a3b', '#6d4d31', '#382412', 4, 2, maxAniso, nextTexSize);
    floorWood = makeWoodTextures('#5d3e24', '#4e331c', '#241409', 5, 5, maxAniso, nextTexSize);
    stoneTex = makeStoneTextures(maxAniso, nextTexSize);
    metalTex = makeBrushedMetalTextures('#c4cfd8', 2, 2, maxAniso, nextTexSize);

    wallMat.map = wallWood.map;
    wallMat.bumpMap = wallWood.bumpMap;
    wallMat.roughnessMap = wallWood.roughnessMap;
    wallMat.needsUpdate = true;

    floorMat.map = floorWood.map;
    floorMat.bumpMap = floorWood.bumpMap;
    floorMat.roughnessMap = floorWood.roughnessMap;
    floorMat.needsUpdate = true;

    timberMat.map = floorWood.map;
    timberMat.bumpMap = floorWood.bumpMap;
    timberMat.roughnessMap = floorWood.roughnessMap;
    timberMat.needsUpdate = true;

    stoneMat.map = stoneTex.map;
    stoneMat.bumpMap = stoneTex.bumpMap;
    stoneMat.roughnessMap = stoneTex.roughnessMap;
    stoneMat.needsUpdate = true;

    for (const m of [brushedSteelMat, brassMat]) {
      m.map = metalTex.map;
      m.bumpMap = metalTex.bumpMap;
      m.roughnessMap = metalTex.roughnessMap;
      m.needsUpdate = true;
    }

    disposePbrSet(oldWall);
    disposePbrSet(oldFloor);
    disposePbrSet(oldStone);
    disposePbrSet(oldMetal);
  }

  function syncLights() {
    const ptMul = ptBounce ? 1.32 : 1.0;
    const lvMul = 1 + cachedState.level * 0.14;
    ceilingLight.intensity = houseActive ? 2.4 * ptMul * lvMul : 0;
    keyShadowSpot.intensity = houseActive ? 2.1 * ptMul * lvMul : 0;
    keyShadowSpot.castShadow = houseActive && !isSoftwareGl;
    fireLight.intensity = houseActive && cachedState.level >= 2 ? 3.3 * ptMul : 0;
    pcGlowLight.intensity = houseActive && cachedState.items.pc >= 2 ? 1.75 * ptMul : 0;
    aquaGlowLight.intensity = houseActive && cachedState.items.trophyWall >= 2 ? 1.85 * ptMul : 0;
    ptSunFill.intensity = houseActive && ptBounce ? 2.45 : 0;
    ptSunBeam.visible = houseActive && ptBounce;
    // Zero-intensity lights still cost shader time everywhere: hide every light that is off.
    ceilingLight.visible = houseActive;
    keyShadowSpot.visible = houseActive;
    fireLight.visible = fireLight.intensity > 0;
    pcGlowLight.visible = pcGlowLight.intensity > 0;
    aquaGlowLight.visible = aquaGlowLight.intensity > 0;
    ptSunFill.visible = ptSunFill.intensity > 0;
  }

  // Enable interior shadow casting/receiving on furniture (outer wall shell excluded from castShadow)
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || m === shell || m === floor || m === rug || m === sunCone || m === sunFloorPatch || m === aquaGlass) {
      return;
    }
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat && mat.emissiveIntensity > 0.6) return;
    m.castShadow = true;
    m.receiveShadow = true;
  });

  function syncState(house: HouseState, seasonIdx: number, ptEnabled: boolean) {
    cachedState = house;
    ptBounce = ptEnabled;

    lv1Grp.visible = house.level >= 1;
    lv2Grp.visible = house.level >= 2;
    lv3Grp.visible = house.level >= 3;
    baseCord.visible = house.level < 3;
    baseBulb.visible = house.level < 3;

    bedT1.visible = house.items.bed === 1;
    bedT2.visible = house.items.bed === 2;
    bedT3.visible = house.items.bed >= 3;

    pcT1.visible = house.items.pc === 1;
    pcT2.visible = house.items.pc === 2;
    pcT3.visible = house.items.pc >= 3;

    kitGrp.visible = house.items.kitchen >= 1;
    kitCupboard.visible = house.items.kitchen >= 2;
    kitOvenGlow.visible = house.items.kitchen >= 3;

    trophyT1.visible = house.items.trophyWall >= 1;
    aquaGrp.visible = house.items.trophyWall >= 2;

    tvGrp.visible = house.items.tv >= 1;
    tvScreen.visible = house.items.tv >= 2;
    tvGlow.visible = house.items.tv >= 2;

    hSpring.visible = seasonIdx === 0 && house.level >= 1;
    hAutumn.visible = seasonIdx === 2;
    hWinter.visible = seasonIdx === 3;

    // Seasonal window outlook
    const winPalette = [
      [0x7ac7f0, 0x267999],
      [0x6cb5e4, 0x1b6282],
      [0xd98a56, 0x294d5c],
      [0xcce4f5, 0xb8dcf0],
    ][seasonIdx] ?? [0x6cb5e4, 0x1b6282];
    const wSkyMat = winSky.material as THREE.MeshStandardMaterial;
    wSkyMat.color.setHex(winPalette[0]);
    wSkyMat.emissive.setHex(winPalette[0]);
    const wLakeMat = winLake.material as THREE.MeshStandardMaterial;
    wLakeMat.color.setHex(winPalette[1]);
    wLakeMat.emissive.setHex(winPalette[1]);

    syncLights();
  }

  function setActive(active: boolean) {
    houseActive = active;
    syncLights();
  }

  function update(_dt: number, t: number, _seasonIdx: number) {
    if (lv2Grp.visible) {
      fpFlame.scale.set(1 + Math.sin(t * 13) * 0.14, 1 + Math.cos(t * 15) * 0.22, 1);
      fireLight.intensity = (ptBounce ? 3.7 : 2.9) + Math.sin(t * 12) * 0.5;
    }
    if (aquaGrp.visible) {
      for (const f of houseFish) {
        f.m.position.x = Math.sin(t * 1.15 + f.ph) * 0.82;
        f.m.position.y = f.baseY + Math.cos(t * 1.7 + f.ph) * 0.05;
        f.m.rotation.y = Math.cos(t * 1.15 + f.ph) > 0 ? 0 : Math.PI;
      }
    }
  }

  syncState(cachedState, 1, false);

  return {
    originX: HX,
    root,
    syncState,
    setTextureQuality,
    setActive,
    update,
  };
}

