import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { FishSpecies } from '../game/types';
import {
  enableEonDiffuse,
  makeFabricMaterial,
  makeFabricWeaveTextures,
  makeFishTextures,
  makeHaloTexture,
  makeSkinMaterial,
  makeSkinTextures,
  type PbrTextureSet,
} from './textures';

export const stdMat = (color: number, roughness = 0.85, metalness = 0) =>
  new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    diffuseRoughness: metalness < 0.35 && roughness > 0.32 ? Math.min(1.0, roughness * 0.96) : 0,
  });

export function buildFishMesh(
  sp: FishSpecies,
  weight = 1.5,
  texSize = 512,
  maxAniso = 4
): THREE.Group {
  const grp = new THREE.Group();
  const { map, bumpMap, roughnessMap } = makeFishTextures(sp, maxAniso, texSize);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map,
    bumpMap,
    bumpScale: 0.02,
    roughnessMap,
    roughness: 0.25,
    metalness: 0.4,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    iridescence: 0.55,
    iridescenceIOR: 1.35,
    envMapIntensity: 1.75,
  });
  const finMat = new THREE.MeshPhysicalMaterial({
    color: sp.col,
    roughness: 0.32,
    metalness: 0.12,
    clearcoat: 0.6,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });

  const pts: THREE.Vector2[] = [];
  const len = 2.2;
  for (let i = 0; i <= 24; i++) {
    const k = i / 24;
    const x = (k - 0.5) * len;
    const r = Math.sin(Math.pow(k, 0.72) * Math.PI) * 0.42 * (1 - 0.18 * k);
    pts.push(new THREE.Vector2(Math.max(0.005, r), x));
  }
  const lat = new THREE.LatheGeometry(pts, 28);
  lat.rotateZ(-Math.PI / 2);
  lat.scale(1, 1.12, 0.58);
  const body = new THREE.Mesh(lat, bodyMat);
  body.castShadow = true;
  grp.add(body);

  const tailG = new THREE.BufferGeometry();
  tailG.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.98, 0, 0, -1.55, 0.46, 0, -1.36, 0, 0,
        -0.98, 0, 0, -1.36, 0, 0, -1.55, -0.46, 0,
      ],
      3
    )
  );
  tailG.computeVertexNormals();
  const tail = new THREE.Mesh(tailG, finMat);
  grp.add(tail);

  const dorsalG = new THREE.BufferGeometry();
  dorsalG.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [0.12, 0.34, 0, -0.45, 0.31, 0, -0.32, 0.66, 0, 0.12, 0.34, 0, -0.32, 0.66, 0, 0.05, 0.62, 0],
      3
    )
  );
  dorsalG.computeVertexNormals();
  grp.add(new THREE.Mesh(dorsalG, finMat));

  const analG = new THREE.BufferGeometry();
  analG.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.35, -0.28, 0, -0.68, -0.22, 0, -0.62, -0.48, 0], 3)
  );
  analG.computeVertexNormals();
  grp.add(new THREE.Mesh(analG, finMat));

  const irisMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8b44c,
    roughness: 0.18,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const pupilMat = new THREE.MeshPhysicalMaterial({
    color: 0x070a0d,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });
  const glintMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.45,
    roughness: 0.08,
  });

  for (const s of [-1, 1]) {
    const pf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 4), finMat);
    pf.position.set(0.32, -0.14, s * 0.24);
    pf.rotation.set(s * 0.5, 0, -1.1);
    grp.add(pf);

    const gill = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.015, 6, 16, Math.PI * 0.85),
      stdMat(0x283530, 0.45, 0.2)
    );
    gill.position.set(0.46, -0.02, s * 0.21);
    gill.rotation.y = s * 0.25;
    gill.rotation.z = Math.PI * 0.55;
    grp.add(gill);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), irisMat);
    iris.position.set(0.74, 0.11, s * 0.16);
    grp.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), pupilMat);
    pupil.position.set(0.76, 0.11, s * 0.19);
    grp.add(pupil);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), glintMat);
    glint.position.set(0.77, 0.13, s * 0.21);
    grp.add(glint);
  }

  grp.scale.setScalar(0.48 + Math.cbrt(weight) * 0.3);
  grp.userData.tail = tail;
  return grp;
}

export interface RodRig {
  pivot: THREE.Object3D;
  rodSegs: THREE.Object3D[];
  rodTipObj: THREE.Object3D;
  reelBody: THREE.Group;
  bellGroup: THREE.Group;
  rodBlankMat: THREE.MeshPhysicalMaterial;
  metalTrimMat: THREE.MeshPhysicalMaterial;
}

