import * as THREE from 'three';
import type { InteractableId, ShopCategory } from '../game/types';
import { stdMat } from './models';
import {
  disposePbrSet,
  enableEonDiffuse,
  makeBrushedMetalTextures,
  makeFabricMaterial,
  makeFabricWeaveTextures,
  makeHaloTexture,
  makeRugTexture,
  makeShopSignTexture,
  makeSkinMaterial,
  makeSkinTextures,
  makeStoneTextures,
  makeWoodTextures,
  type PbrTextureSet,
} from './textures';

export interface ShopEnvironment {
  originX: number;
  root: THREE.Group;
  displayGroup: THREE.Group;
  setDisplayItem: (tab: ShopCategory, tier: number) => void;
  setHighlight: (id: InteractableId | null) => void;
  setSeason: (seasonIdx: number) => void;
  setTextureQuality: (texSize: number) => void;
  triggerNod: (amount?: number) => void;
  setActive: (active: boolean) => void;
  setPtMode: (ptEnabled: boolean) => void;
  update: (dt: number, t: number, seasonIdx: number) => void;
}

export function createShopEnvironment(
  scene: THREE.Scene,
  maxAniso = 4,
  texSize = 512,
  isSoftwareGl = false
): ShopEnvironment {
  const SX = 500;
  const root = new THREE.Group();
  root.position.set(SX, 0, 0);
  scene.add(root);

  let floorWood: PbrTextureSet = makeWoodTextures('#6d4b2d', '#5f4025', '#2a180b', 5, 5, maxAniso, texSize);
  let wallWood: PbrTextureSet = makeWoodTextures('#8c6845', '#7e5c3b', '#47301b', 4, 2, maxAniso, texSize);
  let stoneTex: PbrTextureSet = makeStoneTextures(maxAniso, texSize);
  let metalTex: PbrTextureSet = makeBrushedMetalTextures('#c4cdd6', 2, 2, maxAniso, texSize);
  const fabricTex = makeFabricWeaveTextures('#ffffff', 6, 6, maxAniso, 256);
  const arthurSkinTex = makeSkinTextures(maxAniso, 256);
  const rugTex = makeRugTexture(maxAniso);
  const signTex = makeShopSignTexture(maxAniso);
  const haloTex = makeHaloTexture();

  // Warm interior lighting rig (decay=1 for rich cozy pavilion illumination without washing out)
  const mainLight = new THREE.PointLight(0xffe1ad, 0, 32, 1);
  mainLight.position.set(0, 4.7, 0.8);
  root.add(mainLight);

  const keeperFill = new THREE.PointLight(0xffe8c8, 0, 14, 1);
  keeperFill.position.set(-1.1, 2.55, -0.6);
  root.add(keeperFill);

  const spotLight = new THREE.SpotLight(0x98f2ff, 0, 16, 0.62, 0.58, 1);
  spotLight.position.set(-0.35, 4.2, -0.1);
  spotLight.target.position.set(-0.4, 1.35, -1.85);
  spotLight.castShadow = !isSoftwareGl;
  spotLight.shadow.mapSize.set(512, 512);
  spotLight.shadow.bias = -0.0008;
  spotLight.shadow.normalBias = 0.025;
  spotLight.shadow.camera.near = 0.4;
  spotLight.shadow.camera.far = 14;
  root.add(spotLight, spotLight.target);

  const fireLight = new THREE.PointLight(0xff8433, 0, 18, 1);
  fireLight.position.set(-4.6, 1.4, -4.1);
  root.add(fireLight);

  const fridgeLight = new THREE.PointLight(0x55d8ff, 0, 12, 1);
  fridgeLight.position.set(5.2, 1.9, -2.5);
  root.add(fridgeLight);

  // Pavilion structure: 16m x 14m x 6.2m
  const wallMat = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: wallWood.map,
      bumpMap: wallWood.bumpMap,
      bumpScale: 0.032,
      roughnessMap: wallWood.roughnessMap,
      roughness: 0.78,
      side: THREE.BackSide,
    }),
    0.84
  );
  const shell = new THREE.Mesh(new THREE.BoxGeometry(16, 6.2, 14), wallMat);
  shell.position.set(0, 3.1, 0);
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
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 14).rotateX(-Math.PI / 2), floorMat);
  floor.position.y = 0.01;
  floor.receiveShadow = true;
  root.add(floor);

  // Woven rug (offset >= 0.02 on Y to prevent Z-fighting)
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 3.4).rotateX(-Math.PI / 2),
    enableEonDiffuse(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: rugTex,
        bumpMap: fabricTex.bumpMap,
        bumpScale: 0.015,
        roughness: 0.92,
        sheen: 0.65,
        sheenRoughness: 0.88,
        sheenColor: new THREE.Color(0x96c8d8),
      }),
      0.92
    )
  );
  rug.position.set(0, 0.03, 0.65);
  rug.receiveShadow = true;
  root.add(rug);

  // Timber rafters & columns
  const timberMat = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0x9b7048,
      map: floorWood.map,
      bumpMap: floorWood.bumpMap,
      bumpScale: 0.02,
      roughnessMap: floorWood.roughnessMap,
      roughness: 0.82,
    }),
    0.84
  );
  for (let bx = -6.0; bx <= 6.0; bx += 3.0) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 14), timberMat);
    beam.position.set(bx, 5.85, 0);
    root.add(beam);
  }
  for (const px of [-7.6, 7.6]) {
    for (const pz of [-6.5, -1.5, 3.5]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 6.2, 12), timberMat);
      col.position.set(px, 3.1, pz);
      root.add(col);
    }
  }

  // Hanging brass Edison pendant lamps with physical glass globes
  const pendantMat = new THREE.MeshPhysicalMaterial({
    color: 0xd6a64c,
    map: metalTex.map,
    bumpMap: metalTex.bumpMap,
    bumpScale: 0.006,
    roughnessMap: metalTex.roughnessMap,
    roughness: 0.25,
    metalness: 0.88,
    clearcoat: 0.35,
  });
  const brushedIronMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b444e,
    map: metalTex.map,
    bumpMap: metalTex.bumpMap,
    bumpScale: 0.008,
    roughnessMap: metalTex.roughnessMap,
    roughness: 0.32,
    metalness: 0.88,
    clearcoat: 0.25,
  });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    emissive: 0xffc668,
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });
  const bulbGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xfff8ec,
    transparent: true,
    opacity: 0.35, // cheap translucent glass: real transmission re-renders the whole scene
    transmission: 0,
    ior: 1.5,
    thickness: 0.14,
    roughness: 0.06,
    clearcoat: 1.0,
  });
  for (const lx of [-2.4, 0, 2.4]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.8, 6), stdMat(0x1b1e22, 0.8));
    cord.position.set(lx, 5.1, -1.55);
    root.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 14, 1, true), pendantMat);
    shade.position.set(lx, 4.2, -1.55);
    root.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), bulbMat);
    bulb.position.set(lx, 4.12, -1.55);
    root.add(bulb);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), bulbGlassMat);
    globe.position.set(lx, 4.11, -1.55);
    root.add(globe);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xffc872,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.set(1.5, 1.5, 1);
    halo.position.set(lx, 4.12, -1.55);
    root.add(halo);
  }

  // Rotating ceiling fan
  const shopFan = new THREE.Group();
  shopFan.position.set(0, 5.65, 0.8);
  root.add(shopFan);
  shopFan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.42, 12), brushedIronMat));
  for (let fi = 0; fi < 4; fi++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.03, 0.25), timberMat);
    blade.rotation.y = (fi * Math.PI) / 2;
    blade.position.y = -0.16;
    shopFan.add(blade);
  }

  // Panoramic Lake Window visible on the left timber wall
  const winGroup = new THREE.Group();
  winGroup.position.set(-7.88, 2.7, -3.2);
  winGroup.rotation.y = Math.PI / 2;
  root.add(winGroup);
  const winSky = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 2.3),
    new THREE.MeshStandardMaterial({
      color: 0x2a5678,
      emissive: 0x2a5678,
      emissiveIntensity: 0.7,
      roughness: 0.8,
    })
  );
  winGroup.add(winSky);
  const winMoon = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 16),
    new THREE.MeshStandardMaterial({
      color: 0xffe9b0,
      emissive: 0xffdd94,
      emissiveIntensity: 1.1,
      roughness: 0.4,
    })
  );
  winMoon.position.set(1.1, 0.55, 0.01);
  winGroup.add(winMoon);
  const winLake = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 0.9),
    new THREE.MeshStandardMaterial({
      color: 0x183c54,
      emissive: 0x143348,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.2,
    })
  );
  winLake.position.set(0, -0.7, 0.01);
  winGroup.add(winLake);
  // Window frame mullions
  for (const fx of [-2.2, 0, 2.2]) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 0.12), timberMat);
    mullion.position.set(fx, 0, 0.05);
    winGroup.add(mullion);
  }
  for (const fy of [-1.15, 0, 1.15]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.12, 0.14), timberMat);
    sill.position.set(0, fy, 0.05);
    winGroup.add(sill);
  }

  // Stone hearth fireplace + mounted Trophy Pike plaque
  const stoneMat = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: stoneTex.map,
      bumpMap: stoneTex.bumpMap,
      bumpScale: 0.05,
      roughnessMap: stoneTex.roughnessMap,
      roughness: 0.9,
    }),
    0.92
  );
  const fpGroup = new THREE.Group();
  fpGroup.position.set(-5.3, 0, -5.4);
  fpGroup.rotation.y = 0.48;
  root.add(fpGroup);
  fpGroup.add(new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.2, 1.15), stoneMat).translateY(1.1));
  fpGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.25, 3.8, 0.85), stoneMat).translateY(4.0));
  const mantel = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.16, 1.32), timberMat);
  mantel.position.set(0, 2.22, 0.06);
  fpGroup.add(mantel);
  const fpHearth = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.95, 0.55), stdMat(0x140d0a, 0.95));
  fpHearth.position.set(0, 0.55, 0.35);
  fpGroup.add(fpHearth);
  const fpFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 0.65, 8),
    new THREE.MeshStandardMaterial({
      color: 0xff8822,
      emissive: 0xff6210,
      emissiveIntensity: 2.0,
      roughness: 0.35,
    })
  );
  fpFlame.position.set(0, 0.48, 0.45);
  fpGroup.add(fpFlame);
  const fpFlameInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.42, 7),
    new THREE.MeshStandardMaterial({
      color: 0xffe46b,
      emissive: 0xffcf40,
      emissiveIntensity: 2.5,
      roughness: 0.25,
    })
  );
  fpFlameInner.position.set(0, 0.38, 0.47);
  fpGroup.add(fpFlameInner);

  // Trophy Pike plaque above fireplace
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.52, 0.08), timberMat);
  plaque.position.set(0, 2.85, 0.46);
  fpGroup.add(plaque);
  const trophyBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 12, 8),
    new THREE.MeshPhysicalMaterial({ color: 0x4c733d, roughness: 0.25, metalness: 0.35, clearcoat: 0.9 })
  );
  trophyBody.scale.set(2.3, 0.55, 0.45);
  trophyBody.position.set(0, 2.85, 0.55);
  fpGroup.add(trophyBody);

  // Illuminated Bait & Beverage Fridge on the right
  const fridge = new THREE.Group();
  fridge.position.set(6.2, 0, -3.0);
  fridge.rotation.y = -Math.PI / 2.2;
  root.add(fridge);
  fridge.add(new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.6, 0.95), brushedIronMat).translateY(1.3));
  const fridgeInterior = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.95),
    new THREE.MeshStandardMaterial({
      color: 0x62d9ff,
      emissive: 0x4cd0ff,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    })
  );
  fridgeInterior.position.set(0, 1.45, 0.485);
  fridge.add(fridgeInterior);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const bottle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.24, 8),
        new THREE.MeshPhysicalMaterial({
          color: [0x28b8ff, 0xffe044, 0xff5a42, 0x44ee88][col],
          roughness: 0.14,
          metalness: 0.1,
          clearcoat: 1.0,
        })
      );
      bottle.position.set(-0.36 + col * 0.24, 0.85 + row * 0.55, 0.52);
      fridge.add(bottle);
    }
  }

  // Live-Well Aquarium on the right-rear corner
  const aqua = new THREE.Group();
  aqua.position.set(4.8, 1.25, -5.4);
  aqua.rotation.y = -0.42;
  root.add(aqua);
  aqua.add(new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.2, 0.96), timberMat).translateY(-0.6));
  aqua.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.14, 0.8),
      stdMat(0xb6a47c, 0.95)
    ).translateY(0.08)
  );
  const aquaGlass = new THREE.Mesh(
    new THREE.BoxGeometry(2.42, 1.18, 0.88),
    new THREE.MeshPhysicalMaterial({
      color: 0x5ae4ff,
      transparent: true,
      opacity: 0.32, // cheap translucent glass: real transmission re-renders the whole scene
      transmission: 0,
      ior: 1.5,
      thickness: 0.24,
      roughness: 0.05,
      clearcoat: 1.0,
      depthWrite: false,
    })
  );
  aquaGlass.position.y = 0.58;
  aqua.add(aquaGlass);

  const aquaFish: Array<{ m: THREE.Mesh; ph: number; baseY: number; amp: number }> = [];
  for (let ai = 0; ai < 5; ai++) {
    const af = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 10, 8),
      new THREE.MeshPhysicalMaterial({
        color: [0xff7b33, 0xffee44, 0x44ffaa, 0xff66b5, 0x55d8ff][ai],
        roughness: 0.24,
        metalness: 0.35,
        clearcoat: 0.9,
      })
    );
    af.scale.set(2.0, 0.72, 0.45);
    const baseY = 0.28 + ai * 0.16;
    af.position.set((ai - 2) * 0.42, baseY, (ai % 2 === 0 ? 1 : -1) * 0.15);
    aqua.add(af);
    aquaFish.push({ m: af, ph: ai * 1.4, baseY, amp: 0.72 });
  }

  // Main Glass-Top Display Counter with brass trim & glowing showcase accent
  const counterGroup = new THREE.Group();
  counterGroup.position.set(0, 0, -1.55);
  root.add(counterGroup);

  counterGroup.add(new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.94, 1.5), stdMat(0x263440, 0.55, 0.2)).translateY(0.47));
  const counterTopMat = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: wallWood.map,
      bumpMap: wallWood.bumpMap,
      bumpScale: 0.015,
      roughnessMap: wallWood.roughnessMap,
      roughness: 0.38,
    }),
    0.45
  );
  counterGroup.add(new THREE.Mesh(new THREE.BoxGeometry(6.45, 0.09, 1.62), counterTopMat).translateY(0.98));
  counterGroup.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(6.15, 0.04, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0x4ce0ff,
        emissive: 0x38d4ff,
        emissiveIntensity: 1.35,
        roughness: 0.25,
      })
    ).translateY(0.92).translateZ(0.77)
  );
  // Showcase glowing pad in the center of the counter
  const showcasePad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.62, 0.08, 24),
    brushedIronMat
  );
  showcasePad.position.set(0, 1.05, 0);
  counterGroup.add(showcasePad);
  const showcaseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.016, 8, 32).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x5ce8ff,
      emissive: 0x4ae0ff,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    })
  );
  showcaseRing.position.set(0, 1.09, 0);
  counterGroup.add(showcaseRing);

  // Wall shelves & Rod Rack behind counter
  for (let r = 0; r < 3; r++) {
    const sh = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.09, 0.62), timberMat);
    sh.position.set(0, 1.5 + r * 0.95, -6.5);
    root.add(sh);
    for (let i = 0; i < 9; i++) {
      const geo =
        r === 0
          ? new THREE.CylinderGeometry(0.018, 0.032, 1.15, 8)
          : r === 1
          ? new THREE.TorusGeometry(0.14, 0.04, 8, 16)
          : new THREE.BoxGeometry(0.28, 0.32, 0.2);
      const col = r === 0 ? 0x1f252c : [0xee4433, 0x33cc77, 0xffd633, 0x3399ee][i % 4];
      const it = new THREE.Mesh(geo, stdMat(col, 0.24, r === 1 ? 0.85 : 0.45));
      it.position.set(-2.4 + i * 0.6, 1.56 + r * 0.95 + (r === 0 ? 0.56 : 0.16), -6.5);
      if (r === 0) it.rotation.z = i % 2 ? 0.09 : -0.09;
      root.add(it);
    }
  }

  // Barrel & coiled rope props near counter flanks
  for (const bx of [-3.9, 3.9]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.92, 14), timberMat);
    barrel.position.set(bx, 0.46, -1.75);
    root.add(barrel);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.02, 6, 16).rotateX(Math.PI / 2), brushedIronMat);
    hoop.position.set(bx, 0.75, -1.75);
    root.add(hoop);
  }

  // Walkable shop display stands: Rods & Line rack (-4.15, 1.8), Reel & Sonar showcase (3.65, 1.5), Tourist gear crate (-4.6, 3.8), Exit door (0, 6.92)
  const rodRack = new THREE.Group();
  rodRack.position.set(-4.15, 0, 1.8);
  rodRack.add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 1.05), timberMat).translateY(0.07));
  rodRack.add(new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.92), timberMat).translateY(1.25));
  for (const px of [-0.45, 0.45]) {
    rodRack.add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.25, 8), timberMat).translateX(px).translateY(0.65));
  }
  for (let ri = 0; ri < 4; ri++) {
    const rx = -0.34 + ri * 0.22;
    const rodCol = [0x6e4a2b, 0x2c82d6, 0x1e252c, 0xd89f2c][ri];
    rodRack.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.026, 2.2, 8), stdMat(rodCol, 0.25, 0.65)).translateX(rx).translateY(1.18));
    rodRack.add(new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.024, 6, 12).rotateX(Math.PI / 2), stdMat(0x8be2ff, 0.3)).translateX(rx).translateY(0.22).translateZ(0.26));
  }
  root.add(rodRack);

  const reelShowcase = new THREE.Group();
  reelShowcase.position.set(3.65, 0, 1.5);
  reelShowcase.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.92, 1.05), stdMat(0x283644, 0.55, 0.2)).translateY(0.46));
  reelShowcase.add(new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 1.1), timberMat).translateY(0.96));
  reelShowcase.add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.22, 16).rotateZ(Math.PI / 2), pendantMat).translateX(-0.28).translateY(1.15));
  reelShowcase.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.1), brushedIronMat).translateX(0.28).translateY(1.14));
  reelShowcase.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(0.3, 0.19),
      new THREE.MeshStandardMaterial({ color: 0x18e896, emissive: 0x12d884, emissiveIntensity: 1.05, roughness: 0.2 })
    )
      .translateX(0.28)
      .translateY(1.14)
      .translateZ(0.055)
  );
  root.add(reelShowcase);

  const gearStand = new THREE.Group();
  gearStand.position.set(-4.6, 0, 3.8);
  gearStand.add(new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.78, 1.05), timberMat).translateY(0.39));
  const miniBoat = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.05, 6), stdMat(0x2d6aa4, 0.45));
  miniBoat.rotation.x = Math.PI / 2;
  miniBoat.scale.set(1, 1, 0.45);
  miniBoat.position.set(-0.18, 0.9, 0.05);
  gearStand.add(miniBoat);
  const packMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.26), stdMat(0x3a6440, 0.85));
  packMesh.position.set(0.32, 0.99, -0.05);
  gearStand.add(packMesh);
  root.add(gearStand);

  // Wooden exit door on the rear wall (+Z)
  const exitDoor = new THREE.Group();
  exitDoor.position.set(0, 0, 6.9);
  exitDoor.add(new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.0, 0.18), timberMat).translateY(1.5));
  exitDoor.add(new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.75, 0.12), stdMat(0x3b2615, 0.72)).translateY(1.4));
  exitDoor.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), pendantMat).translateX(0.62).translateY(1.32).translateZ(-0.1));
  exitDoor.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x8ef5b0, emissive: 0x3ad67a, emissiveIntensity: 0.95 })
    )
      .translateY(3.25)
      .translateZ(-0.08)
      .rotateY(Math.PI)
  );
  root.add(exitDoor);

  // Glowing floor interaction rings for walkable stations
  const stationCoords: Array<[InteractableId, number, number]> = [
    ['shop_counter', 0, 0.15],
    ['shop_rods', -3.2, 1.8],
    ['shop_reels', 2.6, 1.5],
    ['shop_food', 4.7, -1.1],
    ['shop_gear', -3.5, 3.8],
    ['shop_exit', 0, 5.75],
  ];
  const stationRings: Partial<Record<InteractableId, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }>> = {};
  for (const [id, sx, sz] of stationCoords) {
    const rMat = new THREE.MeshStandardMaterial({
      color: id === 'shop_exit' ? 0x6ef5a4 : 0x56d8ff,
      emissive: id === 'shop_exit' ? 0x38d87a : 0x2cc4f5,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.45,
      roughness: 0.3,
    });
    const rMesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 28).rotateX(-Math.PI / 2), rMat);
    rMesh.position.set(sx, 0.032, sz);
    root.add(rMesh);
    stationRings[id] = { mesh: rMesh, mat: rMat };
  }
  let highlightedStation: InteractableId | null = null;
  function setHighlight(id: InteractableId | null) {
    highlightedStation = id;
  }

  // Painted + neon sign
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 1.4),
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.52,
      roughness: 0.32,
      metalness: 0.14,
    })
  );
  sign.position.set(0, 4.75, -6.85);
  root.add(sign);

  // Seasonal indoor decorations
  const gCols = [0xff3b3b, 0x3bff6f, 0x3bc8ff, 0xffd93b, 0xff59e6];

  const springGrp = new THREE.Group();
  root.add(springGrp);
  for (const vx of [-2.55, 2.55]) {
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.38, 12), stdMat(0x5cb8d6, 0.25));
    vase.position.set(vx, 1.21, -1.55);
    springGrp.add(vase);
    for (let bi = 0; bi < 7; bi++) {
      const bl = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 8, 6),
        new THREE.MeshStandardMaterial({
          color: bi % 2 ? 0xffa8c8 : 0xffdce8,
          emissive: 0x441a28,
          emissiveIntensity: 0.16,
          roughness: 0.72,
        })
      );
      bl.position.set(vx + Math.sin(bi * 2) * 0.14, 1.52 + (bi % 3) * 0.11, -1.55 + Math.cos(bi * 2) * 0.1);
      springGrp.add(bl);
    }
  }
  // Spring blossom bunting under rafters
  for (let si = -4; si <= 4; si++) {
    const petal = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 7, 6),
      new THREE.MeshStandardMaterial({
        color: si % 2 ? 0xffb3d1 : 0x8be278,
        roughness: 0.74,
      })
    );
    petal.position.set(si * 0.95, 5.25 - Math.cos(si * 0.6) * 0.16, -2.5);
    springGrp.add(petal);
  }

  const summerGrp = new THREE.Group();
  root.add(summerGrp);
  const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.55), stdMat(0x1f8fe0, 0.28, 0.2));
  cooler.position.set(3.2, 0.28, -1.05);
  summerGrp.add(cooler);
  summerGrp.add(new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.09, 0.58), stdMat(0xffffff, 0.22)).translateX(3.2).translateY(0.58).translateZ(-1.05));
  const surf = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.22, 2.6, 12), stdMat(0xffcf44, 0.22));
  surf.scale.set(1, 1, 0.18);
  surf.position.set(-6.4, 1.35, -1.8);
  surf.rotation.z = -0.18;
  summerGrp.add(surf);
  // Nautical life-preserver ring on wall
  const lifeRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.09, 10, 20), stdMat(0xf5f8fa, 0.38));
  lifeRing.position.set(-3.6, 3.6, -6.82);
  summerGrp.add(lifeRing);

  const autumnGrp = new THREE.Group();
  root.add(autumnGrp);
  for (const [px, py, pz, ps] of [
    [-2.45, 1.18, -1.55, 0.22],
    [2.55, 1.15, -1.55, 0.18],
    [-3.4, 0.3, -2.4, 0.36],
  ]) {
    const pmp = new THREE.Mesh(new THREE.SphereGeometry(ps, 12, 10), stdMat(0xe86a18, 0.6));
    pmp.scale.set(1.15, 0.85, 1.15);
    pmp.position.set(px, py, pz);
    autumnGrp.add(pmp);
  }
  // Autumn maple-leaf garland above counter
  for (let ai = -4; ai <= 4; ai++) {
    const leaf = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      stdMat(ai % 2 ? 0xe0581a : 0xeba126, 0.65)
    );
    leaf.position.set(ai * 0.95, 5.25 - Math.cos(ai * 0.6) * 0.16, -2.5);
    autumnGrp.add(leaf);
  }

  const winterGrp = new THREE.Group();
  root.add(winterGrp);
  const sTree = new THREE.Group();
  sTree.position.set(4.1, 0, -2.9);
  winterGrp.add(sTree);
  for (let tier = 0; tier < 4; tier++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(1.05 - tier * 0.22, 1.1, 10), stdMat(0x165228, 0.8));
    c.position.y = 0.7 + tier * 0.68;
    sTree.add(c);
  }
  sTree.add(
    new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffe44d,
        emissive: 0xffd020,
        emissiveIntensity: 1.9,
        roughness: 0.22,
      })
    ).translateY(3.35)
  );
  for (let gi = 0; gi < 18; gi++) {
    const a = gi * 1.7;
    const r = 0.92 - (gi / 18) * 0.75;
    const gCol = gCols[gi % gCols.length];
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 8, 6),
      new THREE.MeshStandardMaterial({
        color: gCol,
        emissive: gCol,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      })
    );
    b.position.set(Math.cos(a) * r, 0.65 + gi * 0.13, Math.sin(a) * r);
    sTree.add(b);
  }
  // Winter stockings on fireplace mantel + pine garland
  for (const sx of [-5.8, -5.2, -4.6]) {
    winterGrp.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.08), stdMat(0xd63232, 0.8)).translateX(sx).translateY(2.02).translateZ(-4.75));
  }
  for (let wi = -4; wi <= 4; wi++) {
    const gCol = gCols[Math.abs(wi) % gCols.length];
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 8, 6),
      new THREE.MeshStandardMaterial({
        color: gCol,
        emissive: gCol,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      })
    );
    bulb.position.set(wi * 0.95, 5.25 - Math.cos(wi * 0.6) * 0.16, -2.5);
    winterGrp.add(bulb);
  }

  // Shopkeeper "Капитан Артур" — seasoned veteran fisherman with SSS skin pores, knit sweater & multi-pocket vest
  const keeper = new THREE.Group();
  const makeArthurSkin = (colorHex: number) =>
    makeSkinMaterial({ color: colorHex, maps: arthurSkinTex, normalScale: 0.5 });
  const makeArthurCloth = (colorHex: number, sheenHex: number, roughness = 0.9) =>
    makeFabricMaterial({ color: colorHex, sheenColor: sheenHex, weave: fabricTex, roughness, bumpScale: 0.016 });

  const kSkin = makeArthurSkin(0xdfa880);
  const kSkinWarm = makeArthurSkin(0xc88962);
  const kSweater = makeArthurCloth(0x1f3a54, 0x769ec4, 0.92);
  const kSweaterRib = makeArthurCloth(0x284969, 0x84add2, 0.88);
  const kVest = makeArthurCloth(0x4b4234, 0xb5a68e, 0.9);
  const kVestPocket = makeArthurCloth(0x5b5040, 0xc2b39c, 0.88);
  const kSilverHair = stdMat(0xd8dfe6, 0.78);
  const kGreyHair = stdMat(0xaeb7c0, 0.82);
  const kBrass = pendantMat;

  // Knit sweater torso + ribbed turtleneck collar + shoulder fullness
  const kTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.31, 0.94, 18), kSweater);
  kTorso.position.y = 0.18;
  keeper.add(kTorso);

  const kCollar = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.048, 10, 18).rotateX(Math.PI / 2), kSweaterRib);
  kCollar.position.set(0, 0.64, 0.01);
  keeper.add(kCollar);

  for (let rib = 0; rib < 4; rib++) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.275 + rib * 0.008, 0.28 + rib * 0.008, 0.035, 16), kSweaterRib);
    band.position.y = 0.02 + rib * 0.14;
    keeper.add(band);
  }

  // Multi-pocket canvas fishing vest + brass buttons & compass pin
  for (const sx of [-0.145, 0.145]) {
    const vestPanel = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.68, 0.37), kVest);
    vestPanel.position.set(sx, 0.22, 0.02);
    keeper.add(vestPanel);

    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.04), kVestPocket);
    lapel.position.set(sx * 0.68, 0.44, 0.2);
    lapel.rotation.z = sx > 0 ? -0.18 : 0.18;
    keeper.add(lapel);

    const lowerPocket = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.05), kVestPocket);
    lowerPocket.position.set(sx * 1.05, 0.05, 0.21);
    keeper.add(lowerPocket);

    const pocketFlap = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.032, 0.056), kVest);
    pocketFlap.position.set(sx * 1.05, 0.11, 0.215);
    keeper.add(pocketFlap);

    const pBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 8).rotateX(Math.PI / 2), kBrass);
    pBtn.position.set(sx * 1.05, 0.09, 0.244);
    keeper.add(pBtn);
  }

  // Embroidered Captain patch + glowing tackle badge
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.025, 14).rotateX(Math.PI / 2), kBrass);
  badge.position.set(0.155, 0.36, 0.215);
  keeper.add(badge);
  keeper.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 8, 8),
      new THREE.MeshStandardMaterial({
        color: 0x4ce0ff,
        emissive: 0x3ad6ff,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      })
    )
      .translateX(0.155)
      .translateY(0.36)
      .translateZ(0.23)
  );

  // Weathered neck
  keeper.add(new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.19, 12), kSkin).translateY(0.7));

  const kHeadGroup = new THREE.Group();
  kHeadGroup.position.y = 0.95;
  keeper.add(kHeadGroup);

  const kHead = new THREE.Mesh(new THREE.SphereGeometry(0.228, 22, 18), kSkin);
  kHead.scale.set(0.94, 1.09, 1.02);
  kHeadGroup.add(kHead);

  // Cheek warmth & subtle smile-line creases
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), kSkinWarm);
    ear.scale.set(0.45, 1.02, 0.72);
    ear.position.set(sx * 0.206, -0.01, -0.02);
    kHeadGroup.add(ear);

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), kSkinWarm);
    cheek.scale.set(1.0, 0.65, 0.45);
    cheek.position.set(sx * 0.105, -0.025, 0.178);
    kHeadGroup.add(cheek);

    // Silver sideburns & curly ear-tufts under cap
    const sideburn = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.16, 0.09), kGreyHair);
    sideburn.position.set(sx * 0.195, -0.01, 0.055);
    kHeadGroup.add(sideburn);

    const templeHair = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), kSilverHair);
    templeHair.scale.set(0.65, 0.95, 1.15);
    templeHair.position.set(sx * 0.185, 0.055, -0.02);
    kHeadGroup.add(templeHair);
  }

  // Back silver hair cuff beneath cap
  const backHair = new THREE.Mesh(
    new THREE.CylinderGeometry(0.224, 0.21, 0.14, 16, 1, false, Math.PI * 0.55, Math.PI * 0.9),
    kGreyHair
  );
  backHair.position.set(0, 0.02, -0.03);
  kHeadGroup.add(backHair);

  // Classic skipper cap with gold braid cord & anchor emblem
  const kCapCrown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.245, 0.232, 0.12, 20),
    makeArthurCloth(0x131f2e, 0x4d6580, 0.8)
  );
  kCapCrown.position.y = 0.14;
  kHeadGroup.add(kCapCrown);

  const kCapBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.234, 0.236, 0.075, 20),
    stdMat(0x0c141f, 0.55)
  );
  kCapBand.position.y = 0.075;
  kHeadGroup.add(kCapBand);

  const capGoldCord = new THREE.Mesh(
    new THREE.TorusGeometry(0.235, 0.011, 8, 22, Math.PI * 0.95).rotateX(Math.PI / 2),
    kBrass
  );
  capGoldCord.rotation.z = -Math.PI * 0.025;
  capGoldCord.position.set(0, 0.092, 0.01);
  kHeadGroup.add(capGoldCord);

  const anchorBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.034, 0), kBrass);
  anchorBadge.scale.set(0.85, 1.15, 0.4);
  anchorBadge.position.set(0, 0.14, 0.232);
  kHeadGroup.add(anchorBadge);

  const kVisor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.265, 0.024, 18, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
    stdMat(0x0c141e, 0.22, 0.25)
  );
  kVisor.position.set(0, 0.055, 0.13);
  kVisor.rotation.x = 0.24;
  kHeadGroup.add(kVisor);

  // Full sculpted multi-part silver-grey sailor beard & thick walrus mustache
  const beardMain = new THREE.Mesh(new THREE.ConeGeometry(0.165, 0.25, 12).rotateX(Math.PI), kSilverHair);
  beardMain.scale.set(1.02, 1.0, 0.68);
  beardMain.position.set(0, -0.2, 0.135);
  kHeadGroup.add(beardMain);

  const beardChin = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10), kGreyHair);
  beardChin.scale.set(1.08, 0.85, 0.75);
  beardChin.position.set(0, -0.135, 0.165);
  kHeadGroup.add(beardChin);

  for (const sx of [-1, 1]) {
    const jawBeard = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), kGreyHair);
    jawBeard.scale.set(0.75, 1.15, 0.85);
    jawBeard.position.set(sx * 0.125, -0.1, 0.13);
    kHeadGroup.add(jawBeard);

    const stache = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.125, 8).rotateZ(sx * 1.28), kSilverHair);
    stache.position.set(sx * 0.062, -0.072, 0.22);
    kHeadGroup.add(stache);
  }

  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 6, 12, Math.PI), stdMat(0xa25042, 0.65));
  smile.position.set(0, -0.095, 0.212);
  smile.rotation.z = Math.PI;
  kHeadGroup.add(smile);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), kSkinWarm);
  nose.scale.set(0.95, 1.08, 1.15);
  nose.position.set(0, -0.015, 0.232);
  kHeadGroup.add(nose);

  // Gold wire-rimmed spectacles over nose bridge + physical glass lenses
  const glassBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.048, 6).rotateZ(Math.PI / 2), kBrass);
  glassBridge.position.set(0, 0.015, 0.246);
  kHeadGroup.add(glassBridge);

  const lensGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff6ff,
    transparent: true,
    opacity: 0.34, // cheap translucent glass: real transmission re-renders the whole scene
    transmission: 0,
    ior: 1.5,
    thickness: 0.04,
    roughness: 0.05,
    clearcoat: 1.0,
  });

  const kLids: THREE.Mesh[] = [];
  for (const sx of [-0.076, 0.076]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.028, 0.032), kSilverHair);
    brow.position.set(sx, 0.064, 0.215);
    brow.rotation.z = sx > 0 ? -0.1 : 0.1;
    kHeadGroup.add(brow);

    const ew = new THREE.Mesh(
      new THREE.SphereGeometry(0.033, 12, 10),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, clearcoat: 0.9 })
    );
    ew.position.set(sx, 0.022, 0.2);
    kHeadGroup.add(ew);

    const iris = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 10, 8),
      new THREE.MeshPhysicalMaterial({ color: 0x3a6f8f, roughness: 0.15, clearcoat: 0.9 })
    );
    iris.position.set(sx, 0.022, 0.22);
    kHeadGroup.add(iris);

    const ep = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 8, 8),
      new THREE.MeshPhysicalMaterial({ color: 0x0b1118, roughness: 0.06, clearcoat: 1.0 })
    );
    ep.position.set(sx, 0.022, 0.229);
    kHeadGroup.add(ep);

    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.036, 0.042), kSkin);
    lid.position.set(sx, 0.044, 0.212);
    lid.scale.y = 0.1;
    kHeadGroup.add(lid);
    kLids.push(lid);

    const specRim = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.005, 8, 18), kBrass);
    specRim.position.set(sx, 0.015, 0.244);
    kHeadGroup.add(specRim);

    const specLens = new THREE.Mesh(new THREE.CircleGeometry(0.043, 16), lensGlassMat);
    specLens.position.set(sx, 0.015, 0.244);
    kHeadGroup.add(specLens);
  }

  const kArmL = new THREE.Group();
  kArmL.position.set(-0.315, 0.46, 0.02);
  keeper.add(kArmL);
  const kArmR = new THREE.Group();
  kArmR.position.set(0.315, 0.46, 0.02);
  keeper.add(kArmR);
  for (const armGrp of [kArmL, kArmR]) {
    armGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.38, 12), kSweater).translateY(-0.16));
    armGrp.add(new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.018, 6, 12).rotateX(Math.PI / 2), kSweaterRib).translateY(-0.32));
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.34, 12), kSkin);
    fore.position.set(0, -0.34, 0.14);
    fore.rotation.x = -0.95;
    armGrp.add(fore);
    armGrp.add(new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), kSkinWarm).translateY(-0.42).translateZ(0.3));
  }
  const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.04, 10), kBrass);
  watch.position.set(0, -0.38, 0.22);
  watch.rotation.x = -0.95;
  kArmL.add(watch);

  // Carved wooden smoking pipe held near right hand
  const pipeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.18, 8).rotateX(Math.PI / 2.2), stdMat(0x2a180d, 0.4));
  pipeStem.position.set(-0.04, -0.4, 0.39);
  const pipeBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.055, 10), stdMat(0x6b3216, 0.35));
  pipeBowl.position.set(-0.04, -0.38, 0.48);
  kArmR.add(pipeStem, pipeBowl);

  // Steaming Captain's enamel coffee mug & brass pocket compass on the counter beside Arthur
  const mugGrp = new THREE.Group();
  mugGrp.position.set(-0.72, 1.03, -1.48);
  mugGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.14, 14), stdMat(0x1f5c80, 0.25)));
  mugGrp.add(new THREE.Mesh(new THREE.CircleGeometry(0.065, 12).rotateX(-Math.PI / 2), stdMat(0x2c190d, 0.18)).translateY(0.068));
  mugGrp.add(new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 6, 12, Math.PI).rotateZ(-Math.PI / 2), stdMat(0xdce6ed, 0.3)).translateX(0.075));
  root.add(mugGrp);

  const counterCompass = new THREE.Group();
  counterCompass.position.set(1.28, 1.045, -1.35);
  counterCompass.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, 0.03, 16), kBrass));
  counterCompass.add(new THREE.Mesh(new THREE.CircleGeometry(0.074, 14).rotateX(-Math.PI / 2), stdMat(0xf4ecd8, 0.5)).translateY(0.017));
  root.add(counterCompass);

  keeper.position.set(-1.12, 1.04, -2.28);
  keeper.rotation.y = 0.28;
  root.add(keeper);

  // Rotating Showcase Pedestal Object
  const displayGroup = new THREE.Group();
  displayGroup.position.set(0, 1.56, -1.55);
  root.add(displayGroup);

  let keeperNod = 0;
  let ptBounce = false;
  let shopActive = false;

  function setDisplayItem(tab: ShopCategory, tier: number) {
    while (displayGroup.children.length) displayGroup.remove(displayGroup.children[0]);
    const lv = Math.min(3, tier);
    const tierCol = [0x68727c, 0x2c82d6, 0xd89f2c, 0xe4edf5][lv];
    const mat = new THREE.MeshPhysicalMaterial({
      color: tierCol,
      map: metalTex.map,
      bumpMap: metalTex.bumpMap,
      bumpScale: 0.008,
      roughnessMap: metalTex.roughnessMap,
      roughness: 0.22,
      metalness: 0.88,
      clearcoat: 0.45,
    });
    const accent = kBrass;

    if (tab === 'rod') {
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.45, 12), stdMat(0xb68a5e, 0.82)).translateY(-0.65));
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.032, 1.65, 12), mat).translateY(0.3));
      for (const ry of [0.1, 0.55, 1.0]) {
        grp.add(new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.006, 6, 14), accent).translateY(ry).translateZ(0.03));
      }
      grp.rotation.z = 0.95;
      displayGroup.add(grp);
    } else if (tab === 'line') {
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 20), brushedIronMat).translateY(-0.14));
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 20), brushedIronMat).translateY(0.14));
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 20), stdMat([0x9ad8ff, 0x62f2c8, 0xffd24d, 0xd888ff][lv], 0.28, 0.2)));
      displayGroup.add(grp);
    } else if (tab === 'boat') {
      const grp = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.15, 7), mat);
      hull.rotation.x = Math.PI / 2;
      hull.scale.set(1.1, 1, 0.45);
      grp.add(hull);
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.14), timberMat).translateY(0.12));
      displayGroup.add(grp);
    } else if (tab === 'bag') {
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.28), stdMat([0x5a6e46, 0x2c6888, 0xb87628, 0x243448][lv], 0.85)));
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.3), accent).translateY(0.2));
      displayGroup.add(grp);
    } else if (tab === 'reel') {
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.26, 20).rotateZ(Math.PI / 2), mat));
      grp.add(new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 10, 24), accent));
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.04), brushedIronMat).translateX(0.22).translateY(0.12));
      displayGroup.add(grp);
    } else if (tab === 'sonar') {
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.12), mat));
      const scr = new THREE.Mesh(
        new THREE.PlaneGeometry(0.38, 0.25),
        new THREE.MeshStandardMaterial({
          color: 0x18e896,
          emissive: 0x12d884,
          emissiveIntensity: 1.15,
          roughness: 0.15,
        })
      );
      scr.position.z = 0.065;
      grp.add(scr);
      displayGroup.add(grp);
    } else if (tab === 'float') {
      const grp = new THREE.Group();
      grp.add(
        new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 16, 14),
          new THREE.MeshPhysicalMaterial({
            color: [0xee3333, 0xffcc33, 0x42c8e8, 0xfff4d0][lv],
            roughness: 0.16,
            clearcoat: 1.0,
          })
        )
      );
      grp.add(
        new THREE.Mesh(
          new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28 })
        ).translateY(0.22)
      );
      displayGroup.add(grp);
    } else if (tab === 'bait') {
      const grp = new THREE.Group();
      grp.add(
        new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.24, 0.44, 18),
          new THREE.MeshPhysicalMaterial({
            color: 0xd8f2ff,
            transparent: true,
            opacity: 0.36, // cheap translucent glass: real transmission re-renders the whole scene
            transmission: 0,
            ior: 1.5,
            thickness: 0.18,
            roughness: 0.05,
            clearcoat: 1,
          })
        )
      );
      for (let i = 0; i < 4; i++) {
        const lure = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 8, 6),
          stdMat([0xff5533, 0x44ee88, 0xffdd33, 0x33bbff][i], 0.2, 0.4)
        );
        lure.scale.set(1.8, 0.7, 0.6);
        lure.position.set(Math.sin(i * 1.6) * 0.08, -0.1 + i * 0.07, Math.cos(i * 1.6) * 0.08);
        grp.add(lure);
      }
      displayGroup.add(grp);
    } else {
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.05, 18), timberMat).translateY(-0.18));
      grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 12), stdMat(0xc83e2b, 0.3, 0.7)).translateX(-0.12).translateY(0));
      grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), stdMat(0xd4964a, 0.7)).translateX(0.14).translateY(-0.06));
      displayGroup.add(grp);
    }
  }

  function setTextureQuality(nextTexSize: number) {
    const oldFloor = floorWood;
    const oldWall = wallWood;
    const oldStone = stoneTex;
    const oldMetal = metalTex;

    floorWood = makeWoodTextures('#6d4b2d', '#5f4025', '#2a180b', 5, 5, maxAniso, nextTexSize);
    wallWood = makeWoodTextures('#8c6845', '#7e5c3b', '#47301b', 4, 2, maxAniso, nextTexSize);
    stoneTex = makeStoneTextures(maxAniso, nextTexSize);
    metalTex = makeBrushedMetalTextures('#c4cdd6', 2, 2, maxAniso, nextTexSize);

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

    counterTopMat.map = wallWood.map;
    counterTopMat.bumpMap = wallWood.bumpMap;
    counterTopMat.roughnessMap = wallWood.roughnessMap;
    counterTopMat.needsUpdate = true;

    stoneMat.map = stoneTex.map;
    stoneMat.bumpMap = stoneTex.bumpMap;
    stoneMat.roughnessMap = stoneTex.roughnessMap;
    stoneMat.needsUpdate = true;

    for (const m of [pendantMat, brushedIronMat]) {
      m.map = metalTex.map;
      m.bumpMap = metalTex.bumpMap;
      m.roughnessMap = metalTex.roughnessMap;
      m.needsUpdate = true;
    }

    disposePbrSet(oldFloor);
    disposePbrSet(oldWall);
    disposePbrSet(oldStone);
    disposePbrSet(oldMetal);
  }

  function setSeason(seasonIdx: number) {
    springGrp.visible = seasonIdx === 0;
    summerGrp.visible = seasonIdx === 1;
    autumnGrp.visible = seasonIdx === 2;
    winterGrp.visible = seasonIdx === 3;

    const winPalette = [
      [0x7bc6ed, 0x267a99],
      [0x2a5678, 0x183c54],
      [0xc77746, 0x2c424c],
      [0xcbe4f4, 0xbad9ea],
    ][seasonIdx] ?? [0x2a5678, 0x183c54];
    const wSkyMat = winSky.material as THREE.MeshStandardMaterial;
    wSkyMat.color.setHex(winPalette[0]);
    wSkyMat.emissive.setHex(winPalette[0]);
    const wLakeMat = winLake.material as THREE.MeshStandardMaterial;
    wLakeMat.color.setHex(winPalette[1]);
    wLakeMat.emissive.setHex(winPalette[1]);
  }

  function triggerNod(amount = 0.9) {
    keeperNod = amount;
  }

  function syncLights() {
    const ptMul = ptBounce ? 1.24 : 1.0;
    mainLight.intensity = shopActive ? 3.8 * ptMul : 0;
    keeperFill.intensity = shopActive ? 2.2 * ptMul : 0;
    spotLight.intensity = shopActive ? 4.6 * ptMul : 0;
    spotLight.castShadow = shopActive && !isSoftwareGl;
    fireLight.intensity = shopActive ? 3.2 * ptMul : 0;
    fridgeLight.intensity = shopActive ? 2.4 * ptMul : 0;
    // A light with intensity 0 is still evaluated by every fragment shader in the scene: switch the whole shop rig
    // off (visible = false) while the player is outdoors. This also speeds up the lake scene.
    mainLight.visible = shopActive;
    keeperFill.visible = shopActive;
    spotLight.visible = shopActive;
    fireLight.visible = shopActive;
    fridgeLight.visible = shopActive;
  }

  // Enable interior shadow casting/receiving on counter, Arthur, shelves & props (outer shell excluded from castShadow)
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || m === shell || m === floor || m === rug || m === aquaGlass) {
      return;
    }
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat && (mat.transparent || mat.emissiveIntensity > 0.6)) return;
    m.castShadow = true;
    m.receiveShadow = true;
  });

  function setActive(active: boolean) {
    shopActive = active;
    syncLights();
  }

  function setPtMode(ptEnabled: boolean) {
    ptBounce = ptEnabled;
    syncLights();
  }

  function update(dt: number, t: number, seasonIdx: number) {
    displayGroup.rotation.y += dt * 0.78;
    displayGroup.position.y = 1.54 + Math.sin(t * 2.2) * 0.03;

    keeper.position.y = 1.04 + Math.sin(t * 1.9) * 0.014;
    const blink = t % 4.6 < 0.14 ? 0.95 : 0.1;
    kLids.forEach((l) => {
      l.scale.y = blink;
    });
    if (keeperNod > 0) {
      keeperNod = Math.max(0, keeperNod - dt * 1.4);
      kHeadGroup.rotation.x = Math.sin(t * 14) * 0.15;
      kArmR.rotation.x = -0.35 + Math.sin(t * 10) * 0.12;
    } else {
      kHeadGroup.rotation.x = Math.sin(t * 1.0) * 0.04;
      kHeadGroup.rotation.y = Math.sin(t * 0.65) * 0.18;
      kArmR.rotation.x = -Math.sin(t * 1.4) * 0.05;
    }
    kArmL.rotation.x = Math.sin(t * 1.4) * 0.05;

    shopFan.rotation.y += dt * (seasonIdx === 1 ? 5.2 : seasonIdx === 0 ? 2.4 : 0.5);
    fpFlame.scale.set(1 + Math.sin(t * 12) * 0.15, 1 + Math.cos(t * 14) * 0.2, 1);
    fpFlameInner.scale.set(1 + Math.cos(t * 16) * 0.12, 1 + Math.sin(t * 15) * 0.18, 1);
    fireLight.intensity = (ptBounce ? 3.9 : 2.9) + Math.sin(t * 11) * 0.55;

    for (const af of aquaFish) {
      af.m.position.x = Math.sin(t * 1.1 + af.ph) * af.amp;
      af.m.position.y = af.baseY + Math.cos(t * 1.8 + af.ph) * 0.04;
      af.m.rotation.y = Math.cos(t * 1.1 + af.ph) > 0 ? 0 : Math.PI;
    }

    for (const [id] of stationCoords) {
      const entry = stationRings[id];
      if (!entry) continue;
      const active = id === highlightedStation;
      const pulse = active ? 1.12 + Math.sin(t * 5.2) * 0.09 : 0.96;
      entry.mesh.scale.set(pulse, pulse, 1);
      entry.mat.emissiveIntensity = active ? 1.7 : 0.45;
      entry.mat.opacity = active ? 0.88 : 0.36;
    }
  }

  syncLights();
  setSeason(1);
  setDisplayItem('rod', 1);

  return {
    originX: SX,
    root,
    displayGroup,
    setDisplayItem,
    setHighlight,
    setSeason,
    setTextureQuality,
    triggerNod,
    setActive,
    setPtMode,
    update,
  };
}

