// PTD Maps — Gerador 3D Three.js r170 para Biomas NORMAL/FADA (Prado da Lua & Fadas) e FOGO (Caverna das Brasas & Lava)
// Nível Fácil (Tier 1) — Espírito Pokémon + Paleta limpa inspirada em Folhaverde.png + Área Livre do Treinador (TFT)

import * as THREE from './vendor/three.module.min.js';
import {
  CANVAS_W, CANVAS_H, WORLD_W, TILT_FACTOR,
  TFT_TRAINER_ZONE,
  pxToWorld, worldToPxExact, createOfficialCamera, createRng,
  sampleSvgPathPx, resamplePolyline,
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
    const prev = ext[Math.max(0, i - 1)], next = ext[Math.min(ext.length - 1, i + 1)];
    let tx = next.x - prev.x, ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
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

export const FADA_FOGO_THEMES = {
  'fada-facil': {
    name: 'Prado da Lua & Fadas (NORMAL / FADA Fácil)',
    seed: 202691,
    skyBg: 0x93db65,
    sunColor: 0xfff5e8,
    sunIntensity: 1.42,
    hemiSky: 0xfff0fb,
    hemiGround: 0x5c9e47,
    hemiIntensity: 1.02,
  },
  'fogo-facil': {
    name: 'Caverna das Brasas & Lava (FOGO Fácil)',
    seed: 202701,
    skyBg: 0x5c4646,
    sunColor: 0xffe4c4,
    sunIntensity: 1.38,
    hemiSky: 0xffd7b8,
    hemiGround: 0x633c33,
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

function finalizeMetrics(root, allSlots, camera, seed) {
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
// 1) NORMAL & FADA FÁCIL — PRADO DA LUA & FADAS (prado-das-fadas)
// Prado encantado pastel com Cerejeiras Sakura, Fonte das Fadas c/ Estrela Dourada,
// Anel de Cogumelos Fada, Piquenique Normal-type, Quartzo Rosa e Pavilhão TFT!
// ===========================================================================
export function buildFadaNormalScene(hunt, customSeed = null) {
  const theme = FADA_FOGO_THEMES['fada-facil'];
  const rng = createRng(customSeed ?? theme.seed);
  const camera = createOfficialCamera();

  const root = new THREE.Group(); root.name = `Hunt_${hunt.id}`;
  const groups = { Ground: new THREE.Group(), Roads: new THREE.Group(), Vegetation: new THREE.Group(), Props: new THREE.Group(), Animated: new THREE.Group() };
  Object.entries(groups).forEach(([k, g]) => { g.name = k; root.add(g); });

  const mats = {
    // Prado verde-primavera luminoso + clareiras pastel
    grassBase: mat(0x95de68, { roughness: 0.9, flat: false }),
    grassLight: mat(0xb2eb82, { roughness: 0.9, flat: false }),
    grassSoft: mat(0x7ac752, { roughness: 0.9, flat: false }),
    // Trilha perolada creme-rosada suave (assinatura FADA!)
    roadFill: mat(0xf7ece4, { roughness: 0.88, flat: false }),
    roadBorder: mat(0xd1aebd, { roughness: 0.9, flat: true }),
    roadAccent: mat(0xfff7f2, { roughness: 0.88, flat: false }),
    // Cerejeiras Sakura & Flores Pastel
    sakuraPink: mat(0xffa6c9, { roughness: 0.78 }),
    sakuraLight: mat(0xffcce0, { roughness: 0.78 }),
    sakuraDeep: mat(0xf279ac, { roughness: 0.76 }),
    lavender: mat(0xc69cf5, { roughness: 0.72 }),
    peachCream: mat(0xffd7a8, { roughness: 0.75 }),
    starGold: mat(0xffd94a, { roughness: 0.3, emissive: 0xf5b300, emissiveIntensity: 0.45 }),
    quartzPink: mat(0xff85c0, { roughness: 0.25, emissive: 0xe64d98, emissiveIntensity: 0.38 }),
    fountainWater: mat(0x74e3f2, { roughness: 0.2, emissive: 0x3ec5db, emissiveIntensity: 0.32, flat: false }),
    marbleWhite: mat(0xf5f0f2, { roughness: 0.75 }),
    marbleTrim: mat(0xd9ced6, { roughness: 0.82 }),
    woodSoft: mat(0xa67453, { roughness: 0.85 }),
    fenceWhite: mat(0xfaf7f5, { roughness: 0.78 }),
    picnicRed: mat(0xf06584, { roughness: 0.76 }),
    picnicBasket: mat(0xd9a05b, { roughness: 0.86 }),
    shroomPink: mat(0xff7cb0, { roughness: 0.66 }),
    shroomCream: mat(0xfff5e8, { roughness: 0.8 }),
    bushGreen: mat(0x63bd4b, { roughness: 0.84 }),
    tallGrass: mat(0x5bb346, { roughness: 0.84 }),
    lanternGlow: mat(0xffe88c, { roughness: 0.28, emissive: 0xffc83b, emissiveIntensity: 0.7, flat: false }),
    lanternFrame: mat(0x826575, { roughness: 0.78 }),
    pokeballRed: mat(0xe64848, { roughness: 0.65 }),
    pokeballWhite: mat(0xf7f7f2, { roughness: 0.68 }),
    pokeballBand: mat(0x2d3238, { roughness: 0.75 }),
  };

  // 1) GROUND
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), mats.grassBase);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.name = 'Ground_FairyMeadow';
  groups.Ground.add(ground);

  const diskGeo = new THREE.CylinderGeometry(1.8, 2.0, 0.04, 14);
  const addPatch = (px, py, rx, rz, rot, m, yOff = 0.012) => {
    const w = pxToWorld(px, py);
    const mesh = new THREE.Mesh(diskGeo, m);
    mesh.position.set(w.x, yOff, w.z); mesh.scale.set(rx, 1, rz); mesh.rotation.y = rot; mesh.receiveShadow = true;
    groups.Ground.add(mesh);
  };
  addPatch(460, 445, 4.6, 5.2, 0.08, mats.grassLight, 0.012);
  addPatch(830, 455, 4.4, 5.0, -0.06, mats.grassLight, 0.012);
  addPatch(145, 105, 5.5, 3.5, 0.15, mats.grassSoft, 0.011);
  addPatch(1520, 815, 6.5, 4.2, -0.1, mats.grassSoft, 0.011);
  addPatch(125, 815, 5.6, 3.6, 0.12, mats.grassSoft, 0.011);

  // 2) ROADS
  const sampledPaths = hunt.paths.map((d) => resamplePolyline(sampleSvgPathPx(d, 28, 10), 9));
  sampledPaths.forEach((pts, idx) => {
    const b = new THREE.Mesh(buildRibbonGeometry(pts, 50, 0.045, 0.015), mats.roadBorder); b.receiveShadow = true; b.name = `Road_Border_${idx}`; groups.Roads.add(b);
    const r = new THREE.Mesh(buildRibbonGeometry(pts, 44.5, 0.032, 0.05), mats.roadFill); r.receiveShadow = true; r.name = `Road_Surface_${idx}`; groups.Roads.add(r);
    const c = new THREE.Mesh(buildRibbonGeometry(pts, 25, 0.014, 0.075), mats.roadAccent); c.receiveShadow = true; c.name = `Road_Center_${idx}`; groups.Roads.add(c);
  });

  // 3) HUB DO TREINADOR (TFT) — Pavilhão das Fadas (cerca branca + toldo rosa-pastel + Cesta de Piquenique!)
  {
    const g = new THREE.Group(); g.name = 'Props_TrainerHub_TFT';
    const cx = TFT_TRAINER_ZONE.x + TFT_TRAINER_ZONE.w * 0.5;
    const cy = TFT_TRAINER_ZONE.y + TFT_TRAINER_ZONE.h * 0.52;
    const wc = pxToWorld(cx, cy);
    const hw = (TFT_TRAINER_ZONE.w * 0.48 * WORLD_W) / CANVAS_W;
    const hd = (TFT_TRAINER_ZONE.h * 0.46 * WORLD_W) / (CANVAS_W * TILT_FACTOR);

    const rim = new THREE.Mesh(new THREE.BoxGeometry(hw * 2.02, 0.1, hd * 2.02), mats.roadBorder);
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
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.12, 0.32), mats.fenceWhite);
        post.position.set(x1 + dx * t, 0.62, z1 + dz * t); post.castShadow = true; g.add(post);
      }
      const ang = -Math.atan2(dz, dx);
      [0.44, 0.84].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.12), mats.fenceWhite);
        rail.position.set((x1 + x2) * 0.5, ry, (z1 + z2) * 0.5); rail.rotation.y = ang; rail.castShadow = true; g.add(rail);
      });
    };
    addFence(leftX, topZ + 0.6, leftX, botZ - 0.6);
    addFence(leftX + 0.4, botZ, wc.x - 3.0, botZ);
    addFence(wc.x + 3.0, botZ, rightX - 0.5, botZ);

    [-2.9, 2.9].forEach((ox) => {
      const lx = wc.x + ox;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.55, 6), mats.lanternFrame);
      pole.position.set(lx, 0.84, botZ); pole.castShadow = true; g.add(pole);
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), mats.lanternGlow);
      lamp.position.set(lx, 1.72, botZ); g.add(lamp);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.32, 6), mats.sakuraDeep);
      cap.position.set(lx, 2.02, botZ); cap.castShadow = true; g.add(cap);
    });

    const tent = new THREE.Group(); tent.position.set(rightX - 2.3, 0.14, topZ + 1.85);
    [[-1.6, -1.0], [1.6, -1.0], [-1.6, 1.0], [1.6, 1.0]].forEach(([px, pz]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.65, 5), mats.fenceWhite);
      st.position.set(px, 0.82, pz); st.castShadow = true; tent.add(st);
    });
    for (let s = 0; s < 5; s++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.45), s % 2 === 0 ? mats.sakuraDeep : mats.fenceWhite);
      sl.position.set(-1.44 + s * 0.72, 1.72, 0); sl.rotation.x = 0.14; sl.castShadow = true; tent.add(sl);
    }
    // Cesta de piquenique + Estrela Dourada ao lado do toldo!
    const bsk = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.52, 0.68), mats.picnicBasket);
    bsk.position.set(-2.05, 0.28, 0.08); bsk.castShadow = true; tent.add(bsk);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), mats.starGold);
    star.position.set(-2.05, 0.78, 0.08); tent.add(star);
    g.add(tent);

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
  // BIBLIOTECA 3D NORMAL & FADA (12 OBJETOS ÚNICOS, ZERO REPETIÇÃO!)
  // -------------------------------------------------------------------------

  // 1) MARCO PRINCIPAL: Fonte da Lua & Fadas com Estrela Dourada (Clefairy / Star Piece!)
  function addFairyMoonFountain(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(1.18);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.75, 0.45, 14), mats.marbleWhite);
    rim.position.y = 0.22; rim.castShadow = true; rim.receiveShadow = true; g.add(rim);
    const wat = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.42, 14), mats.fountainWater);
    wat.position.y = 0.25; g.add(wat);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.88, 1.35, 8), mats.marbleTrim);
    ped.position.y = 0.9; ped.castShadow = true; g.add(ped);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.65, 0.3, 10), mats.marbleWhite);
    basin.position.y = 1.62; basin.castShadow = true; g.add(basin);
    // Estrela Mágica Dourada (Star Piece) no topo da fonte!
    const starA = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), mats.starGold);
    starA.position.y = 2.42; starA.scale.set(1.15, 1.15, 0.48); starA.castShadow = true; g.add(starA);
    const starB = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), mats.starGold);
    starB.position.y = 2.42; starB.rotation.z = Math.PI / 4; starB.scale.set(1.15, 1.15, 0.48); g.add(starB);
    // 4 Flores rosa nas bordas da fonte
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mats.sakuraDeep);
      fl.position.set(Math.cos(a) * 2.35, 0.56, Math.sin(a) * 2.35); g.add(fl);
    }
    g.name = 'Landmark_FairyFountain';
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 48 });
  }

  // 2) Cerejeira Sakura Encantada (Copa Rosa Pastel com Flores no Topo!)
  function addSakuraTree(px, py, variant = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.48, 1.95, 6), mats.woodSoft);
    tr.position.y = 0.96; tr.castShadow = true; g.add(tr);
    const mMain = variant % 2 === 0 ? mats.sakuraPink : mats.sakuraLight;
    const mAcc  = variant % 2 === 0 ? mats.sakuraLight : mats.sakuraDeep;
    const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 1), mMain);
    c1.position.y = 2.7; c1.scale.set(1.22, 0.9, 1.18); c1.castShadow = true; g.add(c1);
    const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.12, 1), mAcc);
    c2.position.set(0.88, 2.42, 0.45); c2.castShadow = true; g.add(c2);
    // Pétalas/flores luminosas no topo da copa
    [[0.75, 3.65, 0.85], [-0.85, 3.55, 0.65], [0.1, 4.02, 0.2], [-0.4, 3.65, -0.78]].forEach(([bx, by, bz]) => {
      const bl = new THREE.Mesh(new THREE.SphereGeometry(0.26, 7, 5), mats.fenceWhite);
      bl.position.set(bx, by, bz); g.add(bl);
    });
    g.name = `SakuraTree_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 27 * scale });
  }

  // 3) Anel de Cogumelos Fada (Fairy Ring — clássico de FADA!)
  function addFairyMushroomRing(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const r = 1.25;
      const ox = Math.cos(a) * r, oz = Math.sin(a) * r;
      const s = 0.55 + (k % 2) * 0.16;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * s, 0.2 * s, 0.72 * s, 6), mats.shroomCream);
      st.position.set(ox, 0.36 * s, oz); st.castShadow = true; g.add(st);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.56 * s, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), k % 2 === 0 ? mats.shroomPink : mats.lavender);
      cap.position.set(ox, 0.7 * s, oz); cap.castShadow = true; g.add(cap);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.13 * s, 5, 4), mats.starGold);
      dot.position.set(ox, 0.7 * s + 0.5 * s, oz); g.add(dot);
    }
    g.name = `FairyRing_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 25 * scale });
  }

  // 4) Toalha & Cesta de Piquenique Pokémon (assinatura aconchegante NORMAL!)
  function addPicnicBlanket(px, py, rotY = 0.15, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.03, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.06, 2.05), mats.fenceWhite);
    cloth.receiveShadow = true; g.add(cloth);
    for (let i = -1; i <= 1; i++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.075, 0.34), mats.picnicRed);
      stripe.position.z = i * 0.68; g.add(stripe);
    }
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.58, 0.65), mats.picnicBasket);
    basket.position.set(-0.55, 0.32, -0.35); basket.castShadow = true; g.add(basket);
    const berry1 = new THREE.Mesh(new THREE.SphereGeometry(0.22, 7, 5), mats.sakuraDeep);
    berry1.position.set(0.55, 0.24, 0.22); g.add(berry1);
    const berry2 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 5), mats.peachCream);
    berry2.position.set(0.82, 0.22, -0.1); g.add(berry2);
    g.name = `PicnicBlanket_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 25 * scale });
  }

  // 5) Banco Branco de Parque + Cerca Branca de Jardim (NORMAL!)
  function addParkBench(px, py, rotY = 0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.18, 0.78), mats.fenceWhite);
    seat.position.y = 0.58; seat.castShadow = true; g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.65, 0.16), mats.fenceWhite);
    back.position.set(0, 1.0, -0.34); back.rotation.x = -0.15; back.castShadow = true; g.add(back);
    [-0.85, 0.85].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.68), mats.lanternFrame);
      leg.position.set(lx, 0.29, 0); leg.castShadow = true; g.add(leg);
    });
    g.name = `ParkBench_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 });
  }

  function addWhiteGardenFence(px, py, posts = 3, rotY = 0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY;
    const span = (posts - 1) * 1.85;
    for (let k = 0; k < posts; k++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, 0.28), mats.fenceWhite);
      post.position.set(-span * 0.5 + k * 1.85, 0.52, 0); post.castShadow = true; g.add(post);
    }
    [0.36, 0.74].forEach((ry) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span + 0.25, 0.15, 0.12), mats.fenceWhite);
      rail.position.y = ry; rail.castShadow = true; g.add(rail);
    });
    g.name = `WhiteFence_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 21 });
  }

  // 6) Cristais de Quartzo Rosa Encantados (FADA!)
  function addRoseQuartzCluster(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 0), mats.marbleTrim);
    base.position.y = 0.32; base.scale.set(1.2, 0.52, 1.1); base.castShadow = true; g.add(base);
    [[0, 1.35, 0, 0.4, 2.05, 0.08, -0.05, mats.quartzPink],
     [0.54, 0.98, 0.28, 0.3, 1.45, 0.32, 0.25, mats.lavender],
     [-0.48, 0.88, 0.22, 0.26, 1.28, -0.28, 0.22, mats.sakuraLight]].forEach(([x, y, z, r, h, rx, rz, m]) => {
      const cr = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), m);
      cr.position.set(x, y, z); cr.rotation.set(rx, 0, rz); cr.castShadow = true; g.add(cr);
    });
    g.name = `RoseQuartz_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 21 * scale });
  }

  // 7) Arco Florido Rosa & Dourado (Pergolado Fada!)
  function addFairyFlowerArch(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    [-1.15, 1.15].forEach((sx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.2, 0.26), mats.fenceWhite);
      post.position.set(sx, 1.1, 0); post.castShadow = true; g.add(post);
    });
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.26, 0.62), mats.fenceWhite);
    top.position.y = 2.22; top.castShadow = true; g.add(top);
    [[-0.85, mats.sakuraDeep], [0, mats.starGold], [0.85, mats.lavender]].forEach(([ox, fm]) => {
      const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), fm);
      fl.position.set(ox, 2.52, 0); fl.castShadow = true; g.add(fl);
    });
    g.name = `FairyArch_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // 8) Lanterna Mágica de Jardim + Arbusto Florido + Flores-Estrela + Lajotas Estreladas (zero oclusão!)
  function addFairyLanternPost(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.25, 6), mats.fenceWhite);
    pole.position.y = 1.12; pole.castShadow = true; g.add(pole);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), mats.lanternGlow);
    orb.position.y = 2.38; g.add(orb);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.34, 6), mats.sakuraDeep);
    hat.position.y = 2.7; hat.castShadow = true; g.add(hat);
    g.name = `FairyLantern_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 16 });
  }

  function addPastelFlowerBush(px, py, colorIdx = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0.52, 0, 1.05], [0.76, 0.38, 0.34, 0.8], [-0.68, 0.36, 0.36, 0.78]].forEach(([ox, oy, oz, s]) => {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.78, 1), mats.bushGreen);
      b.position.set(ox, oy, oz); b.scale.set(s, s * 0.82, s); b.castShadow = true; g.add(b);
    });
    const flMats = [mats.sakuraDeep, mats.lavender, mats.starGold, mats.peachCream];
    const fm = flMats[colorIdx % 4];
    [[0.22, 1.14, 0.28], [-0.38, 0.98, 0.38], [0.72, 0.84, 0.44], [-0.1, 1.18, -0.26]].forEach(([bx, by, bz]) => {
      const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), fm);
      fl.position.set(bx, by, bz); g.add(fl);
    });
    g.name = `PastelBush_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  function addStarFlowersFlat(px, py, colorIdx = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.04, w.z); g.scale.setScalar(scale);
    const flMats = [mats.sakuraPink, mats.lavender, mats.peachCream, mats.fenceWhite];
    const fm = flMats[colorIdx % 4];
    [[0, 0], [0.68, 0.28], [-0.56, 0.36], [0.24, -0.46], [-0.34, -0.34]].forEach(([ox, oz]) => {
      const pet = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 5), fm);
      pet.position.set(ox, 0.05, oz); g.add(pet);
      const cen = new THREE.Mesh(new THREE.SphereGeometry(0.11, 5, 4), mats.starGold);
      cen.position.set(ox, 0.1, oz); g.add(cen);
    });
    groups.Vegetation.add(g);
  }

  function addFairySign(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = -0.18;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.45, 0.22), mats.fenceWhite); p.position.y = 0.72; p.castShadow = true; g.add(p);
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.88, 0.18), mats.sakuraLight); b.position.set(0, 1.42, 0.06); b.castShadow = true; g.add(b);
    const f = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.98, 0.12), mats.sakuraDeep); f.position.set(0, 1.42, 0); g.add(f);
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 18 });
  }

  // --- COMPOSIÇÃO AUTORAL DO PRADO DA LUA & FADAS (NORMAL / FADA FÁCIL) ---
  addFairyMoonFountain(1525, 825);

  // Anéis de Cogumelos Fada em bolsões encantados!
  [[460, 565, 0.96], [830, 385, 0.98], [135, 105, 0.96], [1160, 825, 0.96]].forEach(([x, y, s]) => {
    if (isClear(x, y, 22, 0.9)) addFairyMushroomRing(x, y, s);
  });

  // Toalhas de Piquenique + Bancos de Parque + Cercas Brancas (sabor NORMAL!)
  [[315, 118, 0.12, 1.0], [1005, 845, -0.15, 1.0]].forEach(([x, y, r, s]) => {
    if (isClear(x, y, 22, 0.7)) addPicnicBlanket(x, y, r, s);
  });
  [[1385, 835, 0.25], [565, 115, -0.1], [235, 855, 0.15]].forEach(([x, y, r]) => {
    if (isClear(x, y, 20, 1.2)) addParkBench(x, y, r);
  });
  [[460, 55, 3, 0.0], [1115, 95, 3, -0.15], [705, 875, 3, 0.05]].forEach(([x, y, p, r]) => {
    if (isClear(x, y, 20, 1.1)) addWhiteGardenFence(x, y, p, r);
  });

  // Pergolados Floridos + Cristais de Quartzo Rosa + Lanternas Mágicas!
  if (isClear(1365, 795, 22, 2.5)) addFairyFlowerArch(1365, 795, 0.22, 1.02);
  if (isClear(575, 62, 22, 2.5)) addFairyFlowerArch(575, 62, 0, 1.0);

  [[72, 625, 1.04], [460, 325, 0.95], [830, 555, 0.98], [1165, 355, 0.96], [1615, 655, 1.0], [225, 845, 0.98]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 2.1)) addRoseQuartzCluster(x, y, s);
  });

  [[460, 265], [830, 290], [1255, 285], [1415, 265], [1565, 265], [85, 455]].forEach(([x, y]) => {
    if (isClear(x, y, 14, 2.5)) addFairyLanternPost(x, y);
  });

  // Cerejeiras Sakura Encantadas emoldurando todo o prado!
  [[58, 68, 0, 1.06], [235, 65, 1, 1.0], [635, 58, 0, 1.04], [1055, 65, 1, 1.04], [1215, 72, 0, 1.0],
   [58, 525, 1, 0.98], [195, 875, 0, 1.02], [475, 882, 1, 1.02], [875, 882, 0, 1.02], [1295, 875, 1, 1.0], [1625, 725, 0, 0.98]].forEach(([x, y, v, s]) => {
    if (isClear(x, y, 24 * s, 3.6 * s)) addSakuraTree(x, y, v, s);
  });

  // Arbustos Floridos Pastel + Flores-Estrela rasas + Placa Fada!
  [[375, 58, 0, 0.98], [835, 52, 1, 0.96], [1135, 148, 2, 0.95], [58, 695, 3, 0.98],
   [355, 875, 1, 0.98], [605, 875, 2, 0.98], [1105, 875, 0, 0.98], [1615, 275, 3, 0.92]].forEach(([x, y, ci, s]) => {
    if (isClear(x, y, 18, 1.2)) addPastelFlowerBush(x, y, ci, s);
  });
  [[460, 390, 0, 1.0], [460, 505, 1, 1.0], [830, 465, 2, 1.0], [1345, 265, 0, 0.95],
   [1495, 265, 1, 0.95], [72, 365, 2, 0.95], [1445, 625, 3, 0.95], [755, 815, 0, 0.95]].forEach(([x, y, ci, s]) => {
    if (isClear(x, y, 10, 0.25, { allowOverlap: true })) addStarFlowersFlat(x, y, ci, s);
  });
  if (isClear(1265, 155, 16, 1.5)) addFairySign(1265, 155);

  return {
    root, groups, camera, theme, sampledPaths,
    updateWind: () => {},
    metrics: finalizeMetrics(root, allSlots, camera, customSeed ?? theme.seed),
  };
}

// ===========================================================================
// 2) FOGO FÁCIL — CAVERNA DAS BRASAS & LAVA (caverna-de-fogo)
// Gruta Vulcânica legível (Mt. Ember / Cinnabar): Rio de Lava Central com Ponte
// Basáltica + 2 Ilhotas Rochosas de Retaguarda + Altar da Pedra do Fogo + Gêiseres!
// ===========================================================================
export function buildCavernaFogoScene(hunt, customSeed = null) {
  const theme = FADA_FOGO_THEMES['fogo-facil'];
  const rng = createRng(customSeed ?? theme.seed);
  const camera = createOfficialCamera();

  const root = new THREE.Group(); root.name = `Hunt_${hunt.id}`;
  const groups = { Ground: new THREE.Group(), Roads: new THREE.Group(), Vegetation: new THREE.Group(), Props: new THREE.Group(), Animated: new THREE.Group() };
  Object.entries(groups).forEach(([k, g]) => { g.name = k; root.add(g); });

  const mats = {
    // Basalto vulcânico marrom-avermelhado legível (não preto, contraste ótimo!)
    floorBase: mat(0x735b59, { roughness: 0.92, flat: false }),
    floorWarm: mat(0x876a65, { roughness: 0.9, flat: false }),
    floorDeep: mat(0x5c4747, { roughness: 0.94, flat: false }),
    basaltDark: mat(0x4a393c, { roughness: 0.92 }),
    basaltMid: mat(0x634d50, { roughness: 0.88 }),
    obsidian: mat(0x362b33, { roughness: 0.55, metalness: 0.2 }),
    // Lava Incandescente Laranja-Dourada!
    lavaRim: mat(0x3d2a2a, { roughness: 0.92, flat: false }),
    lavaOuter: mat(0xe84817, { roughness: 0.3, emissive: 0xc93008, emissiveIntensity: 0.55, flat: false }),
    lavaMid: mat(0xff8c1a, { roughness: 0.25, emissive: 0xe86b00, emissiveIntensity: 0.62, flat: false }),
    lavaCore: mat(0xffd24c, { roughness: 0.2, emissive: 0xffa800, emissiveIntensity: 0.68, flat: false }),
    // Trilha de pedra vulcânica clara creme-areia (10/10 legibilidade!)
    roadFill: mat(0xedd9bd, { roughness: 0.9, flat: false }),
    roadBorder: mat(0x9e715b, { roughness: 0.92, flat: true }),
    roadAccent: mat(0xf7ead6, { roughness: 0.88, flat: false }),
    bridgeStone: mat(0x9c8882, { roughness: 0.86 }),
    bridgeTrim: mat(0x5e4a49, { roughness: 0.9 }),
    // Cristais de Fogo, Pedra do Fogo & Acampamento Termorresistente
    fireRuby: mat(0xff3b3b, { roughness: 0.26, emissive: 0xd91c1c, emissiveIntensity: 0.52 }),
    fireAmber: mat(0xff9f1c, { roughness: 0.28, emissive: 0xd97200, emissiveIntensity: 0.48 }),
    fireStone: mat(0xff6b2b, { roughness: 0.2, emissive: 0xff4d00, emissiveIntensity: 0.65 }),
    rawstLeaf: mat(0x4b9e59, { roughness: 0.84 }),
    rawstBerry: mat(0x52d6f5, { roughness: 0.45, flat: false }),
    waterBlue: mat(0x3fa7e8, { roughness: 0.35 }),
    woodBeam: mat(0x7a4d32, { roughness: 0.86 }),
    campRed: mat(0xe34b3b, { roughness: 0.76 }),
    campWhite: mat(0xfaf4eb, { roughness: 0.8 }),
    warnYellow: mat(0xffcf3d, { roughness: 0.68 }),
    lanternGlow: mat(0xffe17d, { roughness: 0.28, emissive: 0xffb703, emissiveIntensity: 0.72, flat: false }),
    lanternFrame: mat(0x3b2c2a, { roughness: 0.85 }),
    pokeballRed: mat(0xe64848, { roughness: 0.65 }),
    pokeballWhite: mat(0xf7f7f2, { roughness: 0.68 }),
    pokeballBand: mat(0x2d3238, { roughness: 0.75 }),
  };

  // 1) GROUND: Basalto vulcânico + Rio de Lava Central + Lagos de Lava Laterais + Paredões Vulcânicos!
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), mats.floorBase);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.name = 'Ground_VolcanoCavern';
  groups.Ground.add(ground);

  const diskGeo = new THREE.CylinderGeometry(1.8, 2.0, 0.04, 14);
  const addPatch = (px, py, rx, rz, rot, m, yOff = 0.012) => {
    const w = pxToWorld(px, py);
    const mesh = new THREE.Mesh(diskGeo, m);
    mesh.position.set(w.x, yOff, w.z); mesh.scale.set(rx, 1, rz); mesh.rotation.y = rot; mesh.receiveShadow = true;
    groups.Ground.add(mesh);
  };
  addPatch(440, 445, 4.4, 5.2, 0.08, mats.floorWarm, 0.012);
  addPatch(1380, 740, 6.2, 4.0, -0.1, mats.floorDeep, 0.011);
  addPatch(95, 115, 5.0, 3.4, 0.12, mats.floorDeep, 0.011);

  // Função para rios e lagos de LAVA INCANDESCENTE (y=0.042, bordas limpas fora da tela!)
  function addLavaShape(ptsPx, yBase = 0.042, name = 'Lava') {
    const cx = ptsPx.reduce((a, p) => a + p[0], 0) / ptsPx.length;
    const cy = ptsPx.reduce((a, p) => a + p[1], 0) / ptsPx.length;
    const buildLayer = (insetPx, yOff, material) => {
      const shape = new THREE.Shape();
      ptsPx.forEach(([x, y], idx) => {
        const offScreen = x < 0 || x > CANVAS_W || y < 0 || y > CANVAS_H;
        let sx = x, sy = y;
        if (!offScreen && insetPx !== 0) {
          const dx = cx - x, dy = cy - y;
          const len = Math.hypot(dx, dy) || 1;
          sx = x + (dx / len) * insetPx;
          sy = y + (dy / len) * insetPx;
        }
        const w = pxToWorld(sx, sy);
        if (idx === 0) shape.moveTo(w.x, -w.z);
        else shape.lineTo(w.x, -w.z);
      });
      shape.closePath();
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
      mesh.rotation.x = -Math.PI / 2; mesh.position.y = yBase + yOff; mesh.receiveShadow = true;
      return mesh;
    };
    const g = new THREE.Group(); g.name = name;
    g.add(buildLayer(-13, 0.0, mats.lavaRim));
    g.add(buildLayer(0, 0.005, mats.lavaOuter));
    g.add(buildLayer(24, 0.01, mats.lavaMid));
    g.add(buildLayer(44, 0.014, mats.lavaCore));
    groups.Ground.add(g);
  }

  // A) RIO DE LAVA CENTRAL (desce do topo norte x≈760..895, envolve as 2 ilhotas R6 e R1, passa SOB a Ponte Basáltica em y=670 e deságua ao sul!)
  addLavaShape([
    [742, -90], [912, -90], [908, 125], [918, 285], [904, 485], [898, 680],
    [915, 815], [928, 1060], [728, 1060], [742, 815], [755, 680], [748, 485], [738, 285], [746, 125],
  ], 0.042, 'LavaRiver_Central');

  // B) LAGO DE LAVA NOROESTE (canto superior esquerdo!)
  addLavaShape([
    [-120, -90], [210, -90], [195, 42], [158, 98], [95, 134], [25, 140], [-120, 125],
  ], 0.042, 'LavaLake_NW');

  // C) LAGO DE LAVA SUDESTE (canto inferior direito!)
  addLavaShape([
    [1465, 865], [1495, 795], [1555, 745], [1625, 728], [1790, 730], [1790, 1060], [1445, 1060],
  ], 0.042, 'LavaLake_SE');

  // D) ILHOTAS DE BASALTO PLANAS SOBRE O RIO DE LAVA PARA AS VAGAS REAR R1 (825, 485) e R6 (825, 220)!
  // Assim o jogador posiciona Pokémon de Retaguarda sobre plataformas vulcânicas cercadas de lava!
  const addLavaRockIsland = (px, py, radiusPx, name) => {
    const w = pxToWorld(px, py);
    const rW = (radiusPx * WORLD_W) / CANVAS_W;
    const g = new THREE.Group(); g.position.set(w.x, 0.06, w.z); g.name = name;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(rW * 1.12, rW * 1.24, 0.14, 10), mats.basaltDark);
    rim.position.y = 0.07; rim.receiveShadow = true; rim.castShadow = true; g.add(rim);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(rW * 0.96, rW * 1.02, 0.16, 10), mats.floorWarm);
    top.position.y = 0.09; top.receiveShadow = true; g.add(top);
    groups.Ground.add(g);
  };
  addLavaRockIsland(825, 485, 58, 'VolcanicIsland_R1');
  addLavaRockIsland(825, 220, 56, 'VolcanicIsland_R6');

  // Paredão Vulcânico Contínuo na borda norte e quinas inferiores!
  const addVolcanoWall = (px, py, sx, sy, sz, rotY = 0, withEmber = false) => {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY;
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), mats.basaltDark);
    body.position.y = sy * 0.45; body.scale.set(sx, sy, sz); body.castShadow = true; body.receiveShadow = true; g.add(body);
    const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(1.08, 0), mats.basaltMid);
    cap.position.set(0.2, sy * 0.88, -0.12); cap.scale.set(sx * 0.76, sy * 0.45, sz * 0.76); cap.castShadow = true; g.add(cap);
    if (withEmber) {
      const cr = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.32, 5), mats.fireAmber);
      cr.position.set(0.3, sy * 1.12, 0.35); cr.rotation.set(0.22, 0, -0.18); cr.castShadow = true; g.add(cr);
    }
    groups.Ground.add(g);
  };
  [[285, 16, 3.1, 1.45, 1.8, 0.15, true], [395, 14, 3.3, 1.48, 1.8, -0.12, false],
   [505, 15, 3.2, 1.42, 1.75, 0.14, false], [615, 16, 3.2, 1.5, 1.85, -0.15, true],
   [995, 16, 3.2, 1.48, 1.85, 0.12, true], [1105, 15, 3.3, 1.45, 1.8, -0.1, false],
   [1210, 20, 2.9, 1.4, 1.75, 0.18, false],
   [28, 912, 3.2, 1.45, 1.9, 0.22, true], [515, 918, 3.1, 1.38, 1.8, -0.14, false]].forEach((a) => addVolcanoWall(...a));

  // 2) ROADS + PONTE BASÁLTICA SOBRE O RIO DE LAVA CENTRAL!
  const sampledPaths = hunt.paths.map((d) => resamplePolyline(sampleSvgPathPx(d, 28, 10), 9));
  sampledPaths.forEach((pts, idx) => {
    const b = new THREE.Mesh(buildRibbonGeometry(pts, 50, 0.045, 0.056), mats.roadBorder); b.receiveShadow = true; b.name = `Road_Border_${idx}`; groups.Roads.add(b);
    const r = new THREE.Mesh(buildRibbonGeometry(pts, 44.5, 0.032, 0.08), mats.roadFill); r.receiveShadow = true; r.name = `Road_Surface_${idx}`; groups.Roads.add(r);
    const c = new THREE.Mesh(buildRibbonGeometry(pts, 25, 0.014, 0.102), mats.roadAccent); c.receiveShadow = true; c.name = `Road_Center_${idx}`; groups.Roads.add(c);
  });

  // Ponte de Pedra Basáltica com Braseiros sobre o Rio de Lava (x=728..922, y=670)!
  {
    const g = new THREE.Group(); g.name = 'Props_VolcanicBridge_Center';
    const wCenter = pxToWorld(825, 670);
    const bridgeW = (196 * WORLD_W) / CANVAS_W;
    const bridgeD = (98 * WORLD_W) / (CANVAS_W * TILT_FACTOR);
    const nSlabs = 10;
    for (let k = 0; k < nSlabs; k++) {
      const px = wCenter.x - bridgeW * 0.5 + (k + 0.5) * (bridgeW / nSlabs);
      const slab = new THREE.Mesh(new THREE.BoxGeometry((bridgeW / nSlabs) * 0.88, 0.16, bridgeD), k % 2 === 0 ? mats.bridgeStone : mats.roadBorder);
      slab.position.set(px, 0.14, wCenter.z); slab.receiveShadow = true; slab.castShadow = true; g.add(slab);
    }
    [-bridgeD * 0.52, bridgeD * 0.52].forEach((oz) => {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(bridgeW + 0.5, 0.36, 0.36), mats.bridgeTrim);
      parapet.position.set(wCenter.x, 0.42, wCenter.z + oz); parapet.castShadow = true; g.add(parapet);
      [-bridgeW * 0.46, bridgeW * 0.46].forEach((ox) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.92, 0.55), mats.basaltDark);
        pillar.position.set(wCenter.x + ox, 0.52, wCenter.z + oz); pillar.castShadow = true; g.add(pillar);
        const fire = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mats.lavaCore);
        fire.position.set(wCenter.x + ox, 1.12, wCenter.z + oz); g.add(fire);
      });
    });
    groups.Roads.add(g);
  }

  // 3) HUB DO TREINADOR (TFT) — Acampamento Termorresistente (toldo vermelho-fogo + Barril de Água Fresca!)
  {
    const g = new THREE.Group(); g.name = 'Props_TrainerHub_TFT';
    const cx = TFT_TRAINER_ZONE.x + TFT_TRAINER_ZONE.w * 0.5;
    const cy = TFT_TRAINER_ZONE.y + TFT_TRAINER_ZONE.h * 0.52;
    const wc = pxToWorld(cx, cy);
    const hw = (TFT_TRAINER_ZONE.w * 0.48 * WORLD_W) / CANVAS_W;
    const hd = (TFT_TRAINER_ZONE.h * 0.46 * WORLD_W) / (CANVAS_W * TILT_FACTOR);

    const rim = new THREE.Mesh(new THREE.BoxGeometry(hw * 2.02, 0.1, hd * 2.02), mats.roadBorder);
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
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.15, 0.34), mats.basaltDark);
        post.position.set(x1 + dx * t, 0.64, z1 + dz * t); post.castShadow = true; g.add(post);
      }
      const ang = -Math.atan2(dz, dx);
      [0.46, 0.86].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.18, 0.14), mats.bridgeStone);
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
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), mats.lanternGlow);
      lamp.position.set(lx, 1.72, botZ); g.add(lamp);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.34, 6), mats.lanternFrame);
      cap.position.set(lx, 2.02, botZ); cap.castShadow = true; g.add(cap);
    });

    const tent = new THREE.Group(); tent.position.set(rightX - 2.3, 0.14, topZ + 1.85);
    [[-1.6, -1.0], [1.6, -1.0], [-1.6, 1.0], [1.6, 1.0]].forEach(([px, pz]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.65, 5), mats.woodBeam);
      st.position.set(px, 0.82, pz); st.castShadow = true; tent.add(st);
    });
    for (let s = 0; s < 5; s++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.45), s % 2 === 0 ? mats.campRed : mats.campWhite);
      sl.position.set(-1.44 + s * 0.72, 1.72, 0); sl.rotation.x = 0.14; sl.castShadow = true; tent.add(sl);
    }
    // Barril azul de água fresca ao lado do toldo!
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.82, 8), mats.woodBeam);
    barrel.position.set(-2.05, 0.42, 0.1); barrel.castShadow = true; tent.add(barrel);
    const wat = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 8), mats.waterBlue);
    wat.position.set(-2.05, 0.82, 0.1); tent.add(wat);
    g.add(tent);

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
  // BIBLIOTECA 3D DE CAVERNA DE FOGO (11 OBJETOS VULCÂNICOS ÚNICOS!)
  // -------------------------------------------------------------------------

  // 1) MARCO PRINCIPAL: Altar da Pedra do Fogo (Fire Stone Forge!)
  function addFireStoneAltar(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.05, w.z); g.scale.setScalar(1.2);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.55, 0.48, 8), mats.obsidian);
    base.position.y = 0.24; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.22, 6, 12), mats.lavaMid);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.52; g.add(ring);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.38, 0.65, 8), mats.basaltDark);
    ped.position.y = 0.78; ped.castShadow = true; g.add(ped);
    // Pedra do Fogo incandescente flutuando sobre o altar!
    const stone = new THREE.Mesh(new THREE.OctahedronGeometry(0.86, 0), mats.fireStone);
    stone.position.y = 1.85; stone.scale.set(0.95, 1.35, 0.95); stone.castShadow = true; g.add(stone);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), mats.lavaCore);
    core.position.y = 1.85; g.add(core);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.25, 5), k % 2 === 0 ? mats.fireRuby : mats.fireAmber);
      sp.position.set(Math.cos(a) * 1.55, 0.92, Math.sin(a) * 1.55);
      sp.rotation.z = -Math.cos(a) * 0.25; sp.rotation.x = Math.sin(a) * 0.25; sp.castShadow = true; g.add(sp);
    }
    g.name = 'Landmark_FireStoneAltar';
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 46 });
  }

  // 2) Bolhas de Magma & Crosta Basáltica Flutuante na Lava!
  function addLavaBubbles(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.06, w.z); g.scale.setScalar(scale);
    [[0, 0.25, 0, 0.48, mats.lavaCore], [0.68, 0.18, 0.32, 0.32, mats.lavaMid], [-0.55, 0.16, 0.38, 0.26, mats.lavaCore]].forEach(([ox, oy, oz, r, m]) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), m);
      b.position.set(ox, oy, oz); b.scale.set(1, 0.7, 1); g.add(b);
    });
    groups.Props.add(g);
  }

  // 3) Chaminé / Gêiser Vulcânico (Magma Vent!)
  function addMagmaVent(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.48, 1.45, 7), mats.basaltDark);
    cone.position.y = 0.72; cone.castShadow = true; cone.receiveShadow = true; g.add(cone);
    const lavaTop = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.14, 7), mats.lavaCore);
    lavaTop.position.y = 1.44; g.add(lavaTop);
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mats.lavaMid);
    spark.position.set(0.1, 1.88, 0); g.add(spark);
    g.name = `MagmaVent_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // 4) Cristais de Rubi & Âmbar Flamejante
  function addFireCrystalCluster(px, py, isAmber = false, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 0), mats.obsidian);
    base.position.y = 0.34; base.scale.set(1.25, 0.52, 1.12); base.castShadow = true; g.add(base);
    const cm = isAmber ? mats.fireAmber : mats.fireRuby;
    [[0, 1.42, 0, 0.42, 2.15, 0.08, -0.05], [0.56, 1.02, 0.3, 0.3, 1.5, 0.34, 0.28], [-0.5, 0.92, 0.24, 0.28, 1.32, -0.3, 0.24]].forEach(([x, y, z, r, h, rx, rz]) => {
      const cr = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), cm);
      cr.position.set(x, y, z); cr.rotation.set(rx, 0, rz); cr.castShadow = true; g.add(cr);
    });
    g.name = `FireCrystal_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 5) Colunas Hexagonais de Basalto
  function addBasaltColumns(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 1.25, 0, 0.62, 2.5, mats.basaltDark], [0.88, 0.85, 0.42, 0.52, 1.7, mats.basaltMid], [-0.75, 0.65, 0.35, 0.48, 1.3, mats.obsidian]].forEach(([x, y, z, r, h, m]) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 6), m);
      col.position.set(x, y, z); col.castShadow = true; col.receiveShadow = true; g.add(col);
    });
    g.name = `BasaltCols_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 6) Braseiro de Pedra Aceso (Fire Brazier!)
  function addFireBrazier(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 1.15, 6), mats.basaltDark);
    stand.position.y = 0.58; stand.castShadow = true; g.add(stand);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.52, 0.38, 8), mats.obsidian);
    bowl.position.y = 1.28; bowl.castShadow = true; g.add(bowl);
    const flame1 = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.05, 5), mats.lavaMid);
    flame1.position.y = 1.85; g.add(flame1);
    const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 5), mats.lavaCore);
    flame2.position.set(0.12, 1.98, 0.08); g.add(flame2);
    g.name = `FireBrazier_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  // 7) Rocha de Carvão em Brasa + Arbusto de Bagas Rawst (Cura de Queimadura!) + Placa de Calor
  function addEmberBoulder(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), mats.obsidian);
    rk.position.y = 0.52; rk.scale.set(1.25, 0.78, 1.05); rk.castShadow = true; g.add(rk);
    [[0.4, 1.02, 0.3], [-0.42, 0.98, 0.22], [0.05, 1.18, -0.28]].forEach(([ox, oy, oz]) => {
      const emb = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), mats.lavaMid);
      emb.position.set(ox, oy, oz); g.add(emb);
    });
    g.name = `EmberBoulder_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  function addRawstBerryBush(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0.5, 0, 1.0], [0.72, 0.36, 0.32, 0.76], [-0.65, 0.34, 0.34, 0.74]].forEach(([ox, oy, oz, s]) => {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 1), mats.rawstLeaf);
      b.position.set(ox, oy, oz); b.scale.set(s, s * 0.82, s); b.castShadow = true; g.add(b);
    });
    [[0.22, 1.08, 0.28], [-0.36, 0.94, 0.38], [0.68, 0.82, 0.4], [-0.08, 1.12, -0.24]].forEach(([bx, by, bz]) => {
      const ber = new THREE.Mesh(new THREE.SphereGeometry(0.23, 7, 5), mats.rawstBerry);
      ber.position.set(bx, by, bz); g.add(ber);
    });
    g.name = `RawstBush_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  function addVolcanoSign(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = -0.18;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.48, 0.24), mats.basaltDark); p.position.y = 0.74; p.castShadow = true; g.add(p);
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.92, 0.18), mats.warnYellow); b.position.set(0, 1.44, 0.06); b.castShadow = true; g.add(b);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.52, 4), mats.campRed); flame.position.set(0, 1.46, 0.18); g.add(flame);
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 18 });
  }

  function addLavaPebbles(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.03, w.z); g.scale.setScalar(scale);
    [[0, 0, 0.48, mats.basaltMid], [0.7, 0.24, 0.34, mats.obsidian], [-0.52, 0.36, 0.34, mats.basaltDark], [0.22, -0.48, 0.24, mats.fireAmber]].forEach(([ox, oz, r, m]) => {
      const p = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), m);
      p.position.set(ox, r * 0.35, oz); p.scale.set(1.2, 0.45, 1.0); g.add(p);
    });
    groups.Props.add(g);
  }

  // --- COMPOSIÇÃO AUTORAL DA CAVERNA DAS BRASAS & LAVA (FOGO FÁCIL) ---
  // Marco principal no canto sudeste ao lado do Lago de Lava!
  addFireStoneAltar(1575, 835);

  // Bolhas de magma nos Rios e Lagos de Lava!
  [[825, 78, 1.05], [855, 345, 0.95], [795, 375, 0.85], [825, 795, 1.05], [865, 865, 0.9],
   [75, 58, 1.0], [142, 85, 0.85], [1515, 895, 0.95], [1635, 765, 0.9]].forEach(([x, y, s]) => addLavaBubbles(x, y, s));

  // Gêiseres / Chaminés de Magma!
  [[88, 505, 1.02], [1165, 855, 1.05], [1345, 845, 1.0], [1005, 115, 0.98], [58, 845, 1.04]].forEach(([x, y, s]) => {
    if (isClear(x, y, 22, 1.8)) addMagmaVent(x, y, s);
  });

  // Braseiros de pedra acesos iluminando pontos-chave!
  [[440, 325, 0.96], [440, 565, 0.96], [1085, 335, 0.96], [1235, 255, 0.94], [695, 855, 0.98], [975, 855, 0.98]].forEach(([x, y, s]) => {
    if (isClear(x, y, 16, 2.2)) addFireBrazier(x, y, s);
  });

  // Cristais de Rubi & Âmbar Flamejante!
  [[665, 125, false, 1.02], [955, 295, true, 0.96], [440, 445, false, 1.0], [345, 855, true, 1.04],
   [1145, 765, false, 0.98], [1395, 865, true, 1.0], [1615, 625, false, 1.0], [1215, 145, true, 0.96]].forEach(([x, y, amb, s]) => {
    if (isClear(x, y, 19, 2.2)) addFireCrystalCluster(x, y, amb, s);
  });

  // Colunas Hexagonais de Basalto + Rochas de Carvão em Brasa!
  [[82, 235, 1.0], [585, 865, 1.02], [1065, 875, 1.0], [1625, 285, 0.92]].forEach(([x, y, s]) => {
    if (isClear(x, y, 20, 2.4)) addBasaltColumns(x, y, s);
  });
  [[215, 865, 1.0], [675, 175, 0.95], [1295, 625, 0.96], [1485, 625, 0.96], [1425, 265, 0.92]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.3)) addEmberBoulder(x, y, s);
  });

  // Arbustos de Bagas Rawst (Cura de Queimadura!) perto do Acampamento TFT + Placa de Calor!
  [[1245, 82, 0.96], [1345, 265, 0.92], [1545, 265, 0.92]].forEach(([x, y, s]) => {
    if (isClear(x, y, 17, 1.1)) addRawstBerryBush(x, y, s);
  });
  if (isClear(1265, 165, 16, 1.5)) addVolcanoSign(1265, 165);
  if (isClear(665, 625, 16, 1.5)) addVolcanoSign(665, 625);

  // Cascalhos vulcânicos rasos (zero oclusão)
  [[440, 385, 0.9], [440, 505, 0.9], [1085, 145, 0.95], [1365, 765, 0.95], [315, 715, 0.9]].forEach(([x, y, s]) => {
    if (isClear(x, y, 10, 0.25, { allowOverlap: true })) addLavaPebbles(x, y, s);
  });

  return {
    root, groups, camera, theme, sampledPaths,
    updateWind: () => {},
    metrics: finalizeMetrics(root, allSlots, camera, customSeed ?? theme.seed),
  };
}