export function buildRodRig(brushedMetal?: PbrTextureSet): RodRig {
  const pivot = new THREE.Object3D();
  pivot.position.set(0.45, -0.49, -0.44);
  pivot.rotation.set(-1.14, 0.12, 0.16);

  // Cork split-grip handle + EVA foregrip + metallic butt cap
  const corkMat = stdMat(0xb68a5e, 0.86, 0.02);
  const evaMat = stdMat(0x1f2429, 0.62, 0.08);
  const metalTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0xd0dce6,
    map: brushedMetal?.map ?? null,
    bumpMap: brushedMetal?.bumpMap ?? null,
    bumpScale: 0.008,
    roughnessMap: brushedMetal?.roughnessMap ?? null,
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: 0.45,
    anisotropy: 0.7,
    envMapIntensity: 1.5,
  });

  const buttCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.031, 0.055, 14), metalTrimMat);
  buttCap.position.y = 0.025;
  pivot.add(buttCap);

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.035, 0.32, 14).translate(0, 0.2, 0),
    corkMat
  );
  pivot.add(grip);

  const windingCheck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.031, 0.024, 14).translate(0, 0.36, 0),
    metalTrimMat
  );
  pivot.add(windingCheck);

  const reelSeat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.13, 14).translate(0, 0.42, 0),
    evaMat
  );
  pivot.add(reelSeat);

  // Detailed spinning reel
  const reelBody = new THREE.Group();
  reelBody.position.set(0, 0.42, 0.055);
  reelBody.scale.setScalar(0.78);
  pivot.add(reelBody);

  const reelDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.052, 0.072, 16).rotateZ(Math.PI / 2),
    metalTrimMat
  );
  reelBody.add(reelDrum);

  const spoolBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.044, 0.045, 14).rotateZ(Math.PI / 2),
    new THREE.MeshPhysicalMaterial({
      color: 0xd8a83c,
      roughness: 0.22,
      metalness: 0.88,
      clearcoat: 0.5,
    })
  );
  reelBody.add(spoolBand);

  const reelArm = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.085, 0.016), metalTrimMat);
  reelArm.position.set(0.056, 0.032, 0);
  reelBody.add(reelArm);

  const reelKnob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.036, 8).rotateZ(Math.PI / 2),
    corkMat
  );
  reelKnob.position.set(0.072, 0.07, 0);
  reelBody.add(reelKnob);

  const rodBlankMat = new THREE.MeshPhysicalMaterial({
    color: 0x22262c,
    roughness: 0.24,
    metalness: 0.54,
    clearcoat: 0.72,
    clearcoatRoughness: 0.12,
  });

  // Smooth continuous conical rod taper across 6 bendable sections
  const rodSegs: THREE.Object3D[] = [];
  let parentSeg: THREE.Object3D = pivot;
  for (let i = 0; i < 6; i++) {
    const sgObj = new THREE.Object3D();
    sgObj.position.y = i === 0 ? 0.48 : 0.455;
    const t0 = i / 6;
    const t1 = (i + 1) / 6;
    const r1 = THREE.MathUtils.lerp(0.025, 0.0046, t0);
    const r2 = THREE.MathUtils.lerp(0.025, 0.0046, t1);
    const segLen = 0.465;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(r2, r1, segLen, 12).translate(0, segLen * 0.5, 0),
      rodBlankMat
    );
    mesh.castShadow = true;
    sgObj.add(mesh);

    if (i > 0) {
      // Smooth spigot ferrule band matching radius
      const ferrule = new THREE.Mesh(
        new THREE.CylinderGeometry(r1 + 0.0016, r1 + 0.0018, 0.022, 12),
        metalTrimMat
      );
      sgObj.add(ferrule);
      // Graduated guide ring + strut
      const guideRad = THREE.MathUtils.lerp(0.024, 0.0085, t0);
      const guide = new THREE.Mesh(
        new THREE.TorusGeometry(guideRad, 0.0026, 8, 14),
        metalTrimMat
      );
      guide.position.set(0, 0.43, r2 + guideRad * 0.85);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.018, guideRad * 0.85), metalTrimMat);
      foot.position.set(0, 0.422, r2 + guideRad * 0.4);
      sgObj.add(guide, foot);
    }

    parentSeg.add(sgObj);
    rodSegs.push(sgObj);
    parentSeg = sgObj;
  }

  // Tip-top eye + brass bite-bell
  const tipRing = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0024, 6, 12), metalTrimMat);
  tipRing.position.set(0, 0.46, 0.009);
  parentSeg.add(tipRing);

  const bellGroup = new THREE.Group();
  bellGroup.position.set(0, 0.41, 0.014);
  const bellClip = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.024, 0.018),
    stdMat(0x2c6e3a, 0.55)
  );
  const bellCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.014, 0.024, 10),
    stdMat(0xebc04d, 0.2, 0.9)
  );
  bellCone.position.set(0, -0.016, 0.014);
  bellGroup.add(bellClip, bellCone);
  parentSeg.add(bellGroup);

  const rodTipObj = new THREE.Object3D();
  rodTipObj.position.set(0, 0.465, 0.009);
  parentSeg.add(rodTipObj);

  return { pivot, rodSegs, rodTipObj, reelBody, bellGroup, rodBlankMat, metalTrimMat };
}

export interface RowboatRig {
  group: THREE.Group;
  lanternPivot: THREE.Group;
  bowLight: THREE.PointLight;
  bowHalo: THREE.Sprite;
  filamentMat: THREE.MeshStandardMaterial;
}

