// PTD Maps — Gerador 3D Three.js r170 para Biomas TERRA (Cânion Dourado) e ÁGUA/PRAIA (Praia dos Corais)
// Nível Fácil (Tier 1) — Espírito Pokémon + Paleta Folhaverde.png + Área Livre do Treinador (TFT)

import * as THREE from './vendor/three.module.min.js';
import {
  CANVAS_W, CANVAS_H, WORLD_W, TILT_FACTOR,
  TFT_TRAINER_ZONE,
  pxToWorld, worldToPxExact, createOfficialCamera, createRng,
  sampleSvgPathPx, resamplePolyline, setupLighting,
} from './bugDioramaBuilder.mjs';

function buildRibbonGeometry(ptsPx, halfWidthPx, thickness, yBase) {
  const ext = ptsPx.slice();
  if (ext.length >= 2) {
    const p0 = ext[0], p1 = ext[1];
    const d0 = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
    ext.unshift({ x: p0.x - ((p1.x - p0.x) / d0) * 140, y: p0.y - ((p1.y - p0.y) / d0) * 140 });
    const pn = ext[ext.length - 1], pm = ext[ext.length - 2];
    const dn = Math.hypot(pn.x - pm.x, pn.y - pm.y) || 1;
    ext.push({ x: pn.x + ((pn.x - pm.x) / dn) * 140, y: pn.y + ((pn.y - pm.y) / dn) * 140 });
  }
  const leftTop = [], rightTop = [], leftBot = [], rightBot = [];
  for (let i = 0; i < ext.length; i++) {
    const prev = ext[Math.max(0, i - 1)];
    const next = ext[Math.min(ext.length - 1, i + 1)];
    let tx = next.x - prev.x, ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    const nx = ty, ny = -tx;
    const pL = pxToWorld(ext[i].x + nx * halfWidthPx, ext[i].y + ny * halfWidthPx);
    const pR = pxToWorld(ext[i].x - nx * halfWidthPx, ext[i].y - ny * halfWidthPx);
    const pLb = pxToWorld(ext[i].x + nx * (halfWidthPx + 4.0), ext[i].y + ny * (halfWidthPx + 4.0));
    const pRb = pxToWorld(ext[i].x - nx * (halfWidthPx + 4.0), ext[i].y - ny * (halfWidthPx + 4.0));
    leftTop.push([pL.x, yBase + thickness, pL.z]);
    rightTop.push([pR.x, yBase + thickness, pR.z]);
    leftBot.push([pLb.x, yBase, pLb.z]);
    rightBot.push([pRb.x, yBase, pRb.z]);
  }
  const positions = [];
  const pushQuad = (a, b, c, d) => { positions.push(...a, ...b, ...c, ...a, ...c, ...d); };
  for (let i = 0; i < ext.length - 1; i++) {
    pushQuad(leftTop[i], rightTop[i], rightTop[i + 1], leftTop[i + 1]);
    pushQuad(leftBot[i], leftTop[i], leftTop[i + 1], leftBot[i + 1]);
    pushQuad(rightTop[i], rightBot[i], rightBot[i + 1], rightTop[i + 1]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

const mat = (color, opts = {}) =>
  new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.86,
    metalness: opts.metalness ?? 0.0,
    flatShading: opts.flat ?? true,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });

export const BIOME_THEMES = {
  'terra-facil': {
    name: 'Cânion Dourado (TERRA Fácil)',
    seed: 202631,
    skyBg: 0xe9a458,
    sunColor: 0xfff3d4,
    sunIntensity: 1.42,
    hemiSky: 0xfff8e2,
    hemiGround: 0xa86432,
    hemiIntensity: 0.96,
  },
  'praia-facil': {
    name: 'Praia dos Corais (ÁGUA Fácil)',
    seed: 202641,
    skyBg: 0x35a8cc,
    sunColor: 0xfff7e0,
    sunIntensity: 1.42,
    hemiSky: 0xeefbff,
    hemiGround: 0xc2a868,
    hemiIntensity: 1.0,
  },
};

function makeClearanceChecker(hunt, sampledPaths) {
  const allSlots = [
    ...hunt.lane.map(([x, y]) => ({ x, y })),
    ...hunt.front.map(([x, y]) => ({ x, y })),
    ...hunt.rear.map(([x, y]) => ({ x, y })),
  ];
  const distToRoadsPx = (px, py) => {
    let best = Infinity;
    for (const pts of sampledPaths) {
      for (let i = 0; i < pts.length; i++) {
        const d = Math.hypot(px - pts[i].x, py - pts[i].y);
        if (d < best) best = d;
      }
    }
    return best;
  };
  const placedObjects = [];
  const isClear = (px, py, baseRpx, heightWorld, opts = {}) => {
    const minRoad = opts.minRoad ?? (46 + baseRpx + 10);
    if (distToRoadsPx(px, py) < minRoad) return false;
    const topShiftPx = heightWorld * 10.4;
    const canopyTopY = py - topShiftPx;
    const canopyHalfW = baseRpx * (opts.canopyFactor ?? 1.05);
    const tftPad = 22;
    if (
      px + canopyHalfW > TFT_TRAINER_ZONE.x - tftPad &&
      px - canopyHalfW < TFT_TRAINER_ZONE.x + TFT_TRAINER_ZONE.w + tftPad &&
      py + baseRpx > TFT_TRAINER_ZONE.y - tftPad &&
      canopyTopY - canopyHalfW * 0.5 < TFT_TRAINER_ZONE.y + TFT_TRAINER_ZONE.h + tftPad
    ) return false;

    for (const pts of sampledPaths) {
      const start = pts[0], end = pts[pts.length - 1];
      if (px < 130 && Math.abs(py - start.y) < 98 + heightWorld * 13) return false;
      if (px > CANVAS_W - 130 && Math.abs(py - end.y) < 98 + heightWorld * 13) return false;
    }
    for (const s of allSlots) {
      if (Math.hypot(px - s.x, py - s.y) < 46 + baseRpx) return false;
      const overlapX = px - canopyHalfW < s.x + 42 && px + canopyHalfW > s.x - 42;
      const overlapY = canopyTopY - canopyHalfW * 0.6 < s.y + 38 && py + baseRpx * 0.6 > s.y - 54;
      if (overlapX && overlapY) return false;
    }
    if (!opts.allowOverlap) {
      for (const o of placedObjects) {
        if (Math.hypot(px - o.x, py - o.y) < o.r + baseRpx * 0.82) return false;
      }
    }
    return true;
  };
  return { allSlots, distToRoadsPx, placedObjects, isClear };
}

function finalizeSceneMetrics(root, allSlots, camera, seed) {
  let maxReprojErr = 0;
  for (const s of allSlots) {
    const w = pxToWorld(s.x, s.y);
    const proj = worldToPxExact(w.x, 0, w.z, camera);
    const err = Math.hypot(proj.x - s.x, proj.y - s.y);
    if (err > maxReprojErr) maxReprojErr = err;
  }
  let triangles = 0, drawCalls = 0;
  root.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      drawCalls++;
      const g = obj.geometry;
      triangles += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    }
  });
  return { seed, triangles: Math.round(triangles), drawCalls, maxReprojErrPx: Number(maxReprojErr.toFixed(4)) };
}