export function buildRowboat(
  woodMat: THREE.Material,
  seatMat: THREE.Material,
  metalMat: THREE.Material,
  withLantern = true
): RowboatRig {
  const boat = new THREE.Group();

  // Curved multi-station open clinker/ribbed hull geometry (bow at -z, stern at +z)
  const hullShellMat = woodMat;
  const floorMat = stdMat(0x4b2f19, 0.86);

  // Outer curved bottom keel + sides built via curved lofted cross-sections
  const zStations = [-1.85, -1.3, -0.5, 0.35, 1.15, 1.7];
  const halfWidths = [0.06, 0.54, 0.79, 0.82, 0.72, 0.56];
  const heights = [0.64, 0.54, 0.48, 0.47, 0.48, 0.51];
  const keelY = [0.16, 0.03, 0.0, 0.0, 0.02, 0.08];

  const positions: number[] = [];
  const uvs: number[] = [];
  const profileSteps = 8; // 8 points around cross-section from port gunwale -> keel -> starboard gunwale
  const grid: THREE.Vector3[][] = [];

  for (let s = 0; s < zStations.length; s++) {
    const z = zStations[s];
    const hw = halfWidths[s];
    const h = heights[s];
    const ky = keelY[s];
    const row: THREE.Vector3[] = [];
    for (let p = 0; p <= profileSteps; p++) {
      const u = (p / profileSteps) * 2 - 1; // -1 to +1
      const absU = Math.abs(u);
      const x = Math.sign(u) * hw * Math.pow(absU, 0.72);
      const y = ky + (h - ky) * Math.pow(absU, 2.15);
      row.push(new THREE.Vector3(x, y, z));
    }
    grid.push(row);
  }

  for (let s = 0; s < zStations.length - 1; s++) {
    for (let p = 0; p < profileSteps; p++) {
      const a = grid[s][p];
      const b = grid[s + 1][p];
      const c = grid[s + 1][p + 1];
      const d = grid[s][p + 1];
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
      positions.push(b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
      uvs.push(s * 0.4, p * 0.25, (s + 1) * 0.4, p * 0.25, s * 0.4, (p + 1) * 0.25);
      uvs.push((s + 1) * 0.4, p * 0.25, (s + 1) * 0.4, (p + 1) * 0.25, s * 0.4, (p + 1) * 0.25);
    }
  }

  let hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  hullGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // Weld the triangle soup so the hull shades smoothly, then add clinker plank ridges + hand-built irregularity
  hullGeo = mergeVertices(hullGeo, 1e-4);
  hullGeo.computeVertexNormals();
  {
    const hp = hullGeo.attributes.position as THREE.BufferAttribute;
    const hn = hullGeo.attributes.normal as THREE.BufferAttribute;
    const nv = new THREE.Vector3();
    for (let i = 0; i < hp.count; i++) {
      const y = hp.getY(i);
      const ridge = Math.abs(Math.sin(y * 21)) * 0.012; // overlapping strakes
      const wobble = (vnoise3(hp.getX(i) * 3.1, y * 3.1, hp.getZ(i) * 3.1) - 0.5) * 0.014;
      nv.fromBufferAttribute(hn, i);
      hp.setXYZ(i, hp.getX(i) + nv.x * (ridge + wobble), y + nv.y * (ridge + wobble), hp.getZ(i) + nv.z * (ridge + wobble));
    }
    hullGeo.computeVertexNormals();
  }

  // Double-sided hull so inner planking shows cleanly inside open cockpit
  const doubleWoodMat = hullShellMat.clone();
  doubleWoodMat.side = THREE.DoubleSide;
  const hullMesh = new THREE.Mesh(hullGeo, doubleWoodMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  boat.add(hullMesh);

  // Transom stern wall closing +z = 1.7
  const transomShape = new THREE.Shape();
  transomShape.moveTo(-0.56, 0.51);
  transomShape.quadraticCurveTo(0, -0.05, 0.56, 0.51);
  transomShape.lineTo(0.56, 0.51);
  const transomGeo = new THREE.ExtrudeGeometry(transomShape, { depth: 0.06, bevelEnabled: false });
  const transom = new THREE.Mesh(transomGeo, seatMat);
  transom.position.set(0, 0, 1.66);
  transom.castShadow = true;
  boat.add(transom);

  // Inner slatted wooden floorboards & curved structural ribs
  for (let fx = -0.36; fx <= 0.36; fx += 0.18) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 2.25), floorMat);
    slat.position.set(fx, 0.11, 0.12);
    slat.receiveShadow = true;
    boat.add(slat);
  }
  for (const rz of [-0.9, -0.25, 0.4, 1.05]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.022, 6, 12, Math.PI), seatMat);
    rib.rotation.z = Math.PI;
    rib.scale.set(1.12, 0.58, 1);
    rib.position.set(0, 0.38, rz);
    boat.add(rib);
  }

  // Curved gunwale rub-rails on port & starboard sides
  for (const sx of [-1, 1]) {
    const curvePts = zStations.map((z, idx) => new THREE.Vector3(sx * halfWidths[idx], heights[idx] + 0.015, z));
    const gunwaleCurve = new THREE.CatmullRomCurve3(curvePts);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(gunwaleCurve, 20, 0.036, 8, false), seatMat);
    rail.castShadow = true;
    boat.add(rail);
  }

  // Fore & aft wooden thwarts (benches) + bow deck triangle
  const bowDeck = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.65, 4).rotateX(Math.PI / 2), seatMat);
  bowDeck.scale.set(1, 0.14, 1);
  bowDeck.position.set(0, 0.52, -1.45);
  boat.add(bowDeck);

  for (const [bz, bw] of [
    [-0.45, 1.38],
    [0.55, 1.34],
  ]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.065, 0.36), seatMat);
    bench.position.set(0, 0.39, bz);
    bench.castShadow = true;
    bench.receiveShadow = true;
    boat.add(bench);
  }

  // Small tackle box resting on stern floor
  const boatBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.26), stdMat(0xb83628, 0.45, 0.2));
  boatBox.position.set(-0.22, 0.22, 1.05);
  boatBox.rotation.y = 0.22;
  boat.add(boatBox);

  // Brass oarlocks + detailed resting oars
  for (const sx of [-1, 1]) {
    const oarlock = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.013, 6, 12), metalMat);
    oarlock.position.set(sx * 0.77, 0.51, 0.05);
    boat.add(oarlock);

    const oarShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.023, 1.95, 8), seatMat);
    oarShaft.rotation.x = Math.PI / 2;
    oarShaft.rotation.z = sx * 0.14;
    oarShaft.position.set(sx * 0.58, 0.49, 0.35);
    boat.add(oarShaft);

    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.5), woodMat);
    paddle.position.set(sx * 0.45, 0.49, 1.28);
    paddle.rotation.y = sx * 0.14;
    boat.add(paddle);
  }

  // Bow iron lantern post & swaying Dredge-inspired bow lantern
  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(0, 1.06, -1.78);
  const filamentMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    emissive: 0xffa83c,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  const bowLight = new THREE.PointLight(0xffad4d, 0, 13, 1);
  const bowHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeHaloTexture(),
      color: 0xffb65a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  if (withLantern) {
    const postMat = stdMat(0x222930, 0.45, 0.82);
    const bowPost = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.62, 8), postMat);
    bowPost.position.set(0, 0.8, -1.62);
    bowPost.castShadow = true;
    const bowArm = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.22), postMat);
    bowArm.position.set(0, 1.09, -1.71);
    boat.add(bowPost, bowArm);

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), postMat);
    chain.position.y = -0.05;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.08, 8), postMat);
    cap.position.y = -0.11;
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.068, 0.15, 10),
      new THREE.MeshPhysicalMaterial({
        color: 0xfff3d4,
        roughness: 0.12,
        transparent: true,
        opacity: 0.48,
      })
    );
    glass.position.y = -0.21;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), filamentMat);
    core.position.y = -0.21;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.055, 0.035, 8), postMat);
    base.position.y = -0.3;

    bowLight.position.set(0, -0.21, 0);
    bowHalo.scale.set(1.65, 1.65, 1);
    bowHalo.position.set(0, -0.21, 0);

    lanternPivot.add(chain, cap, glass, core, base, bowLight, bowHalo);
    boat.add(lanternPivot);
  }

  return { group: boat, lanternPivot, bowLight, bowHalo, filamentMat };
}

export function buildFishermanCabin(
  cabinMat: THREE.Material,
  roofMat: THREE.Material,
  stoneMat: THREE.Material,
  winMat: THREE.Material
): { group: THREE.Group; porchLight: THREE.PointLight; chimneyTop: THREE.Vector3 } {
  const g = new THREE.Group();

  const base = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.6, 5.2), stoneMat);
  base.position.y = 0.3;
  base.receiveShadow = true;
  base.castShadow = true;
  g.add(base);

  const body = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3.2, 4.7), cabinMat);
  body.position.y = 2.1;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const porch = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.25, 1.6), cabinMat);
  porch.position.set(0, 0.55, -3.1);
  porch.receiveShadow = true;
  g.add(porch);

  for (const px of [-2.4, 2.4]) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.1, 2.7, 10),
      stdMat(0x3f2715, 0.85)
    );
    post.position.set(px, 1.9, -3.7);
    post.castShadow = true;
    g.add(post);
  }

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(4.6, 2.3, 4).rotateY(Math.PI / 4),
    roofMat
  );
  roof.position.y = 4.8;
  roof.castShadow = true;
  g.add(roof);

  const awning = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.14, 1.8), roofMat);
  awning.position.set(0, 3.35, -3.15);
  awning.rotation.x = 0.22;
  awning.castShadow = true;
  g.add(awning);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.4, 0.75), stoneMat);
  chimney.position.set(-1.5, 4.9, 1.1);
  chimney.castShadow = true;
  g.add(chimney);

  for (const wx of [-1.25, 1.25]) {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 1.05, 0.12),
      stdMat(0x2e1c0f, 0.8)
    );
    frame.position.set(wx, 2.15, -2.35);
    g.add(frame);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.85), winMat);
    pane.position.set(wx, 2.15, -2.42);
    pane.rotation.y = Math.PI;
    g.add(pane);
  }

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 1.95, 0.14),
    stdMat(0x422612, 0.8)
  );
  door.position.set(0, 1.55, -2.36);
  g.add(door);

  const porchLight = new THREE.PointLight(0xffb455, 0, 16);
  porchLight.position.set(0, 2.85, -3.5);
  g.add(porchLight);

  return { group: g, porchLight, chimneyTop: new THREE.Vector3(-1.5, 6.2, 1.1) };
}

function addVertexColor(
  geo: THREE.BufferGeometry,
  r: number,
  g: number,
  b: number
): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const count = nonIdx.attributes.position.count;
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    cols[i * 3] = r;
    cols[i * 3 + 1] = g;
    cols[i * 3 + 2] = b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return nonIdx;
}

function bakeBaseAO(geo: THREE.BufferGeometry, rampHeight: number, minShade = 0.55): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = geo.attributes.color as THREE.BufferAttribute | undefined;
  if (!col) return geo;
  for (let i = 0; i < pos.count; i++) {
    const k = THREE.MathUtils.clamp(pos.getY(i) / rampHeight, 0, 1);
    const f = minShade + (1 - minShade) * k * k * (3 - 2 * k);
    col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f * 1.04);
  }
  col.needsUpdate = true;
  return geo;
}

/** Smooth 3D value noise (deterministic by position → coincident vertices always move together, no cracks). */
function vnoise3(x: number, y: number, z: number): number {
  const h = (ix: number, iy: number, iz: number) => {
    const v = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const l = THREE.MathUtils.lerp;
  return l(
    l(l(h(ix, iy, iz), h(ix + 1, iy, iz), ux), l(h(ix, iy + 1, iz), h(ix + 1, iy + 1, iz), ux), uy),
    l(l(h(ix, iy, iz + 1), h(ix + 1, iy, iz + 1), ux), l(h(ix, iy + 1, iz + 1), h(ix + 1, iy + 1, iz + 1), ux), uy),
    uz
  );
}

/**
 * Boulder: 3-octave fbm vertex displacement + soft "chamfer" (large bumps are compressed so edges read as
 * worn/rounded), flattened bedding at the bottom, smooth welded normals and baked base AO in vertex colours.
 */
export function buildRockGeometry(radius = 0.58, detail = 2): THREE.BufferGeometry {
  let geo: THREE.BufferGeometry = new THREE.DodecahedronGeometry(radius, detail);
  geo.deleteAttribute('uv'); // rocks are triplanar-mapped in world space
  geo.deleteAttribute('normal');
  geo = mergeVertices(geo, 1e-4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = 1 / radius;
    const n =
      (vnoise3(v.x * k * 1.6 + 3.1, v.y * k * 1.6, v.z * k * 1.6) - 0.5) * 0.46 +
      (vnoise3(v.x * k * 3.8, v.y * k * 3.8 + 7.7, v.z * k * 3.8) - 0.5) * 0.2 +
      (vnoise3(v.x * k * 9.0, v.y * k * 9.0, v.z * k * 9.0 + 2.3) - 0.5) * 0.07;
    const soft = Math.tanh(n * 2.2) / 2.2; // rounds off the harshest peaks / pits
    v.multiplyScalar(1 + soft);
    if (v.y < -radius * 0.55) v.y = -radius * 0.55 - (-radius * 0.55 - v.y) * 0.25; // flat, settled bottom
    pos.setXYZ(i, v.x, v.y, v.z);
    const h = THREE.MathUtils.clamp((v.y / radius + 1) * 0.5, 0, 1);
    const shade = 0.5 + 0.5 * h * h * (3 - 2 * h);
    cols[i * 3] = shade;
    cols[i * 3 + 1] = shade;
    cols[i * 3 + 2] = shade * 1.04;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Bevelled box for planks, beams and crates: no razor-sharp 90° corners catching the sun. */
export function softBoxGeometry(w: number, h: number, d: number, radius = 0.02, segments = 2): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, segments, Math.min(radius, Math.min(w, h, d) * 0.45));
}

export function buildPineTreeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const trunk = new THREE.CylinderGeometry(0.24, 0.42, 4.4, 7);
  trunk.translate(0, 2.2, 0);
  parts.push(addVertexColor(trunk, 0.44, 0.28, 0.16));

  const tiers = [
    { r: 2.55, h: 3.3, y: 3.7, shade: 0.72 },
    { r: 2.1, h: 3.0, y: 5.6, shade: 0.84 },
    { r: 1.58, h: 2.7, y: 7.4, shade: 0.94 },
    { r: 1.0, h: 2.3, y: 9.1, shade: 1.0 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const cone = new THREE.ConeGeometry(t.r, t.h, 8);
    cone.rotateY(i * 0.45);
    cone.translate(0, t.y, 0);
    parts.push(addVertexColor(cone, t.shade, t.shade, t.shade));
  }

  const merged = mergeGeometries(parts, false);
  merged.computeVertexNormals();
  return bakeBaseAO(merged, 2.4, 0.5);
}

export function buildSpruceTreeGeometry(): THREE.BufferGeometry {
  // Tall Firewatch-style slender boreal spruce with 6 layered needle tiers
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.18, 0.36, 5.2, 7);
  trunk.translate(0, 2.6, 0);
  parts.push(addVertexColor(trunk, 0.38, 0.24, 0.15));

  for (let i = 0; i < 6; i++) {
    const k = i / 5;
    const rad = THREE.MathUtils.lerp(2.25, 0.62, k);
    const h = THREE.MathUtils.lerp(2.5, 1.75, k);
    const y = 2.6 + i * 1.45;
    const shade = 0.64 + k * 0.36;
    const cone = new THREE.ConeGeometry(rad, h, 7);
    cone.rotateY(i * 0.62);
    cone.translate(0, y, 0);
    parts.push(addVertexColor(cone, shade * 0.9, shade, shade * 0.92));
  }

  const merged = mergeGeometries(parts, false);
  merged.computeVertexNormals();
  return bakeBaseAO(merged, 2.2, 0.5);
}