// ===========================================================================
// 1) BIOMA TERRA FÁCIL — CÂNION DOURADO (canion-dourado)
// Inspirado diretamente no canto inferior esquerdo de Folhaverde.png!
// ===========================================================================
export function buildTerraEasyScene(hunt, customSeed = null) {
  const theme = BIOME_THEMES['terra-facil'];
  const rng = createRng(customSeed ?? theme.seed);
  const camera = createOfficialCamera();

  const root = new THREE.Group();
  root.name = `Hunt_${hunt.id}`;
  const groups = { Ground: new THREE.Group(), Roads: new THREE.Group(), Vegetation: new THREE.Group(), Props: new THREE.Group(), Animated: new THREE.Group() };
  Object.entries(groups).forEach(([k, g]) => { g.name = k; root.add(g); });

  const mats = {
    sandBase: mat(0xe8a156, { roughness: 0.92, flat: false }),
    sandLight: mat(0xf4be74, { roughness: 0.92, flat: false }),
    clayMid: mat(0xd88844, { roughness: 0.92, flat: false }),
    clayDeep: mat(0xc26e32, { roughness: 0.93, flat: false }),
    // Trilha clara calcária para contraste instantâneo no solo terracota!
    roadFill: mat(0xf7e3b5, { roughness: 0.9, flat: false }),
    roadBorder: mat(0xc57d40, { roughness: 0.92, flat: true }),
    roadAccent: mat(0xfcf0cf, { roughness: 0.9, flat: false }),
    // Camadas de mesa rochosa estilo Folhaverde.png!
    mesaBot: mat(0xb55d2c, { roughness: 0.9 }),
    mesaMid: mat(0xd97d38, { roughness: 0.88 }),
    mesaTop: mat(0xf2b857, { roughness: 0.86 }),
    mesaCap: mat(0xf8cf75, { roughness: 0.85 }),
    cactus: mat(0x4ea346, { roughness: 0.82 }),
    cactusDark: mat(0x3a8235, { roughness: 0.84 }),
    cactusFlower: mat(0xff6b6b, { roughness: 0.72 }),
    cactusFlowerY: mat(0xffd93d, { roughness: 0.72 }),
    dryGrassA: mat(0xb8a33e, { roughness: 0.86 }),
    dryGrassB: mat(0x8fa138, { roughness: 0.88 }),
    boneFossil: mat(0xf5ead2, { roughness: 0.82 }),
    fossilRock: mat(0x8e867c, { roughness: 0.9 }),
    boulder: mat(0x8d8d87, { roughness: 0.88 }),
    boulderLight: mat(0xa8a79f, { roughness: 0.86 }),
    tunnelDark: mat(0x2b180e, { roughness: 0.96 }),
    quartzCrystal: mat(0x7be0f5, { roughness: 0.25, emissive: 0x1a7f9c, emissiveIntensity: 0.2 }),
    amberCrystal: mat(0xffb732, { roughness: 0.28, emissive: 0xb35900, emissiveIntensity: 0.22 }),
    woodFence: mat(0x965d34, { roughness: 0.86 }),
    woodCut: mat(0xe3bc84, { roughness: 0.86 }),
    campA: mat(0xd66838, { roughness: 0.82 }),
    campB: mat(0xf8f0dc, { roughness: 0.82 }),
    metal: mat(0x6c757d, { roughness: 0.5, metalness: 0.35 }),
    lanternGlow: mat(0xffe17d, { roughness: 0.3, emissive: 0xffb703, emissiveIntensity: 0.65, flat: false }),
    lanternFrame: mat(0x4a3525, { roughness: 0.85 }),
    pokeballRed: mat(0xe64848, { roughness: 0.65 }),
    pokeballWhite: mat(0xf7f7f2, { roughness: 0.68 }),
    pokeballBand: mat(0x2d3238, { roughness: 0.75 }),
  };

  // 1) GROUND
  const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), mats.sandBase);
  groundPlane.rotation.x = -Math.PI / 2; groundPlane.receiveShadow = true; groundPlane.name = 'Ground_Base';
  groups.Ground.add(groundPlane);

  const diskGeo = new THREE.CylinderGeometry(1.8, 2.0, 0.04, 14);
  const addSandPatch = (px, py, rx, rz, rot, material, yOff = 0.012) => {
    const w = pxToWorld(px, py);
    const m = new THREE.Mesh(diskGeo, material);
    m.position.set(w.x, yOff, w.z); m.scale.set(rx, 1, rz); m.rotation.y = rot; m.receiveShadow = true;
    groups.Ground.add(m);
  };
  addSandPatch(700, 465, 7.2, 5.2, 0.08, mats.sandLight, 0.012);
  addSandPatch(210, 415, 5.4, 4.4, -0.15, mats.sandLight, 0.012);
  addSandPatch(1140, 460, 4.5, 4.2, 0.2, mats.sandLight, 0.012);
  addSandPatch(170, 150, 6.2, 4.2, 0.2, mats.clayMid, 0.011);
  addSandPatch(1480, 770, 6.5, 4.3, -0.12, mats.clayMid, 0.011);
  addSandPatch(710, 865, 7.6, 3.0, 0.05, mats.clayDeep, 0.011);

  // 2) ROADS
  const sampledPaths = hunt.paths.map((d) => resamplePolyline(sampleSvgPathPx(d, 28, 10), 9));
  sampledPaths.forEach((pts, idx) => {
    const b = new THREE.Mesh(buildRibbonGeometry(pts, 50, 0.045, 0.012), mats.roadBorder); b.receiveShadow = true; b.name = `Road_Border_${idx}`; groups.Roads.add(b);
    const r = new THREE.Mesh(buildRibbonGeometry(pts, 44.5, 0.032, 0.048), mats.roadFill); r.receiveShadow = true; r.name = `Road_Surface_${idx}`; groups.Roads.add(r);
    const c = new THREE.Mesh(buildRibbonGeometry(pts, 25, 0.014, 0.074), mats.roadAccent); c.receiveShadow = true; c.name = `Road_Center_${idx}`; groups.Roads.add(c);
  });

  // 3) HUB DO TREINADOR (TFT) — Acampamento de Escavação Kanto (canto superior direito)
  {
    const g = new THREE.Group(); g.name = 'Props_TrainerHub_TFT';
    const cx = TFT_TRAINER_ZONE.x + TFT_TRAINER_ZONE.w * 0.5;
    const cy = TFT_TRAINER_ZONE.y + TFT_TRAINER_ZONE.h * 0.52;
    const wc = pxToWorld(cx, cy);
    const hw = (TFT_TRAINER_ZONE.w * 0.48 * WORLD_W) / CANVAS_W;
    const hd = (TFT_TRAINER_ZONE.h * 0.46 * WORLD_W) / (CANVAS_W * TILT_FACTOR);

    const rim = new THREE.Mesh(new THREE.BoxGeometry(hw * 2.02, 0.1, hd * 2.02), mats.mesaMid);
    rim.position.set(wc.x, 0.05, wc.z); rim.receiveShadow = true; g.add(rim);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.92, 0.1, hd * 1.9), mats.roadAccent);
    floor.position.set(wc.x, 0.07, wc.z); floor.receiveShadow = true; g.add(floor);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.95, 0.02, 24), mats.roadFill);
    ring.position.set(wc.x - 0.4, 0.125, wc.z + 0.35); ring.receiveShadow = true; g.add(ring);

    const leftX = wc.x - hw * 0.98, rightX = wc.x + hw * 0.96, topZ = wc.z - hd * 0.94, botZ = wc.z + hd * 0.96;
    const addFence = (x1, z1, x2, z2) => {
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz), n = Math.max(2, Math.round(len / 2.2) + 1);
      for (let k = 0; k < n; k++) {
        const t = k / (n - 1);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.15, 0.34), mats.woodFence);
        post.position.set(x1 + dx * t, 0.64, z1 + dz * t); post.castShadow = true; g.add(post);
      }
      const ang = -Math.atan2(dz, dx);
      [0.46, 0.86].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.18, 0.14), mats.woodFence);
        rail.position.set((x1 + x2) * 0.5, ry, (z1 + z2) * 0.5); rail.rotation.y = ang; rail.castShadow = true; g.add(rail);
      });
    };
    addFence(leftX, topZ + 0.6, leftX, botZ - 0.6);
    addFence(leftX + 0.4, botZ, wc.x - 3.0, botZ);
    addFence(wc.x + 3.0, botZ, rightX - 0.5, botZ);

    [-2.9, 2.9].forEach((ox) => {
      const lx = wc.x + ox;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.55, 6), mats.lanternFrame);
      pole.position.set(lx, 0.84, botZ); pole.castShadow = true; g.add(pole);
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), mats.lanternGlow);
      lamp.position.set(lx, 1.72, botZ); g.add(lamp);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.34, 6), mats.lanternFrame);
      cap.position.set(lx, 2.02, botZ); cap.castShadow = true; g.add(cap);
    });

    // Toldo de Expedição (terracota & creme) + Caixa + Picareta de Escavação no cantinho!
    const tent = new THREE.Group(); tent.position.set(rightX - 2.3, 0.14, topZ + 1.85);
    [[-1.6, -1.0], [1.6, -1.0], [-1.6, 1.0], [1.6, 1.0]].forEach(([px, pz]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.65, 5), mats.woodFence);
      st.position.set(px, 0.82, pz); st.castShadow = true; tent.add(st);
    });
    for (let s = 0; s < 5; s++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.45), s % 2 === 0 ? mats.campA : mats.campB);
      sl.position.set(-1.44 + s * 0.72, 1.72, 0); sl.rotation.x = 0.14; sl.castShadow = true; tent.add(sl);
    }
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.72, 0.85), mats.woodFence);
    crate.position.set(0.65, 0.38, -0.15); crate.castShadow = true; tent.add(crate);

    // Picareta de escavação Pokémon (em vez da rede de insetos!)
    const pick = new THREE.Group(); pick.position.set(-1.9, 0.45, -0.25); pick.rotation.z = 0.42; pick.rotation.y = 0.2;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.1, 5), mats.woodCut);
    handle.position.y = 0.7; handle.castShadow = true; pick.add(handle);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.22, 0.22), mats.metal);
    head.position.set(0, 1.72, 0); head.castShadow = true; pick.add(head);
    tent.add(pick);
    g.add(tent);

    // Emblema circular caminhável
    const bx = leftX + 2.35, bz = topZ + 2.2;
    const bR = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.98, 0.03, 16, 1, false, 0, Math.PI), mats.pokeballRed);
    bR.position.set(bx, 0.15, bz); bR.rotation.y = Math.PI / 2; g.add(bR);
    const bW = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.98, 0.03, 16, 1, false, Math.PI, Math.PI), mats.pokeballWhite);
    bW.position.set(bx, 0.15, bz); bW.rotation.y = Math.PI / 2; g.add(bW);
    const bB = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.036, 0.18), mats.pokeballBand);
    bB.position.set(bx, 0.155, bz); g.add(bB);
    const bC = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.044, 12), mats.pokeballWhite);
    bC.position.set(bx, 0.16, bz); g.add(bC);

    groups.Props.add(g);
  }

  const { allSlots, placedObjects, isClear } = makeClearanceChecker(hunt, sampledPaths);

  // -------------------------------------------------------------------------
  // BIBLIOTECA 3D DO BIOMA TERRA (10 OBJETOS ÚNICOS, ZERO REPETIÇÃO!)
  // -------------------------------------------------------------------------

  // 1) Mesa Rochosa Escalonada em Camadas (idêntica ao canto inf. esq. de Folhaverde.png!)
  function addLayeredMesa(px, py, scale = 1.0, tall = true) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * Math.PI * 2; g.scale.setScalar(scale);
    const tiers = tall
      ? [[0, 1.85, 1.62, 0.95, mats.mesaBot], [0.92, 1.56, 1.32, 0.85, mats.mesaMid], [1.72, 1.24, 1.08, 0.72, mats.mesaTop], [2.4, 1.02, 0.96, 0.22, mats.mesaCap]]
      : [[0, 1.55, 1.35, 0.75, mats.mesaBot], [0.72, 1.28, 1.05, 0.65, mats.mesaMid], [1.32, 1.0, 0.92, 0.22, mats.mesaCap]];
    tiers.forEach(([by, rb, rt, h, material]) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 7), material);
      m.position.y = by + h * 0.5; m.castShadow = true; m.receiveShadow = true; g.add(m);
    });
    g.name = `MesaRock_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 28 * scale });
  }

  // 2) MARCO PRINCIPAL: Mesa Rochosa do Fóssil Espiral (espírito Pokémon Kanto!)
  function addFossilMesaLandmark(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(1.22);
    // Base escalonada
    [[0, 2.35, 2.05, 0.95, mats.mesaBot], [0.92, 1.98, 1.75, 0.82, mats.mesaMid], [1.7, 1.68, 1.58, 0.28, mats.mesaCap]].forEach(([by, rb, rt, h, m]) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 8), m);
      mesh.position.y = by + h * 0.5; mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh);
    });
    // Pedra do Fóssil Espiral no topo!
    const slab = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.22, 0.26, 10), mats.fossilRock);
    slab.position.y = 2.08; slab.castShadow = true; g.add(slab);
    // Espiral calcária esculpida (estilo Helix Fossil original!)
    for (let k = 0; k < 12; k++) {
      const ang = k * 0.62;
      const rad = 0.14 + k * 0.068;
      const seg = new THREE.Mesh(new THREE.SphereGeometry(0.14 + k * 0.008, 6, 5), mats.boneFossil);
      seg.position.set(Math.cos(ang) * rad, 2.24, Math.sin(ang) * rad);
      seg.scale.set(1.1, 0.65, 1.1);
      g.add(seg);
    }
    g.name = 'Landmark_FossilMesa';
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 50 });
  }

  // 3) Cacto Estilizado com Florzinha (igualzinho ao cacto de Folhaverde.png!)
  function addDesertCactus(px, py, scale = 1.0, twoArms = true) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * Math.PI * 2; g.scale.setScalar(scale);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 2.1, 7), mats.cactus);
    body.position.y = 1.05; body.castShadow = true; g.add(body);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.38, 7, 5), mats.cactus);
    dome.position.y = 2.1; g.add(dome);
    // Braço 1
    const arm1H = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.72, 6), mats.cactusDark);
    arm1H.rotation.z = Math.PI / 2; arm1H.position.set(0.54, 1.15, 0); arm1H.castShadow = true; g.add(arm1H);
    const arm1V = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.78, 6), mats.cactus);
    arm1V.position.set(0.84, 1.5, 0); arm1V.castShadow = true; g.add(arm1V);
    if (twoArms) {
      const arm2H = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.65, 6), mats.cactusDark);
      arm2H.rotation.z = Math.PI / 2; arm2H.position.set(-0.5, 0.85, 0); arm2H.castShadow = true; g.add(arm2H);
      const arm2V = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 0.7, 6), mats.cactus);
      arm2V.position.set(-0.78, 1.18, 0); arm2V.castShadow = true; g.add(arm2V);
    }
    // Florzinha fofa no topo!
    const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), rng() > 0.45 ? mats.cactusFlower : mats.cactusFlowerY);
    fl.position.y = 2.52; g.add(fl);
    g.name = `Cactus_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  // 4) Toca de Escavação (Burrow Mound — estilo toca de Pokémon de Terra!)
  function addBurrowMound(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * Math.PI * 2; g.scale.setScalar(scale);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.42, 6, 9), mats.clayDeep);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.28; ring.castShadow = true; ring.receiveShadow = true; g.add(ring);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.14, 9), mats.tunnelDark);
    hole.position.y = 0.12; g.add(hole);
    // Pedrinhas escavadas ao redor
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.3;
      const peb = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mats.mesaTop);
      peb.position.set(Math.cos(a) * 1.38, 0.18, Math.sin(a) * 1.38); peb.castShadow = true; g.add(peb);
    }
    g.name = `BurrowMound_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 5) Arco Natural de Arenito (Sandstone Arch)
  function addSandstoneArch(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.48, 6, 10, Math.PI), mats.mesaMid);
    arch.position.y = 0.35; arch.castShadow = true; arch.receiveShadow = true; g.add(arch);
    [-1.45, 1.45].forEach((sx) => {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.72, 0.65, 6), mats.mesaBot);
      foot.position.set(sx, 0.32, 0); foot.castShadow = true; g.add(foot);
    });
    g.name = `SandstoneArch_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 28 * scale });
  }

  // 6) Costelas Fósseis Semi-enterradas na Areia
  function addBuriedFossilRibs(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    for (let k = -1; k <= 1; k++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.88 - Math.abs(k) * 0.12, 0.14, 5, 8, Math.PI * 0.85), mats.boneFossil);
      rib.position.set(k * 0.65, 0.05, 0); rib.rotation.y = Math.PI / 2; rib.castShadow = true; g.add(rib);
    }
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.9, 6), mats.boneFossil);
    spine.rotation.z = Math.PI / 2; spine.position.y = 0.15; g.add(spine);
    g.name = `FossilRibs_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 7) Geodo / Cristais Terrestres (Quartzo Azul ou Âmbar)
  function addEarthGeode(px, py, isQuartz = true, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * Math.PI * 2; g.scale.setScalar(scale);
    const base = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), mats.fossilRock);
    base.position.y = 0.35; base.scale.set(1.2, 0.55, 1.1); base.castShadow = true; g.add(base);
    const cMat = isQuartz ? mats.quartzCrystal : mats.amberCrystal;
    [[0, 0, 1.65, 0.38, 0.1, 0.06], [0.62, 0.25, 1.15, 0.3, -0.3, 0.2], [-0.55, 0.32, 1.05, 0.28, 0.32, 0.22]].forEach(([ox, oz, h, r, rz, rx]) => {
      const sh = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), cMat);
      sh.position.set(ox, h * 0.5 + 0.15, oz); sh.rotation.set(rx, rng() * 3, rz); sh.castShadow = true; g.add(sh);
    });
    g.name = `EarthGeode_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 21 * scale });
  }

  // 8) Pedra de Empurrar Pokémon (Strength Boulder) + Pilha de Pedras
  function addStrengthBoulder(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * Math.PI * 2; g.scale.setScalar(scale);
    const main = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 0), mats.boulder);
    main.position.y = 0.72; main.scale.set(1.05, 0.92, 1.05); main.castShadow = true; main.receiveShadow = true; g.add(main);
    const sub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), mats.boulderLight);
    sub.position.set(0.95, 0.3, 0.42); sub.castShadow = true; g.add(sub);
    g.name = `StrengthBoulder_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 9) Mato Alto Seco de Savana (Dry Tall Grass)
  function addDryTallGrass(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const bladeGeo = new THREE.ConeGeometry(0.24, 1.05, 4);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + (rng() - 0.5) * 0.3;
      const d = k < 3 ? 0.3 : 0.85 + rng() * 0.3;
      const bl = new THREE.Mesh(bladeGeo, k % 2 === 0 ? mats.dryGrassA : mats.dryGrassB);
      bl.position.set(Math.cos(a) * d, 0.48, Math.sin(a) * d);
      bl.rotation.set(0.2, -a, (rng() - 0.5) * 0.35);
      bl.castShadow = true; g.add(bl);
    }
    g.name = `DryTallGrass_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  // 10) Plaquinha de Rota Kanto + Barril de Mineração
  function addRouteSignAndBarrel(px, py, withBarrel = false) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.24), mats.woodFence);
    post.position.y = 0.72; post.castShadow = true; g.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.88, 0.18), mats.woodCut);
    board.position.set(0, 1.42, 0.06); board.castShadow = true; g.add(board);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.98, 0.12), mats.woodFence);
    frame.position.set(0, 1.42, 0); g.add(frame);
    if (withBarrel) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.92, 8), mats.woodFence);
      bar.position.set(1.25, 0.46, 0.35); bar.castShadow = true; g.add(bar);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.12, 8), mats.metal);
      band.position.set(1.25, 0.65, 0.35); g.add(band);
    }
    g.name = `TerraSign_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 });
  }

  // --- COMPOSIÇÃO AUTORAL DO CÂNION DOURADO (TERRA FÁCIL) ---
  // Marco principal no canto superior esquerdo (100% livre!)
  addFossilMesaLandmark(165, 165);

  // Mesas rochosas escalonadas estilo Folhaverde.png nos cantos e bordas externas
  [[62, 85, 0.95, true], [295, 72, 0.88, false], [445, 62, 0.92, true], [975, 58, 0.95, true], [1125, 65, 0.86, false],
   [64, 495, 0.88, false], [1595, 845, 1.05, true], [1495, 875, 0.86, false], [1345, 868, 0.92, true],
   [85, 875, 0.96, true], [225, 882, 0.84, false], [515, 872, 0.94, true], [865, 878, 0.9, false]].forEach(([x, y, s, tall]) => {
    if (isClear(x, y, 25 * s, (tall ? 2.6 : 1.6) * s)) addLayeredMesa(x, y, s, tall);
  });

  // Arco de Arenito natural (destaque a sudeste e norte!)
  if (isClear(1265, 852, 26, 2.2)) addSandstoneArch(1265, 852, -0.25, 1.05);
  if (isClear(1075, 155, 24, 2.0)) addSandstoneArch(1075, 155, 0.35, 0.92);

  // Tocas de Escavação (estilo Pokémon de Terra!)
  [[615, 535, 1.0], [785, 535, 0.95], [148, 315, 0.98], [1365, 735, 1.0], [1175, 225, 0.92]].forEach(([x, y, s]) => {
    if (isClear(x, y, 20, 0.9)) addBurrowMound(x, y, s);
  });

  // Costelas Fósseis Semi-enterradas
  if (isClear(700, 385, 22, 1.1)) addBuriedFossilRibs(700, 385, 0.25, 1.05);
  if (isClear(1585, 685, 22, 1.1)) addBuriedFossilRibs(1585, 685, -0.4, 0.96);

  // Geodos / Cristais Terrestres (Quartzo & Âmbar)
  if (isClear(595, 715, 20, 1.7)) addEarthGeode(595, 715, true, 1.02);
  if (isClear(1225, 175, 20, 1.7)) addEarthGeode(1225, 175, false, 0.96);
  if (isClear(1585, 345, 20, 1.7)) addEarthGeode(1585, 345, true, 0.95);

  // Pedras de Empurrar (Strength Boulders)
  [[805, 715, 1.0], [265, 245, 0.95], [1315, 315, 0.94]].forEach(([x, y, s]) => {
    if (isClear(x, y, 20, 1.3)) addStrengthBoulder(x, y, s);
  });

  // Cactos estilizados com flor (Folhaverde.png!)
  [[72, 295, 1.0, true], [285, 145, 0.92, false], [505, 72, 0.95, true], [905, 72, 0.92, false],
   [595, 425, 0.88, false], [805, 425, 0.88, true], [1165, 485, 0.92, false],
   [1435, 315, 0.95, true], [1595, 765, 1.0, true], [485, 785, 0.95, true], [985, 865, 0.94, false]].forEach(([x, y, s, two]) => {
    if (isClear(x, y, 18 * s, 2.3 * s)) addDesertCactus(x, y, s, two);
  });

  // Plaquinha de rota + barril perto do hub TFT e na entrada oeste
  if (isClear(1265, 148, 18, 1.5)) addRouteSignAndBarrel(1265, 148, true);
  if (isClear(95, 575, 16, 1.5)) addRouteSignAndBarrel(95, 575, false);

  // Mato Alto Seco de Savana nas bordas
  [[375, 72, 0.95], [645, 55, 0.96], [785, 55, 0.96], [85, 385, 0.95], [355, 865, 0.96],
   [635, 865, 0.98], [785, 865, 0.95], [1225, 875, 0.96], [1595, 625, 0.92]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.1)) addDryTallGrass(x, y, s);
  });

  // Pedrinhas soltas espalhadas pela areia
  const pebGeo = new THREE.DodecahedronGeometry(0.24, 0);
  for (let a = 0; a < 45; a++) {
    const px = 45 + rng() * (CANVAS_W - 90), py = 45 + rng() * (CANVAS_H - 90);
    if (!isClear(px, py, 10, 0.3, { allowOverlap: true })) continue;
    const w = pxToWorld(px, py);
    const p = new THREE.Mesh(pebGeo, rng() > 0.5 ? mats.mesaMid : mats.boulderLight);
    p.position.set(w.x, 0.1, w.z); p.scale.set(1.1, 0.55, 0.9); p.rotation.y = rng() * 6;
    groups.Props.add(p);
  }

  return {
    root, groups, camera, theme, sampledPaths,
    updateWind: () => {},
    metrics: finalizeSceneMetrics(root, allSlots, camera, customSeed ?? theme.seed),
  };
}

// ===========================================================================
// 2) BIOMA ÁGUA / PRAIA FÁCIL — PRAIA DOS CORAIS (praia-dos-corais)
// Inspirado na água turquesa + ponte + toldo azul-branco de Folhaverde.png!
// ===========================================================================
export function buildPraiaEasyScene(hunt, customSeed = null) {
  const theme = BIOME_THEMES['praia-facil'];
  const rng = createRng(customSeed ?? theme.seed);
  const camera = createOfficialCamera();

  const root = new THREE.Group();
  root.name = `Hunt_${hunt.id}`;
  const groups = { Ground: new THREE.Group(), Roads: new THREE.Group(), Vegetation: new THREE.Group(), Props: new THREE.Group(), Animated: new THREE.Group() };
  Object.entries(groups).forEach(([k, g]) => { g.name = k; root.add(g); });

  const mats = {
    sandBase: mat(0xf6df96, { roughness: 0.9, flat: false }),
    sandLight: mat(0xfbeab0, { roughness: 0.9, flat: false }),
    sandWet: mat(0xe3be70, { roughness: 0.82, flat: false }),
    coastGrass: mat(0x9bd646, { roughness: 0.9, flat: false }),
    coastGrassDeep: mat(0x7ac035, { roughness: 0.9, flat: false }),
    // Água turquesa vibrante estilo Folhaverde.png!
    waterShallow: mat(0x55cde0, { roughness: 0.35, flat: false }),
    waterDeep: mat(0x2ea0c4, { roughness: 0.32, flat: false }),
    foam: mat(0xf5fcff, { roughness: 0.65, flat: false }),
    // Trilha costeira quente de alto contraste na areia dourada!
    roadFill: mat(0xd89956, { roughness: 0.88, flat: false }),
    roadBorder: mat(0xa66b34, { roughness: 0.9, flat: true }),
    roadAccent: mat(0xe6b172, { roughness: 0.88, flat: false }),
    palmTrunk: mat(0xa86f3e, { roughness: 0.88 }),
    palmLeafA: mat(0x54ad39, { roughness: 0.82 }),
    palmLeafB: mat(0x6ec445, { roughness: 0.82 }),
    coconut: mat(0x693e22, { roughness: 0.86 }),
    coralPink: mat(0xff6b8b, { roughness: 0.72 }),
    coralOrange: mat(0xff9248, { roughness: 0.72 }),
    coralYellow: mat(0xffd447, { roughness: 0.72 }),
    coralPurple: mat(0x9f6ee8, { roughness: 0.72 }),
    shellCream: mat(0xfff0dc, { roughness: 0.62 }),
    shellPink: mat(0xffb3c1, { roughness: 0.65 }),
    pearl: mat(0xffffff, { roughness: 0.18, emissive: 0xdff6ff, emissiveIntensity: 0.35, flat: false }),
    boatWood: mat(0xc47b42, { roughness: 0.84 }),
    boatDark: mat(0x8a4f25, { roughness: 0.86 }),
    woodDeck: mat(0xdfa568, { roughness: 0.84 }),
    woodCut: mat(0xebd09e, { roughness: 0.84 }),
    woodFence: mat(0x9b6538, { roughness: 0.86 }),
    blueStripe: mat(0x2e86de, { roughness: 0.75 }),
    whiteStripe: mat(0xfafaf5, { roughness: 0.78 }),
    redAccent: mat(0xe84a5f, { roughness: 0.72 }),
    rockSea: mat(0x88999c, { roughness: 0.88 }),
    rockLight: mat(0xa6b5b8, { roughness: 0.86 }),
    tallGrassA: mat(0x4ca835, { roughness: 0.84 }),
    tallGrassB: mat(0x368526, { roughness: 0.86 }),
    lanternGlow: mat(0xffe17d, { roughness: 0.3, emissive: 0xffb703, emissiveIntensity: 0.65, flat: false }),
    lanternFrame: mat(0x4a3525, { roughness: 0.85 }),
    pokeballRed: mat(0xe64848, { roughness: 0.65 }),
    pokeballWhite: mat(0xf7f7f2, { roughness: 0.68 }),
    pokeballBand: mat(0x2d3238, { roughness: 0.75 }),
  };

  // 1) GROUND: Praia Dourada + Faixa Costeira Verde (Norte) + Mar Azul-Turquesa com Espuma (Sul!)
  const sandPlane = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), mats.sandBase);
  sandPlane.rotation.x = -Math.PI / 2; sandPlane.receiveShadow = true; sandPlane.name = 'Ground_Sand';
  groups.Ground.add(sandPlane);

  const diskGeo = new THREE.CylinderGeometry(1.8, 2.0, 0.04, 16);
  const addPatch = (px, py, rx, rz, rot, material, yOff = 0.012) => {
    const w = pxToWorld(px, py);
    const m = new THREE.Mesh(diskGeo, material);
    m.position.set(w.x, yOff, w.z); m.scale.set(rx, 1, rz); m.rotation.y = rot; m.receiveShadow = true;
    groups.Ground.add(m);
  };

  // Faixa de grama costeira verde-limão no topo norte (espírito rota de Kanto encontrando a praia!)
  addPatch(240, 48, 12.5, 4.4, 0.04, mats.coastGrass, 0.014);
  addPatch(650, 38, 11.5, 3.8, -0.05, mats.coastGrass, 0.014);
  addPatch(1050, 36, 10.5, 3.6, 0.04, mats.coastGrassDeep, 0.013);

  // Dunas suaves de areia clara nas clareiras centrais
  addPatch(505, 355, 6.2, 4.2, 0.1, mats.sandLight, 0.013);
  addPatch(940, 455, 6.0, 4.4, -0.1, mats.sandLight, 0.013);

  // LINHA COSTEIRA / MAR AZUL-TURQUESA AO SUL (y > 700, 100% fora das vagas e trilhas!)
  const seaCoastPts = [
    [-120, 745], [80, 750], [260, 725], [460, 735], [680, 720],
    [900, 748], [1120, 755], [1340, 732], [1560, 745], [1820, 735],
  ];
  // Constrói polígono suave de água/espuma/areia úmida ao sul da curva costeira
  const buildCoastStrip = (yOffsetPx, yMesh, material, name) => {
    const shape = new THREE.Shape();
    const first = pxToWorld(seaCoastPts[0][0], seaCoastPts[0][1] + yOffsetPx);
    shape.moveTo(first.x, -first.z);
    for (let i = 1; i < seaCoastPts.length; i++) {
      const p = pxToWorld(seaCoastPts[i][0], seaCoastPts[i][1] + yOffsetPx);
      shape.lineTo(p.x, -p.z);
    }
    const br = pxToWorld(1820, 1120), bl = pxToWorld(-120, 1120);
    shape.lineTo(br.x, -br.z);
    shape.lineTo(bl.x, -bl.z);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    const mesh = new THREE.Mesh(geo, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = yMesh;
    mesh.receiveShadow = true;
    mesh.name = name;
    groups.Ground.add(mesh);
  };
  buildCoastStrip(-28, 0.016, mats.sandWet, 'Coast_WetSand');
  buildCoastStrip(0, 0.028, mats.foam, 'Coast_Foam');
  buildCoastStrip(18, 0.036, mats.waterShallow, 'Coast_WaterShallow');
  buildCoastStrip(64, 0.044, mats.waterDeep, 'Coast_WaterDeep');

  // Risquinhos brancos de brilho/correnteza na água (assinatura exata do rio de Folhaverde.png!)
  const rippleGeo = new THREE.BoxGeometry(1.5, 0.02, 0.16);
  [[140, 825], [320, 865], [510, 815], [690, 885], [880, 835], [1070, 875], [1260, 825], [1460, 870], [1600, 818], [410, 905], [990, 908]].forEach(([rx, ry]) => {
    const w = pxToWorld(rx, ry);
    const rip = new THREE.Mesh(rippleGeo, mats.foam);
    rip.position.set(w.x, 0.06, w.z);
    rip.scale.x = 0.7 + rng() * 0.7;
    groups.Ground.add(rip);
  });

  // 2) ROADS (Passarela costeira / areia compactada de alto contraste!)
  const sampledPaths = hunt.paths.map((d) => resamplePolyline(sampleSvgPathPx(d, 28, 10), 9));
  sampledPaths.forEach((pts, idx) => {
    const b = new THREE.Mesh(buildRibbonGeometry(pts, 50, 0.045, 0.015), mats.roadBorder); b.receiveShadow = true; b.name = `Road_Border_${idx}`; groups.Roads.add(b);
    const r = new THREE.Mesh(buildRibbonGeometry(pts, 44.5, 0.032, 0.052), mats.roadFill); r.receiveShadow = true; r.name = `Road_Surface_${idx}`; groups.Roads.add(r);
    const c = new THREE.Mesh(buildRibbonGeometry(pts, 25, 0.014, 0.078), mats.roadAccent); c.receiveShadow = true; c.name = `Road_Center_${idx}`; groups.Roads.add(c);
  });

  // 3) HUB DO TREINADOR (TFT) — Quiosque / Deck de Praia Kanto (toldo azul-e-branco estilo Folhaverde + Vara de Pescar!)
  {
    const g = new THREE.Group(); g.name = 'Props_TrainerHub_TFT';
    const cx = TFT_TRAINER_ZONE.x + TFT_TRAINER_ZONE.w * 0.5;
    const cy = TFT_TRAINER_ZONE.y + TFT_TRAINER_ZONE.h * 0.52;
    const wc = pxToWorld(cx, cy);
    const hw = (TFT_TRAINER_ZONE.w * 0.48 * WORLD_W) / CANVAS_W;
    const hd = (TFT_TRAINER_ZONE.h * 0.46 * WORLD_W) / (CANVAS_W * TILT_FACTOR);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(hw * 2.04, 0.14, hd * 2.04), mats.woodFence);
    frame.position.set(wc.x, 0.07, wc.z); frame.receiveShadow = true; frame.castShadow = true; g.add(frame);

    const planks = 12, pw = (hw * 1.92) / planks;
    for (let i = 0; i < planks; i++) {
      const pl = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.91, 0.08, hd * 1.9), i % 2 === 0 ? mats.woodDeck : mats.woodCut);
      pl.position.set(wc.x - hw * 0.96 + pw * (i + 0.5), 0.15, wc.z); pl.receiveShadow = true; g.add(pl);
    }

    const leftX = wc.x - hw * 0.98, rightX = wc.x + hw * 0.96, topZ = wc.z - hd * 0.94, botZ = wc.z + hd * 0.96;
    const addFence = (x1, z1, x2, z2) => {
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz), n = Math.max(2, Math.round(len / 2.2) + 1);
      for (let k = 0; k < n; k++) {
        const t = k / (n - 1);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 1.18, 6), mats.woodFence);
        post.position.set(x1 + dx * t, 0.66, z1 + dz * t); post.castShadow = true; g.add(post);
      }
      const ang = -Math.atan2(dz, dx);
      [0.48, 0.88].forEach((ry) => {
        const rope = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.14), mats.shellCream);
        rope.position.set((x1 + x2) * 0.5, ry, (z1 + z2) * 0.5); rope.rotation.y = ang; rope.castShadow = true; g.add(rope);
      });
    };
    addFence(leftX, topZ + 0.6, leftX, botZ - 0.6);
    addFence(leftX + 0.4, botZ, wc.x - 3.0, botZ);
    addFence(wc.x + 3.0, botZ, rightX - 0.5, botZ);

    [-2.9, 2.9].forEach((ox) => {
      const lx = wc.x + ox;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.55, 6), mats.lanternFrame);
      pole.position.set(lx, 0.84, botZ); pole.castShadow = true; g.add(pole);
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), mats.lanternGlow);
      lamp.position.set(lx, 1.72, botZ); g.add(lamp);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.34, 6), mats.lanternFrame);
      cap.position.set(lx, 2.02, botZ); cap.castShadow = true; g.add(cap);
    });

    // Toldo Listrado Azul-e-Branco (idêntico à barraquinha de Folhaverde.png!) + Vara de Pescar (Old Rod)!
    const tent = new THREE.Group(); tent.position.set(rightX - 2.3, 0.16, topZ + 1.85);
    [[-1.6, -1.0], [1.6, -1.0], [-1.6, 1.0], [1.6, 1.0]].forEach(([px, pz]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.65, 5), mats.woodFence);
      st.position.set(px, 0.82, pz); st.castShadow = true; tent.add(st);
    });
    for (let s = 0; s < 5; s++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.45), s % 2 === 0 ? mats.blueStripe : mats.whiteStripe);
      sl.position.set(-1.44 + s * 0.72, 1.72, 0); sl.rotation.x = 0.14; sl.castShadow = true; tent.add(sl);
    }
    // Baldinho de praia + Vara de pescar encostada!
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.28, 0.56, 8), mats.redAccent);
    bucket.position.set(0.45, 0.3, -0.1); bucket.castShadow = true; tent.add(bucket);
    const rod = new THREE.Group(); rod.position.set(-1.85, 0.45, -0.2); rod.rotation.z = 0.45; rod.rotation.y = 0.2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 2.6, 5), mats.woodCut);
    pole.position.y = 0.9; pole.castShadow = true; rod.add(pole);
    const bobber = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), mats.redAccent);
    bobber.position.set(0.38, 1.75, 0.15); rod.add(bobber);
    tent.add(rod);
    g.add(tent);

    // Emblema circular caminhável
    const bx = leftX + 2.35, bz = topZ + 2.2;
    const bR = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.98, 0.03, 16, 1, false, 0, Math.PI), mats.pokeballRed);
    bR.position.set(bx, 0.2, bz); bR.rotation.y = Math.PI / 2; g.add(bR);
    const bW = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.98, 0.03, 16, 1, false, Math.PI, Math.PI), mats.pokeballWhite);
    bW.position.set(bx, 0.2, bz); bW.rotation.y = Math.PI / 2; g.add(bW);
    const bB = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.036, 0.18), mats.pokeballBand);
    bB.position.set(bx, 0.205, bz); g.add(bB);
    const bC = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.044, 12), mats.pokeballWhite);
    bC.position.set(bx, 0.21, bz); g.add(bC);

    groups.Props.add(g);
  }

  const { allSlots, placedObjects, isClear } = makeClearanceChecker(hunt, sampledPaths);

  // -------------------------------------------------------------------------
  // BIBLIOTECA 3D DO BIOMA ÁGUA / PRAIA (10 OBJETOS ÚNICOS, ZERO REPETIÇÃO!)
  // -------------------------------------------------------------------------

  // 1) Coqueiro / Palmeira Tropical Estilizada
  function addPalmTree(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * Math.PI * 2; g.scale.setScalar(scale);
    // Tronco curvo em 4 segmentos
    let curX = 0, curY = 0;
    for (let s = 0; s < 4; s++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.28 - s * 0.03, 0.36 - s * 0.03, 0.88, 6), mats.palmTrunk);
      seg.position.set(curX + s * 0.14, curY + 0.42, 0);
      seg.rotation.z = -0.14 * (s + 1);
      seg.castShadow = true; g.add(seg);
      curX += 0.14; curY += 0.82;
    }
    const crownX = curX + 0.25, crownY = curY + 0.15;
    // 2 cocos redondinhos
    [[-0.22, 0.22], [0.24, -0.18]].forEach(([cx, cz]) => {
      const coc = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 5), mats.coconut);
      coc.position.set(crownX + cx, crownY - 0.18, cz); coc.castShadow = true; g.add(coc);
    });
    // 6 folhas de palmeira em leque
    for (let l = 0; l < 6; l++) {
      const ang = (l / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.35, 5), l % 2 === 0 ? mats.palmLeafA : mats.palmLeafB);
      frond.position.set(crownX + Math.cos(ang) * 1.05, crownY + 0.08, Math.sin(ang) * 1.05);
      frond.scale.set(1.0, 1.0, 0.26);
      frond.rotation.z = -Math.cos(ang) * 1.32;
      frond.rotation.x = Math.sin(ang) * 1.32;
      frond.castShadow = true; g.add(frond);
    }
    g.name = `PalmTree_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 26 * scale });
  }

  // 2) MARCO PRINCIPAL: Grande Recife de Coral & Concha-Pérola Gigante Aberta (na água rasa sudoeste!)
  function addPearlShellLandmark(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.04, w.z); g.scale.setScalar(1.22);
    // Pedra de recife submersa
    const reef = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.4, 0.45, 8), mats.rockSea);
    reef.position.y = 0.22; reef.receiveShadow = true; reef.castShadow = true; g.add(reef);
    // Concha inferior aberta + concha superior erguida
    const botShell = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 0.95, 0.34, 8), mats.shellPink);
    botShell.position.y = 0.56; botShell.castShadow = true; g.add(botShell);
    const topShell = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 0.9, 0.28, 8), mats.shellPink);
    topShell.position.set(0, 1.48, -0.78); topShell.rotation.x = 0.95; topShell.castShadow = true; g.add(topShell);
    // Grande Pérola brilhante no centro!
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), mats.pearl);
    pearl.position.set(0, 1.02, 0.05); pearl.castShadow = true; g.add(pearl);
    // Corais coloridos ao redor da base
    [[1.65, 0.55, mats.coralOrange], [-1.55, 0.65, mats.coralYellow], [1.1, -1.2, mats.coralPurple]].forEach(([ox, oz, cm]) => {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.15, 5), cm);
      c.position.set(ox, 0.68, oz); c.rotation.z = ox > 0 ? -0.25 : 0.25; c.castShadow = true; g.add(c);
    });
    g.name = 'Landmark_PearlReef';
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 46 });
  }

  // 3) Barquinho a Remo Encalhado na Areia
  function addBeachedBoat(px, py, rotY = 0.3, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.05, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.72, 1.55), mats.boatWood);
    hull.position.y = 0.36; hull.castShadow = true; hull.receiveShadow = true; g.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.08, 1.1, 4), mats.boatWood);
    bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.position.set(2.2, 0.36, 0); bow.castShadow = true; g.add(bow);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.2, 1.18), mats.boatDark);
    inner.position.y = 0.65; g.add(inner);
    [-0.7, 0.65].forEach((bx) => {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 1.32), mats.woodCut);
      seat.position.set(bx, 0.78, 0); g.add(seat);
    });
    // Remo apoiado
    const oar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.2), mats.shellCream);
    oar.position.set(0.2, 0.88, 0.35); oar.rotation.y = 0.25; g.add(oar);
    g.name = `BeachedBoat_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 30 * scale });
  }

  // 4) Castelo de Areia com Bandeirinha Vermelha!
  function addSandcastle(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.85, 1.75), mats.sandWet);
    base.position.y = 0.42; base.castShadow = true; base.receiveShadow = true; g.add(base);
    [[-0.82, -0.82], [0.82, -0.82], [-0.82, 0.82], [0.82, 0.82]].forEach(([tx, tz]) => {
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.25, 6), mats.sandBase);
      tw.position.set(tx, 0.62, tz); tw.castShadow = true; g.add(tw);
      const rf = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.45, 6), mats.sandWet);
      rf.position.set(tx, 1.44, tz); rf.castShadow = true; g.add(rf);
    });
    const keep = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.52, 1.55, 6), mats.sandBase);
    keep.position.y = 0.78; keep.castShadow = true; g.add(keep);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 4), mats.woodFence);
    pole.position.y = 1.92; g.add(pole);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.06), mats.redAccent);
    flag.position.set(0.3, 2.15, 0); g.add(flag);
    g.name = `Sandcastle_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 5) Guarda-Sol Listrado Azul-e-Branco + Toalha
  function addBeachUmbrella(px, py, rotY = 0.2, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    const towel = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.05, 1.15), mats.coralYellow);
    towel.position.set(0.75, 0.03, 0.65); towel.receiveShadow = true; g.add(towel);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.25, 6), mats.whiteStripe);
    pole.position.y = 1.12; pole.rotation.z = 0.14; pole.castShadow = true; g.add(pole);
    for (let s = 0; s < 6; s++) {
      const seg = new THREE.Mesh(
        new THREE.ConeGeometry(1.65, 0.62, 6, 1, false, (s / 6) * Math.PI * 2, Math.PI / 3),
        s % 2 === 0 ? mats.blueStripe : mats.whiteStripe
      );
      seg.position.set(-0.14, 2.15, 0); seg.rotation.z = 0.14; seg.castShadow = true; g.add(seg);
    }
    g.name = `BeachUmbrella_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // 6) Mini Píer / Postes de Ancoradouro + Boia Salva-Vidas (na água rasa!)
  function addPierAndBuoy(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.04, w.z);
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.56), i % 2 === 0 ? mats.woodDeck : mats.woodCut);
      pl.position.set(0, 0.45, -0.9 + i * 0.66); pl.castShadow = true; pl.receiveShadow = true; g.add(pl);
    }
    [[-1.15, -0.9], [1.15, -0.9], [-1.15, 1.1], [1.15, 1.1]].forEach(([ox, oz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.1, 6), mats.woodFence);
      post.position.set(ox, 0.55, oz); post.castShadow = true; g.add(post);
    });
    // Boia salva-vidas vermelha e branca flutuando ao lado!
    const buoy = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.2, 7, 12), mats.redAccent);
    buoy.rotation.x = Math.PI / 2; buoy.position.set(2.1, 0.16, 0.75); buoy.castShadow = true; g.add(buoy);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.18, 0.22), mats.whiteStripe);
    stripe.position.set(2.1, 0.22, 0.75); g.add(stripe);
    g.name = `MiniPier_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 30 });
  }

  // 7) Aglomerado de Corais Coloridos na Água Rasa
  function addCoralReef(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.05, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 0), mats.rockSea);
    rock.position.y = 0.25; rock.scale.set(1.3, 0.52, 1.15); rock.castShadow = true; g.add(rock);
    const cMats = [mats.coralPink, mats.coralOrange, mats.coralYellow, mats.coralPurple];
    [[0, 0, 1.25, 0.3, 0], [0.55, 0.3, 0.95, 0.26, 1], [-0.52, 0.25, 0.88, 0.24, 2], [0.15, -0.45, 0.8, 0.22, 3]].forEach(([ox, oz, h, r, mi]) => {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.15, r * 0.65, h, 6), cMats[mi]);
      br.position.set(ox, h * 0.5 + 0.15, oz); br.rotation.z = (rng() - 0.5) * 0.4; br.castShadow = true; g.add(br);
    });
    g.name = `CoralReef_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 8) Estrelas-do-Mar & Conchas Gigantes na Areia
  function addStarfishAndShells(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.06, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    // Estrela-do-mar 5 pontas
    const starMat = rng() > 0.5 ? mats.coralOrange : mats.coralPink;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const arm = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 4), starMat);
      arm.position.set(Math.cos(a) * 0.34, 0.08, Math.sin(a) * 0.34);
      arm.rotation.z = -Math.cos(a) * Math.PI / 2;
      arm.rotation.x = Math.sin(a) * Math.PI / 2;
      arm.scale.set(1, 1, 0.45);
      g.add(arm);
    }
    // Concha espiral ao lado
    const sh = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.85, 6), mats.shellCream);
    sh.position.set(0.95, 0.22, 0.38); sh.rotation.z = Math.PI / 2 - 0.2; sh.castShadow = true; g.add(sh);
    g.name = `StarfishShell_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 18 * scale });
  }

  // 9) Poça de Maré com Pedras Lisas
  function addTidePool(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.02, w.z); g.scale.setScalar(scale);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.06, 10), mats.waterShallow);
    pool.position.y = 0.03; g.add(pool);
    [[1.0, 0.35, 0.48], [-0.95, -0.25, 0.54], [0.2, -1.05, 0.4]].forEach(([ox, oz, r]) => {
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mats.rockLight);
      st.position.set(ox, r * 0.42, oz); st.scale.set(1.2, 0.65, 1.0); st.castShadow = true; g.add(st);
    });
    g.name = `TidePool_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 10) Mato Alto Costeiro & Plaquinha de Praia Kanto
  function addCoastalGrass(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const bladeGeo = new THREE.ConeGeometry(0.24, 1.05, 4);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const d = k < 3 ? 0.3 : 0.85;
      const bl = new THREE.Mesh(bladeGeo, k % 2 === 0 ? mats.tallGrassA : mats.tallGrassB);
      bl.position.set(Math.cos(a) * d, 0.48, Math.sin(a) * d); bl.rotation.set(0.18, -a, 0.15); bl.castShadow = true; g.add(bl);
    }
    g.name = `CoastalGrass_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  function addBeachSign(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = -0.18;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.24), mats.woodFence);
    post.position.y = 0.72; post.castShadow = true; g.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.88, 0.18), mats.whiteStripe);
    board.position.set(0, 1.42, 0.06); board.castShadow = true; g.add(board);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.98, 0.12), mats.blueStripe);
    frame.position.set(0, 1.42, 0); g.add(frame);
    g.name = `BeachSign_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 18 });
  }

  // --- COMPOSIÇÃO AUTORAL DA PRAIA DOS CORAIS (ÁGUA / PRAIA FÁCIL) ---
  // Marco Principal: Grande Recife com Concha-Pérola Gigante na água rasa sudoeste!
  addPearlShellLandmark(220, 818);

  // Mini Píer com Boia Salva-Vidas no mar ao centro-sul + Recifes de Coral variados na água rasa!
  addPierAndBuoy(785, 825);
  [[475, 815, 1.05], [1055, 835, 1.0], [1485, 825, 1.1], [68, 845, 0.92]].forEach(([x, y, s]) => {
    addCoralReef(x, y, s);
  });

  // Barquinho a Remo Encalhado na areia úmida a sudeste!
  if (isClear(1310, 745, 28, 1.1)) addBeachedBoat(1310, 745, -0.28, 1.02);

  // Castelo de Areia com Bandeirinha (na areia limpa perto da maré!) + Guarda-Sol Azul-e-Branco + Poças de Maré
  if (isClear(565, 695, 18, 1.9)) addSandcastle(565, 695, 1.12);
  if (isClear(1035, 695, 18, 1.9)) addSandcastle(1035, 695, 0.92);
  if (isClear(365, 245, 22, 2.2)) addBeachUmbrella(365, 245, -0.35, 1.0);
  if (isClear(1380, 325, 20, 2.1)) addBeachUmbrella(1380, 325, 0.3, 0.96);

  [[86, 520, 1.0], [870, 688, 1.02], [1595, 715, 0.95]].forEach(([x, y, s]) => {
    if (isClear(x, y, 20, 0.6)) addTidePool(x, y, s);
  });

  // Estrelas-do-mar e conchas espalhadas na areia (nunca repetindo!)
  [[210, 705, 1.08], [415, 698, 1.0], [685, 695, 1.02], [945, 535, 1.05], [505, 445, 1.02], [1585, 345, 0.98]].forEach(([x, y, s]) => {
    if (isClear(x, y, 14, 0.5)) addStarfishAndShells(x, y, s);
  });

  // Arbustos tropicais com flor de hibisco na transição grama-areia (norte!)
  const addHibiscusBush = (px, py, scale = 1.0) => {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0.42, 0, 1.0], [0.68, 0.32, 0.3, 0.76], [-0.6, 0.32, 0.35, 0.74]].forEach(([ox, oy, oz, s]) => {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.72, 1), mats.palmLeafA);
      b.position.set(ox, oy, oz); b.scale.set(s, s * 0.82, s); b.castShadow = true; g.add(b);
    });
    const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), rng() > 0.5 ? mats.coralPink : mats.coralYellow);
    fl.position.set(0.15, 0.95, 0.15); g.add(fl);
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 18 * scale });
  };
  [[145, 128, 0.95], [325, 132, 0.92], [585, 132, 0.96], [715, 122, 0.9], [1165, 122, 0.94]].forEach(([x, y, s]) => {
    if (isClear(x, y, 16, 1.1)) addHibiscusBush(x, y, s);
  });

  // Coqueiros / Palmeiras Tropicais nas bordas norte e cantos (fora da Zona TFT!)
  [[95, 72, 1.05], [275, 65, 0.96], [445, 68, 1.02], [625, 62, 1.06],
   [1195, 62, 1.02], [1255, 88, 0.88], [68, 435, 0.95], [78, 705, 0.96]].forEach(([x, y, s]) => {
    if (isClear(x, y, 24 * s, 3.8 * s)) addPalmTree(x, y, s);
  });

  // Mato Alto Costeiro + Plaquinha de Praia Kanto na borda norte
  [[185, 72, 0.98], [360, 72, 0.94], [540, 72, 0.96], [715, 62, 0.94], [890, 48, 0.9], [1020, 48, 0.9]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.1)) addCoastalGrass(x, y, s);
  });
  if (isClear(1262, 175, 16, 1.5)) addBeachSign(1262, 175);
  if (isClear(68, 220, 16, 1.5)) addBeachSign(68, 220);

  return {
    root, groups, camera, theme, sampledPaths,
    updateWind: () => {},
    metrics: finalizeSceneMetrics(root, allSlots, camera, customSeed ?? theme.seed),
  };
}