export function buildWillowTreeGeometry(): THREE.BufferGeometry {
  // Waterfront weeping willow with gnarled trunk, crown canopy, and hanging leaf curtains
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.28, 0.48, 3.3, 8);
  trunk.rotateZ(0.08);
  trunk.translate(0, 1.65, 0);
  parts.push(addVertexColor(trunk, 0.42, 0.3, 0.18));

  const mainCrown = new THREE.DodecahedronGeometry(1.95, 1);
  mainCrown.scale(1.28, 0.85, 1.22);
  mainCrown.translate(0.15, 4.1, 0);
  parts.push(addVertexColor(mainCrown, 0.82, 0.95, 0.7));

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = 1.65 + (i % 2) * 0.35;
    const drape = new THREE.CylinderGeometry(0.32, 0.12, 2.65, 6);
    drape.translate(0.15 + Math.cos(a) * r, 2.75, Math.sin(a) * r);
    parts.push(addVertexColor(drape, 0.72, 0.88, 0.62));
  }

  const merged = mergeGeometries(parts, false);
  merged.computeVertexNormals();
  return bakeBaseAO(merged, 2.0, 0.55);
}

export function buildReedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stalk = new THREE.CylinderGeometry(0.011, 0.022, 2.15, 5);
  stalk.translate(0, 0.95, 0);
  parts.push(addVertexColor(stalk, 0.9, 0.95, 0.85));

  const leaf = new THREE.CylinderGeometry(0.004, 0.018, 1.25, 4);
  leaf.rotateZ(0.22);
  leaf.translate(0.11, 0.65, 0);
  parts.push(addVertexColor(leaf, 0.82, 0.92, 0.78));

  const cattail = new THREE.CylinderGeometry(0.028, 0.028, 0.24, 6);
  cattail.translate(0, 1.88, 0);
  parts.push(addVertexColor(cattail, 0.42, 0.24, 0.12));

  const merged = mergeGeometries(parts, false);
  merged.computeVertexNormals();
  return bakeBaseAO(merged, 0.6, 0.6);
}

export function buildGrassGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blades = 9;
  for (let i = 0; i < blades; i++) {
    const h = 0.5 + ((i * 37) % 10) * 0.045;
    const blade = new THREE.ConeGeometry(0.03, h, 3);
    blade.translate(0, h / 2, 0);
    const a = (i / blades) * Math.PI * 2;
    blade.rotateZ(0.12 + (i % 3) * 0.1);
    blade.rotateY(a);
    blade.translate(Math.cos(a * 1.7) * 0.07, 0, Math.sin(a * 1.3) * 0.07);
    const shade = 0.72 + (i % 4) * 0.1;
    parts.push(addVertexColor(blade, shade * 0.9, shade, shade * 0.8));
  }
  const merged = mergeGeometries(parts, false);
  merged.computeVertexNormals();
  return bakeBaseAO(merged, 0.3, 0.6);
}

function createRidgeRing(
  innerR: number,
  outerR: number,
  amp1: number,
  amp2: number,
  phase: number,
  cLowHex: number,
  cMidHex: number,
  cPeakHex: number
): THREE.BufferGeometry {
  const geo = new THREE.RingGeometry(innerR, outerR, 168, 14);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color(cLowHex);
  const cMid = new THREE.Color(cMidHex);
  const cPeak = new THREE.Color(cPeakHex);
  const cTmp = new THREE.Color();

  const maxH = Math.max(1, amp1 + amp2 + 5);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const radialT = THREE.MathUtils.clamp((r - innerR) / (outerR - innerR), 0, 1);
    const envelope = Math.sin(radialT * Math.PI);

    const ridge1 = Math.pow(Math.sin(a * 5 + phase) * 0.5 + 0.5, 1.32) * amp1;
    const ridge2 = (Math.cos(a * 11 - phase * 1.9) * 0.5 + 0.5) * amp2;
    const detail = Math.sin(a * 23 + radialT * 4.5 + phase) * 3.4;
    const h = Math.max(0.2, 0.4 + (ridge1 + ridge2 + detail) * envelope);
    pos.setY(i, h);
    uvAttr.setXY(i, x * 0.035, z * 0.035);

    const hNorm = THREE.MathUtils.clamp(h / maxH, 0, 1);
    if (hNorm < 0.48) {
      cTmp.copy(cLow).lerp(cMid, hNorm / 0.48);
    } else {
      cTmp.copy(cMid).lerp(cPeak, (hNorm - 0.48) / 0.52);
    }
    cols[i * 3] = cTmp.r;
    cols[i * 3 + 1] = cTmp.g;
    cols[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

export function buildMountainRidgeMesh(rockTex?: PbrTextureSet): {
  mesh: THREE.Group;
  material: THREE.MeshStandardMaterial;
  farMaterial: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  const nearGeo = createRidgeRing(112, 225, 22, 12, 0.35, 0x28432b, 0x334d42, 0x52646c);
  const material = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      bumpMap: rockTex?.bumpMap ?? null,
      bumpScale: 0.45,
      roughnessMap: rockTex?.roughnessMap ?? null,
      roughness: 0.9,
      metalness: 0.03,
    }),
    0.92
  );
  const nearMesh = new THREE.Mesh(nearGeo, material);
  nearMesh.receiveShadow = true;

  // Second distant atmospheric mountain ridge layer for Firewatch depth bands
  const farGeo = createRidgeRing(205, 345, 38, 19, 1.55, 0x2e424a, 0x3c4f5c, 0x627380);
  const farMaterial = enableEonDiffuse(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    }),
    0.94
  );
  const farMesh = new THREE.Mesh(farGeo, farMaterial);

  group.add(nearMesh, farMesh);
  return { mesh: group, material, farMaterial };
}

export interface PlayerRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  handRodPivot: THREE.Group;
  handRodTip: THREE.Object3D;
}

export function buildPlayerRig(): PlayerRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const skinTex = makeSkinTextures(4, 256);
  const clothTex = makeFabricWeaveTextures('#ffffff', 6, 6, 4, 256);

  const skinMat = makeSkinMaterial({ color: 0xe6b592, maps: skinTex, normalScale: 0.45 });

  const clothMat = (color: number, sheenHex: number, roughness = 0.9) =>
    makeFabricMaterial({ color, sheenColor: sheenHex, weave: clothTex, roughness, bumpScale: 0.014 });

  const shirtMat = clothMat(0x2d4e6e, 0x8cb4d8, 0.9);
  const vestMat = clothMat(0x6e5e44, 0xc8b89a, 0.94);
  const pantsMat = clothMat(0x283542, 0x7e94aa, 0.92);
  const bootMat = stdMat(0x2b1d12, 0.72);
  const capMat = clothMat(0x1f4932, 0x76b08c, 0.88);

  const makeLeg = (sx: number) => {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.14, 0.82, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.72, 10), pantsMat);
    thigh.position.y = -0.36;
    thigh.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.28), bootMat);
    boot.position.set(0, -0.75, -0.04);
    boot.castShadow = true;
    leg.add(thigh, boot);
    bodyGroup.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.2, 0.62, 12), shirtMat);
  torso.scale.set(1.12, 1, 0.78);
  torso.position.y = 1.14;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.54, 0.34), vestMat);
  vest.position.y = 1.15;
  vest.castShadow = true;
  bodyGroup.add(vest);

  for (const px of [-0.13, 0.13]) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.05), stdMat(0x524530, 0.9));
    pocket.position.set(px, 1.04, -0.17);
    bodyGroup.add(pocket);
  }

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.54, 0);
  bodyGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.14, 8), skinMat);
  neck.position.y = -0.02;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), skinMat);
  head.position.y = 0.12;
  head.castShadow = true;
  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.168, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
    capMat
  );
  capDome.position.y = 0.15;
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.024, 0.18), capMat);
  capBrim.position.set(0, 0.16, -0.16);
  capBrim.rotation.x = 0.08;
  const glasses = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.045, 0.06),
    new THREE.MeshPhysicalMaterial({ color: 0x12161c, roughness: 0.12, metalness: 0.7, clearcoat: 1 })
  );
  glasses.position.set(0, 0.12, -0.145);
  headGroup.add(neck, head, capDome, capBrim, glasses);

  const makeArm = (sx: number) => {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.3, 1.39, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.44, 10), shirtMat);
    sleeve.position.y = -0.22;
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), skinMat);
    hand.position.y = -0.46;
    arm.add(sleeve, hand);
    bodyGroup.add(arm);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const handRodPivot = new THREE.Group();
  handRodPivot.position.set(0, -0.45, -0.03);
  handRodPivot.rotation.set(-0.98, 0.08, 0.08);
  rightArm.add(handRodPivot);

  const rodHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.34, 8), stdMat(0xb08050, 0.8));
  rodHandle.position.y = 0.12;
  const rodShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.02, 2.2, 8),
    new THREE.MeshPhysicalMaterial({ color: 0x20262e, roughness: 0.22, metalness: 0.55, clearcoat: 0.7 })
  );
  rodShaft.position.y = 1.28;
  rodShaft.castShadow = true;
  const handRodTip = new THREE.Object3D();
  handRodTip.position.set(0, 2.38, 0);
  handRodPivot.add(rodHandle, rodShaft, handRodTip);

  return {
    group,
    bodyGroup,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    handRodPivot,
    handRodTip,
  };
}

export interface FlyingBirdRig {
  group: THREE.Group;
  body: THREE.Mesh;
  head: THREE.Group;
  leftWingPivot: THREE.Group;
  rightWingPivot: THREE.Group;
  leftOuterWing: THREE.Group;
  rightOuterWing: THREE.Group;
}

export function buildFlyingBirdRig(variant: 'gull' | 'duck' = 'gull'): FlyingBirdRig {
  const group = new THREE.Group();

  const isGull = variant === 'gull';
  const bodyColor = isGull ? 0xf2f6fa : 0x6b5340;
  const backColor = isGull ? 0xd5dfe8 : 0x4b3b2c;
  const wingInnerColor = isGull ? 0xc8d4df : 0x5c4a38;
  const wingTipColor = isGull ? 0x26313c : 0x2a3340;
  const headColor = isGull ? 0xffffff : 0x1b5e3c;
  const beakColor = isGull ? 0xf2a922 : 0xd99b26;

  const bodyMat = stdMat(bodyColor, 0.58);
  const backMat = stdMat(backColor, 0.65);
  const wingMat = stdMat(wingInnerColor, 0.62);
  const tipMat = stdMat(wingTipColor, 0.68);
  const headMat = stdMat(headColor, isGull ? 0.52 : 0.42, isGull ? 0 : 0.12);
  const beakMat = stdMat(beakColor, 0.42);
  const eyeMat = stdMat(0x0b0e12, 0.12);

  // Streamlined 3D torso facing +X
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), bodyMat);
  body.scale.set(1.95, 0.82, 0.86);
  body.castShadow = true;
  group.add(body);

  // Dorsal mantle / plumage saddle
  const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.112, 10, 8), backMat);
  mantle.scale.set(1.55, 0.55, 0.8);
  mantle.position.set(-0.02, 0.04, 0);
  group.add(mantle);

  // Fanned 3D tail feathers toward -X
  const tailGeo = new THREE.ConeGeometry(0.085, 0.24, 5);
  tailGeo.rotateZ(Math.PI / 2);
  tailGeo.scale(1, 0.22, 1.35);
  const tail = new THREE.Mesh(tailGeo, isGull ? bodyMat : tipMat);
  tail.position.set(-0.26, 0.02, 0);
  tail.rotation.z = 0.12;
  group.add(tail);

  // Neck + Head + Pointed Beak group at +X
  const head = new THREE.Group();
  head.position.set(0.2, 0.05, 0);
  group.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.068, 0.11, 8), isGull ? bodyMat : headMat);
  neck.rotation.z = -0.58;
  neck.position.set(0.02, 0.02, 0);
  head.add(neck);

  if (!isGull) {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.012, 6, 12), bodyMat);
    collar.rotation.y = Math.PI / 2;
    collar.rotation.x = 0.55;
    collar.position.set(0.015, 0.015, 0);
    head.add(collar);
  }

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), headMat);
  skull.scale.set(1.15, 0.96, 0.92);
  skull.position.set(0.07, 0.065, 0);
  head.add(skull);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.115, 6).rotateZ(-Math.PI / 2), beakMat);
  beak.scale.set(1, 0.72, 0.85);
  beak.position.set(0.165, 0.055, 0);
  head.add(beak);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), eyeMat);
    eye.position.set(0.095, 0.082, side * 0.052);
    head.add(eye);
  }

  // Hierarchical 2-segment wings: inner shoulder pivot -> wrist -> outer primary tip
  const makeWing = (side: -1 | 1): { pivot: THREE.Group; outer: THREE.Group } => {
    const pivot = new THREE.Group();
    pivot.position.set(0.03, 0.035, side * 0.075);

    // Swept inner wing
    const innerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.024, 0.28), wingMat);
    innerMesh.position.set(-0.02, 0, side * 0.14);
    innerMesh.rotation.y = side * -0.18;
    innerMesh.castShadow = true;
    pivot.add(innerMesh);

    const outer = new THREE.Group();
    outer.position.set(-0.04, 0, side * 0.27);
    pivot.add(outer);

    // Tapered swept primary wingtip
    const tipGeo = new THREE.ConeGeometry(0.085, 0.34, 4);
    tipGeo.rotateX(side * (Math.PI / 2));
    tipGeo.scale(1.1, 0.18, 1);
    const tipMesh = new THREE.Mesh(tipGeo, tipMat);
    tipMesh.position.set(-0.04, 0, side * 0.16);
    tipMesh.rotation.y = side * -0.34;
    tipMesh.castShadow = true;
    outer.add(tipMesh);

    if (!isGull) {
      const speculum = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.1), stdMat(0x2d62a8, 0.35, 0.25));
      speculum.position.set(-0.05, 0.005, side * 0.04);
      outer.add(speculum);
    }

    group.add(pivot);
    return { pivot, outer };
  };

  const left = makeWing(-1);
  const right = makeWing(1);

  return {
    group,
    body,
    head,
    leftWingPivot: left.pivot,
    rightWingPivot: right.pivot,
    leftOuterWing: left.outer,
    rightOuterWing: right.outer,
  };
}

export function animateFlyingBirdRig(
  rig: FlyingBirdRig,
  t: number,
  phase: number,
  gliding = false,
  flapSpeed = 7.4
): void {
  if (gliding) {
    const glideTilt = 0.14 + Math.sin(t * 2.2 + phase) * 0.05;
    rig.leftWingPivot.rotation.x = glideTilt;
    rig.rightWingPivot.rotation.x = -glideTilt;
    rig.leftOuterWing.rotation.x = -0.1;
    rig.rightOuterWing.rotation.x = 0.1;
    rig.head.rotation.z = Math.sin(t * 1.4 + phase) * 0.05;
    return;
  }

  const w = t * flapSpeed + phase;
  const innerFlap = Math.sin(w) * 0.56 + 0.06;
  const outerFlap = Math.sin(w - 0.65) * 0.44;
  // +X rotation lifts -Z (left wing) up and -X rotation lifts +Z (right wing) up
  rig.leftWingPivot.rotation.x = innerFlap;
  rig.rightWingPivot.rotation.x = -innerFlap;
  rig.leftOuterWing.rotation.x = outerFlap;
  rig.rightOuterWing.rotation.x = -outerFlap;
  rig.body.position.y = -Math.sin(w) * 0.025;
  rig.head.rotation.z = Math.sin(w) * 0.04;
}

export function animatePlayerRig(
  rig: PlayerRig,
  t: number,
  walkPhase: number,
  speedNorm: number,
  pitch: number,
  rodVisible: boolean,
  castCharge: number,
  rodLean: number,
  rodBend = 0,
  swimming = false,
  diving = false
): void {
  if (swimming) {
    rig.handRodPivot.visible = false;
    rig.bodyGroup.rotation.x = diving ? -1.16 : -0.94;
    rig.bodyGroup.position.y = diving ? -0.45 : -0.58 + Math.sin(t * 3.1) * 0.04;
    rig.headGroup.rotation.x = diving ? 0.55 : 0.72;
    const stroke = t * (3.6 + speedNorm * 4.5);
    rig.leftArm.rotation.x = Math.sin(stroke) * 1.25 - 0.65;
    rig.rightArm.rotation.x = Math.sin(stroke + Math.PI) * 1.25 - 0.65;
    rig.rightArm.rotation.z = 0.2;
    rig.leftLeg.rotation.x = Math.sin(stroke * 1.6) * 0.52;
    rig.rightLeg.rotation.x = -Math.sin(stroke * 1.6) * 0.52;
    return;
  }

  rig.bodyGroup.rotation.x = 0;
  const stride = Math.sin(walkPhase) * 0.58 * speedNorm;
  rig.leftLeg.rotation.x = stride;
  rig.rightLeg.rotation.x = -stride;

  const bob = Math.abs(Math.sin(walkPhase)) * 0.055 * speedNorm + Math.sin(t * 2.1) * 0.012;
  rig.bodyGroup.position.y = bob;
  rig.headGroup.rotation.x = THREE.MathUtils.clamp(pitch * 0.55, -0.45, 0.45);

  rig.leftArm.rotation.x = -stride * 0.65 + (rodVisible ? 0.25 : 0);
  rig.handRodPivot.visible = rodVisible;

  if (rodVisible) {
    rig.rightArm.rotation.x = 0.68 - castCharge * 0.65 + rodBend * 0.22;
    rig.rightArm.rotation.z = rodLean * 0.28;
    rig.handRodPivot.rotation.x = -0.92 - castCharge * 0.35 + rodBend * 0.45;
  } else {
    rig.rightArm.rotation.x = stride * 0.65;
    rig.rightArm.rotation.z = 0;
  }
}

export interface HorizonVillageRig {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  lighthouseBeacon: THREE.Group;
  lighthouseLampMat: THREE.MeshStandardMaterial;
  beamMat: THREE.MeshBasicMaterial;
}

export function buildHorizonVillage(): HorizonVillageRig {
  const group = new THREE.Group();

  const wallMat = stdMat(0xcbbda8, 0.88);
  const logMat = stdMat(0x6e4d33, 0.85);
  const roofDarkMat = stdMat(0x523426, 0.82);
  const roofSlateMat = stdMat(0x3b4c5a, 0.78);
  const whiteBrickMat = stdMat(0xedeae2, 0.82);
  const redStripeMat = stdMat(0xb8382c, 0.75);
  const dockMat = stdMat(0x7c5a3c, 0.86);

  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xffae42,
    emissiveIntensity: 0.4,
    roughness: 0.35,
  });

  // Distant village cottages along the far shore (-98 .. -84 Z)
  const cottages: Array<[number, number, number, number, boolean]> = [
    [-46, -89, 1.05, 0.28, false],
    [-35, -93, 1.25, -0.15, true],
    [-22, -95, 0.95, 0.4, false],
    [-8, -96, 1.32, 0.08, true],
    [8, -94, 1.08, -0.32, false],
    [23, -91, 1.2, 0.22, true],
    [38, -88, 1.0, -0.25, false],
  ];

  for (const [cx, cz, sc, rot, isStone] of cottages) {
    const c = new THREE.Group();
    c.position.set(cx, 0.55, cz);
    c.rotation.y = rot;
    c.scale.setScalar(sc);

    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.7, 3.4), isStone ? wallMat : logMat);
    body.position.y = 1.35;
    c.add(body);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.5, 2.1, 4), isStone ? roofSlateMat : roofDarkMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 3.65;
    c.add(roof);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, 0.45), stdMat(0x63554c, 0.92));
    chimney.position.set(1.1, 3.8, -0.6);
    c.add(chimney);

    for (const wx of [-1.05, 1.05]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.85), windowMat);
      win.position.set(wx, 1.45, 1.72);
      c.add(win);
    }

    // Distant fishing jetty in front of village houses
    if (isStone) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 5.2), dockMat);
      pier.position.set(0, -0.18, 4.6);
      c.add(pier);
    }

    group.add(c);
  }

  // Far coastal headland Lighthouse (on the right rocky promontory)
  const lh = new THREE.Group();
  lh.position.set(66, 0.6, -78);

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.4, 2.4, 12), stdMat(0x4b535c, 0.92));
  plinth.position.y = 1.0;
  lh.add(plinth);

  const lowerTower = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.7, 6.2, 14), whiteBrickMat);
  lowerTower.position.y = 5.1;
  lh.add(lowerTower);

  const redBand = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.1, 3.4, 14), redStripeMat);
  redBand.position.y = 9.9;
  lh.add(redBand);

  const upperTower = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.85, 3.6, 14), whiteBrickMat);
  upperTower.position.y = 13.4;
  lh.add(upperTower);

  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.1, 0.45, 16), stdMat(0x232a32, 0.72));
  gallery.position.y = 15.3;
  lh.add(gallery);

  const lighthouseLampMat = new THREE.MeshStandardMaterial({
    color: 0xfff2ba,
    emissive: 0xffd566,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 1.65, 12), lighthouseLampMat);
  lantern.position.y = 16.3;
  lh.add(lantern);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.45, 12), redStripeMat);
  cap.position.y = 17.8;
  lh.add(cap);

  const lighthouseBeacon = new THREE.Group();
  lighthouseBeacon.position.y = 16.3;
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe69c,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.ConeGeometry(4.8, 38, 12, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, 19);
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  lighthouseBeacon.add(beamMesh);
  lh.add(lighthouseBeacon);

  group.add(lh);

  return {
    group,
    windowMat,
    lighthouseBeacon,
    lighthouseLampMat,
    beamMat,
  };
}
