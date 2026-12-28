// PTD Maps — Gerador 3D Three.js r170 para Biomas VOADOR/NORMAL (Colina dos Ventos) e PLANTA (Jardim das Bagas)
// Nível Fácil (Tier 1) — Espírito Pokémon + Paleta Folhaverde.png + Área Livre do Treinador (TFT)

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

export const VOADOR_PLANTA_THEMES = {
  'voador-facil': {
    name: 'Colina dos Ventos (VOADOR / NORMAL Fácil)',
    seed: 202651,
    skyBg: 0x7fd4f5,
    sunColor: 0xfff8e4,
    sunIntensity: 1.42,
    hemiSky: 0xf0fbff,
    hemiGround: 0x6ea342,
    hemiIntensity: 1.0,
  },
  'planta-facil': {
    name: 'Jardim das Bagas & Flores (PLANTA Fácil)',
    seed: 202661,
    skyBg: 0x7ed446,
    sunColor: 0xfff6dc,
    sunIntensity: 1.4,
    hemiSky: 0xfffce8,
    hemiGround: 0x4c8c32,
    hemiIntensity: 0.98,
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
// 1) VOADOR & NORMAL FÁCIL — COLINA DOS VENTOS (colina-dos-ventos)
// Planalto alto com falésia e nuvens ao sul + Moinho de Vento + Feno + Ninhos!
// ===========================================================================
export function buildVoadorNormalScene(hunt, customSeed = null) {
  const theme = VOADOR_PLANTA_THEMES['voador-facil'];
  const rng = createRng(customSeed ?? theme.seed);
  const camera = createOfficialCamera();

  const root = new THREE.Group(); root.name = `Hunt_${hunt.id}`;
  const groups = { Ground: new THREE.Group(), Roads: new THREE.Group(), Vegetation: new THREE.Group(), Props: new THREE.Group(), Animated: new THREE.Group() };
  Object.entries(groups).forEach(([k, g]) => { g.name = k; root.add(g); });

  const mats = {
    grassBase: mat(0xa5de50, { roughness: 0.9, flat: false }),
    grassSun: mat(0xc5eb65, { roughness: 0.9, flat: false }),
    grassMid: mat(0x88c942, { roughness: 0.9, flat: false }),
    skyBelow: mat(0x6ec9f0, { roughness: 0.7, flat: false }),
    skyDeep: mat(0x52b4e3, { roughness: 0.7, flat: false }),
    cliffRock: mat(0xa89178, { roughness: 0.92 }),
    cliffEdge: mat(0x7cb83c, { roughness: 0.88 }),
    cloud: mat(0xffffff, { roughness: 0.72, flat: false }),
    cloudShade: mat(0xe3f2fb, { roughness: 0.78, flat: false }),
    roadFill: mat(0xf0deb2, { roughness: 0.9, flat: false }),
    roadBorder: mat(0xbaa377, { roughness: 0.92, flat: true }),
    roadAccent: mat(0xf8edd0, { roughness: 0.9, flat: false }),
    woodFence: mat(0x9a6539, { roughness: 0.86 }),
    woodCut: mat(0xe6c790, { roughness: 0.86 }),
    hayGold: mat(0xf2ca52, { roughness: 0.88 }),
    hayStrap: mat(0xb56d2c, { roughness: 0.9 }),
    nestTwig: mat(0x7c502d, { roughness: 0.92 }),
    eggBlue: mat(0x9be2ff, { roughness: 0.45, flat: false }),
    millWall: mat(0xf6eedc, { roughness: 0.82 }),
    millRoof: mat(0x3a8fd9, { roughness: 0.76 }),
    sailWhite: mat(0xffffff, { roughness: 0.74 }),
    windOrange: mat(0xff7847, { roughness: 0.76 }),
    skyBlue: mat(0x4ba6e8, { roughness: 0.76 }),
    canopyA: mat(0x5fb83b, { roughness: 0.84 }),
    canopyB: mat(0x489c2e, { roughness: 0.84 }),
    berryBlue: mat(0x3b8beb, { roughness: 0.55, flat: false }),
    berryRed: mat(0xe84855, { roughness: 0.55, flat: false }),
    tallGrassA: mat(0x4ea836, { roughness: 0.84 }),
    tallGrassB: mat(0x3a8727, { roughness: 0.86 }),
    rockGray: mat(0x929b99, { roughness: 0.88 }),
    metal: mat(0x5c6770, { roughness: 0.45, metalness: 0.35 }),
    lanternGlow: mat(0xffe17d, { roughness: 0.3, emissive: 0xffb703, emissiveIntensity: 0.65, flat: false }),
    lanternFrame: mat(0x4a3525, { roughness: 0.85 }),
    pokeballRed: mat(0xe64848, { roughness: 0.65 }),
    pokeballWhite: mat(0xf7f7f2, { roughness: 0.68 }),
    pokeballBand: mat(0x2d3238, { roughness: 0.75 }),
  };

  // 1) GROUND: Planalto Verde Claro + Falésia Panorâmica ao Sul com Céu e Nuvens!
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), mats.grassBase);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.name = 'Ground_Plateau';
  groups.Ground.add(ground);

  const diskGeo = new THREE.CylinderGeometry(1.8, 2.0, 0.04, 14);
  const addPatch = (px, py, rx, rz, rot, m, yOff = 0.012) => {
    const w = pxToWorld(px, py);
    const mesh = new THREE.Mesh(diskGeo, m);
    mesh.position.set(w.x, yOff, w.z); mesh.scale.set(rx, 1, rz); mesh.rotation.y = rot; mesh.receiveShadow = true;
    groups.Ground.add(mesh);
  };
  addPatch(520, 440, 6.2, 4.4, 0.1, mats.grassSun, 0.012);
  addPatch(955, 395, 5.8, 4.2, -0.1, mats.grassSun, 0.012);
  addPatch(170, 180, 5.5, 3.8, 0.15, mats.grassMid, 0.011);
  addPatch(1050, 120, 6.0, 3.0, -0.05, mats.grassMid, 0.011);

  // BORDA SUL: FALÉSIA + CÉU AZUL PANORÂMICO + NUVENS FOFAS (sensação imediata de altitude VOADOR!)
  const cliffPts = [
    [-120, 785], [120, 775], [340, 792], [580, 778], [820, 795],
    [1080, 792], [1340, 778], [1580, 790], [1820, 780],
  ];
  const buildCliffBand = (yOffPx, yMesh, material, name) => {
    const shape = new THREE.Shape();
    const f = pxToWorld(cliffPts[0][0], cliffPts[0][1] + yOffPx);
    shape.moveTo(f.x, -f.z);
    for (let i = 1; i < cliffPts.length; i++) {
      const p = pxToWorld(cliffPts[i][0], cliffPts[i][1] + yOffPx);
      shape.lineTo(p.x, -p.z);
    }
    const br = pxToWorld(1820, 1140), bl = pxToWorld(-120, 1140);
    shape.lineTo(br.x, -br.z); shape.lineTo(bl.x, -bl.z); shape.closePath();
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = yMesh; mesh.receiveShadow = true; mesh.name = name;
    groups.Ground.add(mesh);
  };
  buildCliffBand(-12, 0.016, mats.cliffEdge, 'Cliff_Rim');
  buildCliffBand(4, 0.025, mats.cliffRock, 'Cliff_Wall');
  buildCliffBand(28, 0.036, mats.skyBelow, 'Sky_Upper');
  buildCliffBand(82, 0.044, mats.skyDeep, 'Sky_Deep');

  // Nuvens fofas low-poly flutuando abaixo da borda do penhasco!
  const addFluffyCloud = (px, py, scale = 1.0) => {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.35, w.z); g.scale.setScalar(scale);
    [[0, 0.3, 0, 1.4, 0.72, 1.05], [1.25, 0.18, 0.15, 0.95, 0.58, 0.85], [-1.18, 0.2, -0.1, 1.02, 0.6, 0.88], [0.45, 0.52, -0.15, 0.88, 0.56, 0.78]].forEach(([ox, oy, oz, sx, sy, sz], idx) => {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), idx === 0 || idx === 3 ? mats.cloud : mats.cloudShade);
      puff.position.set(ox, oy, oz); puff.scale.set(sx, sy, sz); g.add(puff);
    });
    g.name = `Cloud_${groups.Props.children.length}`;
    groups.Props.add(g);
  };
  [[145, 868, 1.05], [465, 882, 1.2], [790, 868, 0.95], [1125, 884, 1.15], [1485, 868, 1.08],
   [305, 845, 0.72], [955, 848, 0.75], [1310, 905, 0.82], [635, 910, 0.78]].forEach(([x, y, s]) => addFluffyCloud(x, y, s));

  // 2) ROADS
  const sampledPaths = hunt.paths.map((d) => resamplePolyline(sampleSvgPathPx(d, 28, 10), 9));
  sampledPaths.forEach((pts, idx) => {
    const b = new THREE.Mesh(buildRibbonGeometry(pts, 50, 0.045, 0.015), mats.roadBorder); b.receiveShadow = true; b.name = `Road_Border_${idx}`; groups.Roads.add(b);
    const r = new THREE.Mesh(buildRibbonGeometry(pts, 44.5, 0.032, 0.05), mats.roadFill); r.receiveShadow = true; r.name = `Road_Surface_${idx}`; groups.Roads.add(r);
    const c = new THREE.Mesh(buildRibbonGeometry(pts, 25, 0.014, 0.075), mats.roadAccent); c.receiveShadow = true; c.name = `Road_Center_${idx}`; groups.Roads.add(c);
  });

  // 3) HUB DO TREINADOR (TFT) — Mirante dos Ventos (toldo azul-celeste + Luneta de Observação!)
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

    const tent = new THREE.Group(); tent.position.set(rightX - 2.3, 0.14, topZ + 1.85);
    [[-1.6, -1.0], [1.6, -1.0], [-1.6, 1.0], [1.6, 1.0]].forEach(([px, pz]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.65, 5), mats.woodFence);
      st.position.set(px, 0.82, pz); st.castShadow = true; tent.add(st);
    });
    for (let s = 0; s < 5; s++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.45), s % 2 === 0 ? mats.skyBlue : mats.sailWhite);
      sl.position.set(-1.44 + s * 0.72, 1.72, 0); sl.rotation.x = 0.14; sl.castShadow = true; tent.add(sl);
    }
    // Luneta de observação de aves em tripé ao lado do toldo!
    const scope = new THREE.Group(); scope.position.set(-2.1, 0.05, 0.15);
    const tri = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.45, 1.35, 3), mats.woodFence);
    tri.position.y = 0.68; tri.castShadow = true; scope.add(tri);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.35, 7), mats.metal);
    tube.position.set(-0.15, 1.48, 0.1); tube.rotation.z = 1.15; tube.rotation.y = 0.4; tube.castShadow = true; scope.add(tube);
    tent.add(scope);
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
  // BIBLIOTECA 3D VOADOR & NORMAL (12 OBJETOS ÚNICOS, ZERO REPETIÇÃO!)
  // -------------------------------------------------------------------------

  // 1) MARCO PRINCIPAL: Moinho de Vento Kanto (Windmill!)
  function addWindmillLandmark(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(1.18);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.95, 0.75, 8), mats.rockGray);
    base.position.y = 0.38; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.48, 2.75, 8), mats.millWall);
    tower.position.y = 2.08; tower.castShadow = true; tower.receiveShadow = true; g.add(tower);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.42, 1.38, 8), mats.millRoof);
    roof.position.y = 4.08; roof.castShadow = true; g.add(roof);
    // Bandeirola no topo do moinho!
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 5), mats.sailWhite);
    mast.position.y = 5.05; g.add(mast);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.26, 0.06), mats.windOrange);
    flag.position.set(0.38, 5.28, 0); g.add(flag);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.05, 0.2), mats.woodFence);
    door.position.set(0, 0.9, 1.52); g.add(door);
    // 4 Pás grandes voltadas para a câmera!
    const rotor = new THREE.Group(); rotor.name = 'windmill_blades';
    rotor.position.set(0, 3.05, 1.38);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.42, 8), mats.woodFence);
    hub.rotation.x = Math.PI / 2; rotor.add(hub);
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group(); arm.rotation.z = (k / 4) * Math.PI * 2 + 0.42;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.45, 0.1), mats.woodFence);
      spar.position.y = 1.22; arm.add(spar);
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.66, 1.82, 0.06), mats.sailWhite);
      sail.position.set(0.34, 1.48, 0.04); sail.castShadow = true; arm.add(sail);
      rotor.add(arm);
    }
    g.add(rotor);
    g.name = 'Landmark_Windmill';
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 54 });
  }

  // 2) Ninho Gigante de Galhos com Ovinhos Azuis (VOADOR!)
  function addBirdNest(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 0.72, 7), mats.rockGray);
    stump.position.y = 0.36; stump.castShadow = true; g.add(stump);
    const nest = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.34, 6, 10), mats.nestTwig);
    nest.rotation.x = Math.PI / 2; nest.position.y = 0.85; nest.castShadow = true; g.add(nest);
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.18, 8), mats.woodCut);
    floor.position.y = 0.76; g.add(floor);
    [[0.26, 0.12], [-0.28, 0.15], [0, -0.26]].forEach(([ex, ez]) => {
      const egg = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), mats.eggBlue);
      egg.position.set(ex, 1.05, ez); egg.scale.set(0.85, 1.22, 0.85); egg.castShadow = true; g.add(egg);
    });
    g.name = `BirdNest_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 3) Biruta de Vento Listrada (Windsock!)
  function addWindsock(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.75, 6), mats.sailWhite);
    pole.position.y = 1.38; pole.castShadow = true; g.add(pole);
    for (let s = 0; s < 4; s++) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.3 - s * 0.05, 0.35 - s * 0.05, 0.42, 7), s % 2 === 0 ? mats.windOrange : mats.sailWhite);
      cone.rotation.z = -Math.PI / 2 - 0.1;
      cone.position.set(0.32 + s * 0.4, 2.48 - s * 0.06, 0);
      cone.castShadow = true; g.add(cone);
    }
    g.name = `Windsock_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  // 4) Fardos de Feno Dourado (NORMAL!)
  function addHayBales(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    [[0, 0.55, 0], [1.22, 0.55, 0.25], [0.58, 1.48, 0.1]].forEach(([bx, by, bz], idx) => {
      const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.18, 9), mats.hayGold);
      bale.rotation.z = Math.PI / 2; bale.rotation.y = idx * 0.3;
      bale.position.set(bx, by, bz); bale.castShadow = true; bale.receiveShadow = true; g.add(bale);
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.14, 9), mats.hayStrap);
      strap.rotation.z = Math.PI / 2; strap.rotation.y = idx * 0.3; strap.position.set(bx, by, bz); g.add(strap);
    });
    g.name = `HayBales_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // 5) Casinha de Pássaro (Birdhouse!)
  function addBirdhouse(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.85, 6), mats.woodFence);
    post.position.y = 0.92; post.castShadow = true; g.add(post);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), mats.woodCut);
    box.position.y = 2.05; box.castShadow = true; g.add(box);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.65, 4), mats.skyBlue);
    roof.rotation.y = Math.PI / 4; roof.position.y = 2.82; roof.castShadow = true; g.add(roof);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 8), mats.lanternFrame);
    hole.rotation.x = Math.PI / 2; hole.position.set(0, 2.05, 0.46); g.add(hole);
    g.name = `Birdhouse_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  // 6) Dentes-de-Leão Gigantes (símbolo visual de vento!)
  function addDandelionCluster(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0, 1.25, 0.48], [0.55, 0.3, 0.95, 0.36], [-0.48, 0.32, 1.05, 0.4]].forEach(([ox, oz, h, r]) => {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, h, 5), mats.tallGrassA);
      stem.position.set(ox, h * 0.5, oz); g.add(stem);
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mats.cloud);
      puff.position.set(ox, h + r * 0.6, oz); puff.castShadow = true; g.add(puff);
    });
    g.name = `Dandelions_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 18 * scale });
  }

  // 7) Arbusto de Bagas Pokémon (Oran azul & Cheri vermelha!)
  function addBerryBush(px, py, isBlue = true, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0.48, 0, 1.0], [0.72, 0.36, 0.35, 0.78], [-0.65, 0.34, 0.38, 0.76]].forEach(([ox, oy, oz, s]) => {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 1), mats.canopyA);
      b.position.set(ox, oy, oz); b.scale.set(s, s * 0.85, s); b.castShadow = true; g.add(b);
    });
    const bMat = isBlue ? mats.berryBlue : mats.berryRed;
    [[0.22, 0.95, 0.32], [-0.35, 0.82, 0.42], [0.68, 0.72, 0.45], [-0.1, 0.98, -0.25]].forEach(([bx, by, bz]) => {
      const ber = new THREE.Mesh(new THREE.SphereGeometry(0.21, 7, 5), bMat);
      ber.position.set(bx, by, bz); g.add(ber);
    });
    g.name = `BerryBush_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  // 8) Cercinha Rural de Madeira (assinatura Rota 1 / Fazenda NORMAL!)
  function addRanchFence(px, py, posts = 3, rotY = 0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY;
    const span = (posts - 1) * 1.9;
    for (let k = 0; k < posts; k++) {
      const pxL = -span * 0.5 + k * 1.9;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, 0.28), mats.woodFence);
      post.position.set(pxL, 0.52, 0); post.castShadow = true; g.add(post);
    }
    [0.36, 0.74].forEach((ry) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span + 0.3, 0.15, 0.12), mats.woodCut);
      rail.position.set(0, ry, 0); rail.castShadow = true; g.add(rail);
    });
    g.name = `RanchFence_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 });
  }

  // 9) Cata-Vento Meteorológico (Weather Vane — VOADOR!)
  function addWeatherVane(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 0.35, 6), mats.rockGray);
    base.position.y = 0.18; g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.35, 6), mats.metal);
    pole.position.y = 1.35; pole.castShadow = true; g.add(pole);
    const arrow = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 0.08), mats.hayGold);
    arrow.position.set(0, 2.42, 0); arrow.rotation.y = 0.35; arrow.castShadow = true; g.add(arrow);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.45, 4), mats.windOrange);
    tip.position.set(0.75, 2.42, -0.26); tip.rotation.z = -Math.PI / 2; tip.rotation.y = 0.35; g.add(tip);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.05), mats.sailWhite);
    cross.position.set(0, 2.15, 0); g.add(cross);
    g.name = `WeatherVane_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 18 * scale });
  }

  // 10) Pedra de Beira de Falésia + Margaridas de Prado (flat, zero oclusão!)
  function addCliffBoulder(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const r1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 0), mats.rockGray);
    r1.position.set(0, 0.4, 0); r1.scale.set(1.3, 0.65, 1.0); r1.castShadow = true; g.add(r1);
    const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), mats.cliffRock);
    r2.position.set(0.72, 0.26, 0.3); r2.scale.set(1.1, 0.6, 0.9); r2.castShadow = true; g.add(r2);
    g.name = `CliffBoulder_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 16 * scale });
  }

  function addMeadowDaisies(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.04, w.z); g.scale.setScalar(scale);
    [[0, 0], [0.65, 0.25], [-0.55, 0.38], [0.22, -0.48], [-0.35, -0.35]].forEach(([ox, oz], idx) => {
      const pet = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 6), idx % 3 === 0 ? mats.hayGold : mats.sailWhite);
      pet.position.set(ox, 0.05, oz); g.add(pet);
      const cen = new THREE.Mesh(new THREE.SphereGeometry(0.11, 5, 4), idx % 3 === 0 ? mats.sailWhite : mats.hayGold);
      cen.position.set(ox, 0.1, oz); g.add(cen);
    });
    g.name = `Daisies_${placedObjects.length}`;
    groups.Vegetation.add(g);
  }

  // 11) Árvore de Prado Rota 1 + Mato Alto + Plaquinha Kanto
  function addMeadowTree(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 1.9, 6), mats.woodFence);
    tr.position.y = 0.95; tr.castShadow = true; g.add(tr);
    const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 1), mats.canopyA);
    c1.position.y = 2.65; c1.scale.set(1.18, 0.92, 1.15); c1.castShadow = true; g.add(c1);
    const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), mats.canopyB);
    c2.position.set(0.88, 2.38, 0.42); c2.castShadow = true; g.add(c2);
    g.name = `MeadowTree_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 26 * scale });
  }

  function addTallGrass(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const blGeo = new THREE.ConeGeometry(0.24, 1.05, 4);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const d = k < 3 ? 0.3 : 0.85;
      const bl = new THREE.Mesh(blGeo, k % 2 === 0 ? mats.tallGrassA : mats.tallGrassB);
      bl.position.set(Math.cos(a) * d, 0.48, Math.sin(a) * d); bl.rotation.set(0.18, -a, 0.15); bl.castShadow = true; g.add(bl);
    }
    g.name = `TallGrass_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  function addRouteSign(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = -0.15;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.24), mats.woodFence); p.position.y = 0.72; p.castShadow = true; g.add(p);
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.88, 0.18), mats.woodCut); b.position.set(0, 1.42, 0.06); b.castShadow = true; g.add(b);
    const f = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.98, 0.12), mats.woodFence); f.position.set(0, 1.42, 0); g.add(f);
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 18 });
  }

  // --- COMPOSIÇÃO AUTORAL DA COLINA DOS VENTOS (VOADOR / NORMAL FÁCIL) ---
  addWindmillLandmark(155, 168);

  // Cercas rurais de madeira (sabor imediato de Rota 1 / Fazenda NORMAL!)
  [[62, 245, 2, 0.32], [1165, 162, 3, -0.18], [470, 745, 3, 0.06], [1405, 748, 3, -0.08]].forEach(([x, y, p, r]) => {
    if (isClear(x, y, 22, 1.0)) addRanchFence(x, y, p, r);
  });

  // Cata-ventos meteorológicos (VOADOR!)
  [[965, 128, 1.0], [185, 725, 0.96]].forEach(([x, y, s]) => {
    if (isClear(x, y, 16, 2.4)) addWeatherVane(x, y, s);
  });

  // Birutas de vento (perto da falésia panorâmica e do topo!)
  [[355, 725, 1.0], [1235, 720, 1.05], [825, 125, 0.95]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 2.6)) addWindsock(x, y, s);
  });

  // Ninhos gigantes com ovinhos azuis (VOADOR!)
  [[525, 385, 1.05], [1075, 295, 1.0], [65, 685, 1.02], [1565, 695, 1.02]].forEach(([x, y, s]) => {
    if (isClear(x, y, 20, 1.4)) addBirdNest(x, y, s);
  });

  // Fardos de feno dourado (NORMAL!)
  [[325, 645, 0.25, 1.0], [1075, 165, -0.3, 0.95], [1485, 705, 0.2, 1.0]].forEach(([x, y, r, s]) => {
    if (isClear(x, y, 24, 1.5)) addHayBales(x, y, r, s);
  });

  // Casinhas de pássaro & Dentes-de-leão gigantes
  [[235, 265, 0.96], [955, 478, 0.95], [1255, 315, 0.96]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 2.5)) addBirdhouse(x, y, s);
  });
  [[520, 545, 1.02], [955, 315, 1.0], [655, 720, 0.98], [1395, 295, 0.96], [1565, 295, 0.94]].forEach(([x, y, s]) => {
    if (isClear(x, y, 16, 1.3)) addDandelionCluster(x, y, s);
  });

  // Pedras na beira da falésia sul (evitando F18–F20!)
  [[95, 762, 0.95], [525, 768, 0.9], [1185, 765, 0.95], [1615, 762, 1.0]].forEach(([x, y, s]) => {
    if (isClear(x, y, 14, 0.7)) addCliffBoulder(x, y, s);
  });

  // Margaridas rasas de prado (zero oclusão, enriquecem o gramado!)
  [[145, 285, 1.0], [450, 440, 0.9], [610, 460, 0.9], [895, 385, 0.95], [1035, 435, 0.9],
   [1355, 280, 0.95], [1480, 275, 0.95], [1605, 275, 0.9], [235, 645, 0.95], [1385, 635, 0.95]].forEach(([x, y, s]) => {
    if (isClear(x, y, 10, 0.25, { allowOverlap: true })) addMeadowDaisies(x, y, s);
  });

  // Arbustos de Berry (Oran azul & Cheri vermelha!)
  [[68, 295, true, 1.0], [745, 92, false, 0.95], [895, 118, true, 0.95], [395, 725, false, 0.96], [1285, 695, true, 0.98], [1615, 655, false, 0.95]].forEach(([x, y, bl, s]) => {
    if (isClear(x, y, 18, 1.1)) addBerryBush(x, y, bl, s);
  });

  // Árvores de Prado Rota 1 + Mato Alto + Plaquinha Kanto
  [[65, 68, 1.02], [315, 58, 0.98], [695, 52, 1.02], [985, 58, 1.0], [1165, 68, 0.96], [52, 575, 0.92]].forEach(([x, y, s]) => {
    if (isClear(x, y, 24 * s, 3.6 * s)) addMeadowTree(x, y, s);
  });
  [[245, 78, 0.98], [395, 62, 0.95], [640, 58, 0.95], [840, 58, 0.95], [1075, 68, 0.94], [62, 375, 0.94], [275, 718, 0.98], [585, 720, 0.98]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.1)) addTallGrass(x, y, s);
  });
  if (isClear(1265, 155, 16, 1.5)) addRouteSign(1265, 155);
  if (isClear(65, 340, 16, 1.5)) addRouteSign(65, 340);

  return {
    root, groups, camera, theme, sampledPaths,
    updateWind: () => {},
    metrics: finalizeMetrics(root, allSlots, camera, customSeed ?? theme.seed),
  };
}

// ===========================================================================
// 2) PLANTA FÁCIL — JARDIM DAS BAGAS & FLORES (jardim-das-bagas)
// Jardim Botânico Pokémon: Flor Gigante, Árvores de Bagas, Laguinho c/ Vitória-Régia,
// Horta estilo Folhaverde.png, Pergolado Florido, Samambaias e Estufa TFT!
// ===========================================================================
export function buildPlantaScene(hunt, customSeed = null) {
  const theme = VOADOR_PLANTA_THEMES['planta-facil'];
  const rng = createRng(customSeed ?? theme.seed);
  const camera = createOfficialCamera();

  const root = new THREE.Group(); root.name = `Hunt_${hunt.id}`;
  const groups = { Ground: new THREE.Group(), Roads: new THREE.Group(), Vegetation: new THREE.Group(), Props: new THREE.Group(), Animated: new THREE.Group() };
  Object.entries(groups).forEach(([k, g]) => { g.name = k; root.add(g); });

  const mats = {
    grassBase: mat(0x82d446, { roughness: 0.9, flat: false }),
    grassSun: mat(0x9ce358, { roughness: 0.9, flat: false }),
    grassRich: mat(0x66b836, { roughness: 0.9, flat: false }),
    grassDeep: mat(0x4d992a, { roughness: 0.92, flat: false }),
    // Trilha de pedras de jardim creme-bege (bem diferente do ocre do BUG!)
    roadFill: mat(0xf2e9cf, { roughness: 0.88, flat: false }),
    roadBorder: mat(0x95a876, { roughness: 0.9, flat: true }),
    roadAccent: mat(0xfaf4e3, { roughness: 0.88, flat: false }),
    soilBed: mat(0x6e472b, { roughness: 0.94 }),
    pondWater: mat(0x4ac7db, { roughness: 0.3, flat: false }),
    pondRim: mat(0x9da898, { roughness: 0.88 }),
    lilyPad: mat(0x4cb038, { roughness: 0.78 }),
    lotusPink: mat(0xff7aa2, { roughness: 0.65 }),
    bigBloomRed: mat(0xd9384a, { roughness: 0.68 }),
    bigBloomSpot: mat(0xfff3d4, { roughness: 0.75 }),
    bigBloomCore: mat(0xf7b731, { roughness: 0.6 }),
    canopyA: mat(0x52ad35, { roughness: 0.82 }),
    canopyB: mat(0x3e8f29, { roughness: 0.84 }),
    canopyBloom: mat(0x74c742, { roughness: 0.82 }),
    fern: mat(0x3da134, { roughness: 0.78 }),
    berryOran: mat(0x3b8beb, { roughness: 0.5, flat: false }),
    berryPecha: mat(0xff8fab, { roughness: 0.5, flat: false }),
    berrySitrus: mat(0xffd23f, { roughness: 0.5, flat: false }),
    tomatoRed: mat(0xe63946, { roughness: 0.55, flat: false }),
    tulipYellow: mat(0xffd447, { roughness: 0.7 }),
    tulipPurple: mat(0xb072e8, { roughness: 0.7 }),
    tulipCoral: mat(0xff6f61, { roughness: 0.7 }),
    woodFence: mat(0x966037, { roughness: 0.86 }),
    woodCut: mat(0xe6c893, { roughness: 0.86 }),
    campMint: mat(0x38b27a, { roughness: 0.78 }),
    campWhite: mat(0xfafaf4, { roughness: 0.8 }),
    wateringBlue: mat(0x4698db, { roughness: 0.45, metalness: 0.2 }),
    tallGrassA: mat(0x45a332, { roughness: 0.84 }),
    tallGrassB: mat(0x2f7d24, { roughness: 0.86 }),
    lanternGlow: mat(0xffe17d, { roughness: 0.3, emissive: 0xffb703, emissiveIntensity: 0.65, flat: false }),
    lanternFrame: mat(0x4a3525, { roughness: 0.85 }),
    pokeballRed: mat(0xe64848, { roughness: 0.65 }),
    pokeballWhite: mat(0xf7f7f2, { roughness: 0.68 }),
    pokeballBand: mat(0x2d3238, { roughness: 0.75 }),
  };

  // 1) GROUND
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), mats.grassBase);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.name = 'Ground_Garden';
  groups.Ground.add(ground);

  const diskGeo = new THREE.CylinderGeometry(1.8, 2.0, 0.04, 14);
  const addPatch = (px, py, rx, rz, rot, m, yOff = 0.012) => {
    const w = pxToWorld(px, py);
    const mesh = new THREE.Mesh(diskGeo, m);
    mesh.position.set(w.x, yOff, w.z); mesh.scale.set(rx, 1, rz); mesh.rotation.y = rot; mesh.receiveShadow = true;
    groups.Ground.add(mesh);
  };
  addPatch(435, 460, 4.4, 4.5, 0.1, mats.grassSun, 0.012);
  addPatch(765, 535, 4.6, 4.6, -0.08, mats.grassSun, 0.012);
  addPatch(150, 770, 6.2, 4.4, 0.2, mats.grassRich, 0.011);
  addPatch(1520, 810, 6.4, 4.2, -0.15, mats.grassRich, 0.011);
  addPatch(620, 80, 7.5, 3.2, 0.05, mats.grassRich, 0.011);

  // 2) ROADS (Caminho de Pedras de Jardim claras!)
  const sampledPaths = hunt.paths.map((d) => resamplePolyline(sampleSvgPathPx(d, 28, 10), 9));
  sampledPaths.forEach((pts, idx) => {
    const b = new THREE.Mesh(buildRibbonGeometry(pts, 50, 0.045, 0.014), mats.roadBorder); b.receiveShadow = true; b.name = `Road_Border_${idx}`; groups.Roads.add(b);
    const r = new THREE.Mesh(buildRibbonGeometry(pts, 44.5, 0.032, 0.05), mats.roadFill); r.receiveShadow = true; r.name = `Road_Surface_${idx}`; groups.Roads.add(r);
    const c = new THREE.Mesh(buildRibbonGeometry(pts, 25, 0.014, 0.075), mats.roadAccent); c.receiveShadow = true; c.name = `Road_Center_${idx}`; groups.Roads.add(c);
  });

  // 3) HUB DO TREINADOR (TFT) — Varanda Botânica Kanto (toldo verde-menta + Regador Azul!)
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

    const tent = new THREE.Group(); tent.position.set(rightX - 2.3, 0.14, topZ + 1.85);
    [[-1.6, -1.0], [1.6, -1.0], [-1.6, 1.0], [1.6, 1.0]].forEach(([px, pz]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.65, 5), mats.woodFence);
      st.position.set(px, 0.82, pz); st.castShadow = true; tent.add(st);
    });
    for (let s = 0; s < 5; s++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.45), s % 2 === 0 ? mats.campMint : mats.campWhite);
      sl.position.set(-1.44 + s * 0.72, 1.72, 0); sl.rotation.x = 0.14; sl.castShadow = true; tent.add(sl);
    }
    // Regador azul + vasinho com muda sob o toldo!
    const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.65, 8), mats.wateringBlue);
    canBody.position.set(-1.95, 0.35, 0.05); canBody.castShadow = true; tent.add(canBody);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.65, 6), mats.wateringBlue);
    spout.position.set(-2.35, 0.55, 0.05); spout.rotation.z = 0.78; tent.add(spout);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.48, 7), mats.woodFence);
    pot.position.set(0.55, 0.26, -0.05); pot.castShadow = true; tent.add(pot);
    const sprout = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mats.canopyBloom);
    sprout.position.set(0.55, 0.62, -0.05); tent.add(sprout);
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
  // BIBLIOTECA 3D DO BIOMA PLANTA (10 OBJETOS BOTÂNICOS ÚNICOS!)
  // -------------------------------------------------------------------------

  // 1) MARCO PRINCIPAL: Grande Flor Gigante Rubi Pintada (estilo Rafflesia/Jardim Pokémon!)
  function addGiantGardenBloomLandmark(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(1.2);
    // 5 folhas gigantes na base
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const lf = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.16, 7), mats.fern);
      lf.position.set(Math.cos(a) * 1.35, 0.14, Math.sin(a) * 1.35);
      lf.scale.set(1.25, 1, 0.85); lf.rotation.y = -a; lf.castShadow = true; g.add(lf);
    }
    // 5 pétalas rubi gigantes com pintinhas creme!
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2 + 0.3;
      const pet = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.72, 0.28, 7), mats.bigBloomRed);
      pet.position.set(Math.cos(a) * 1.05, 0.72, Math.sin(a) * 1.05);
      pet.scale.set(1.25, 1, 0.92); pet.rotation.y = -a; pet.rotation.z = 0.18; pet.castShadow = true; g.add(pet);
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), mats.bigBloomSpot);
      sp.position.set(Math.cos(a) * 1.18, 0.9, Math.sin(a) * 1.18); sp.scale.set(1, 0.45, 1); g.add(sp);
    }
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 0.55, 8), mats.bigBloomCore);
    core.position.y = 0.85; core.castShadow = true; g.add(core);
    g.name = 'Landmark_GiantBloom';
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 52 });
  }

  // 2) Laguinho Raso de Jardim com Vitórias-Régias (Lily Pads) e Flor de Lótus Rosa!
  function addLilyPond(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.02, w.z); g.scale.setScalar(scale);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.55, 0.12, 12), mats.pondRim);
    rim.position.y = 0.06; rim.receiveShadow = true; g.add(rim);
    const wat = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.1, 0.14, 12), mats.pondWater);
    wat.position.y = 0.08; wat.receiveShadow = true; g.add(wat);
    // 3 Vitórias-Régias + Lótus Rosa
    [[-0.75, -0.35, 0.72, true], [0.85, 0.45, 0.62, false], [0.25, -0.95, 0.54, false]].forEach(([ox, oz, r, hasLotus]) => {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.06, 9, 1, false, 0, Math.PI * 1.78), mats.lilyPad);
      pad.position.set(ox, 0.18, oz); pad.rotation.y = ox * 2; g.add(pad);
      if (hasLotus) {
        const lot = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 0), mats.lotusPink);
        lot.position.set(ox, 0.38, oz); lot.scale.set(1.1, 0.75, 1.1); lot.castShadow = true; g.add(lot);
      }
    });
    g.name = `LilyPond_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 36 * scale });
  }

  // 3) Árvore de Bagas Pokémon (Oran Azul, Pecha Rosa, Sitrus Amarela ou Cheri Vermelha!)
  function addBerryTree(px, py, berryIdx = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.48, 1.95, 6), mats.woodFence);
    tr.position.y = 0.96; tr.castShadow = true; g.add(tr);
    const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.52, 1), mats.canopyA);
    c1.position.y = 2.68; c1.scale.set(1.22, 0.92, 1.18); c1.castShadow = true; g.add(c1);
    const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.12, 1), mats.canopyBloom);
    c2.position.set(0.9, 2.42, 0.45); c2.castShadow = true; g.add(c2);
    const bMats = [mats.berryOran, mats.berryPecha, mats.berrySitrus, mats.tomatoRed];
    const bm = bMats[berryIdx % 4];
    // Bagas posicionadas NA SUPERFÍCIE superior/frontal da copa para leitura clara de cima!
    [[0.85, 3.65, 0.92], [-0.95, 3.55, 0.72], [0.12, 4.02, 0.25], [-0.45, 3.68, -0.82], [1.38, 3.12, 0.78]].forEach(([bx, by, bz]) => {
      const ber = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), bm);
      ber.position.set(bx, by, bz); ber.castShadow = true; g.add(ber);
    });
    g.name = `BerryTree_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 26 * scale });
  }

  // 4) Canteiro de Horta em Fileira (homenagem direta à horta de Folhaverde.png!)
  function addGardenPlanterBox(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.45, 1.45), mats.woodFence);
    box.position.y = 0.22; box.castShadow = true; box.receiveShadow = true; g.add(box);
    const soil = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.48, 1.18), mats.soilBed);
    soil.position.y = 0.24; g.add(soil);
    for (let c = -1; c <= 1; c++) {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), mats.canopyBloom);
      bush.position.set(c * 0.82, 0.62, 0); bush.castShadow = true; g.add(bush);
      const fr = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), c === 0 ? mats.berrySitrus : mats.tomatoRed);
      fr.position.set(c * 0.82, 0.92, 0.14); g.add(fr);
    }
    g.name = `GardenBox_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 26 * scale });
  }

  // 5) Pergolado / Arco Florido de Jardim
  function addFlowerTrellisArch(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    [-1.15, 1.15].forEach((sx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.2, 0.26), mats.woodCut);
      post.position.set(sx, 1.1, 0); post.castShadow = true; g.add(post);
    });
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.26, 0.65), mats.woodCut);
    top.position.y = 2.22; top.castShadow = true; g.add(top);
    // Trepadeiras e flores no topo do pergolado!
    [[-0.85, mats.lotusPink], [0, mats.tulipYellow], [0.85, mats.tulipPurple]].forEach(([ox, fm]) => {
      const vine = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), mats.canopyA);
      vine.position.set(ox, 2.48, 0); vine.castShadow = true; g.add(vine);
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 5), fm);
      fl.position.set(ox + 0.18, 2.75, 0.22); g.add(fl);
    });
    g.name = `FlowerArch_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // 6) Canteiro de Flores Coloridas (Tulipas & Lótus)
  function addFlowerBouquet(px, py, colorIdx = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const fMats = [mats.tulipYellow, mats.tulipCoral, mats.tulipPurple, mats.lotusPink];
    const fm = fMats[colorIdx % 4];
    [[0, 0, 1.05], [0.62, 0.28, 0.85], [-0.55, 0.35, 0.9]].forEach(([ox, oz, s]) => {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.85 * s, 5), mats.tallGrassA);
      stem.position.set(ox, 0.42 * s, oz); g.add(stem);
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        const pet = new THREE.Mesh(new THREE.ConeGeometry(0.28 * s, 0.58 * s, 5), fm);
        pet.position.set(ox + Math.cos(a) * 0.35 * s, 0.86 * s, oz + Math.sin(a) * 0.35 * s);
        pet.rotation.z = -Math.cos(a) * 1.3; pet.rotation.x = Math.sin(a) * 1.3;
        pet.scale.set(1, 1, 0.45); pet.castShadow = true; g.add(pet);
      }
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.25 * s, 6, 5), mats.bigBloomCore);
      core.position.set(ox, 0.94 * s, oz); g.add(core);
    });
    g.name = `FlowerBouquet_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  // 7) Arbusto Florido de Bagas (Oran, Pecha, Sitrus, Cheri!)
  function addFloweringBerryBush(px, py, berryIdx = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0.55, 0, 1.08], [0.82, 0.4, 0.35, 0.82], [-0.74, 0.38, 0.38, 0.8]].forEach(([ox, oy, oz, s], idx) => {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.82, 1), idx === 0 ? mats.canopyA : mats.canopyBloom);
      b.position.set(ox, oy, oz); b.scale.set(s, s * 0.82, s); b.castShadow = true; g.add(b);
    });
    const bMats = [mats.berryOran, mats.berryPecha, mats.berrySitrus, mats.tomatoRed];
    const bm = bMats[berryIdx % 4];
    [[0.22, 1.18, 0.3], [-0.42, 1.02, 0.42], [0.76, 0.86, 0.48], [-0.12, 1.22, -0.28]].forEach(([bx, by, bz]) => {
      const ber = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 5), bm);
      ber.position.set(bx, by, bz); g.add(ber);
    });
    g.name = `GardenBerryBush_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 21 * scale });
  }

  // 8) Girassóis Gigantes (inspirados em Sunflora!)
  function addSunfloraCluster(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0, 1.35, 1.0], [0.72, 0.38, 1.02, 0.82], [-0.62, 0.32, 1.12, 0.88]].forEach(([ox, oz, h, s]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, h, 5), mats.tallGrassA);
      st.position.set(ox, h * 0.5, oz); st.castShadow = true; g.add(st);
      const head = new THREE.Group(); head.position.set(ox, h + 0.12, oz); head.rotation.x = 0.55;
      const disk = new THREE.Mesh(new THREE.CylinderGeometry(0.36 * s, 0.36 * s, 0.16, 8), mats.soilBed);
      disk.castShadow = true; head.add(disk);
      for (let p = 0; p < 8; p++) {
        const a = (p / 8) * Math.PI * 2;
        const pet = new THREE.Mesh(new THREE.ConeGeometry(0.18 * s, 0.46 * s, 4), mats.tulipYellow);
        pet.position.set(Math.cos(a) * 0.46 * s, 0.02, Math.sin(a) * 0.46 * s);
        pet.rotation.z = -Math.cos(a) * 1.5; pet.rotation.x = Math.sin(a) * 1.5;
        pet.scale.set(1, 1, 0.45); head.add(pet);
      }
      g.add(head);
    });
    g.name = `Sunflowers_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  // 9) Lajotas de Pedra de Jardim (flat, zero oclusão!)
  function addGardenSteppingStones(px, py, count = 4, angle = 0.4) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.03, w.z); g.rotation.y = angle;
    for (let k = 0; k < count; k++) {
      const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.08, 7), k % 2 === 0 ? mats.roadAccent : mats.roadFill);
      stone.position.set((k - (count - 1) * 0.5) * 1.35, 0.04, (k % 2 === 0 ? -0.22 : 0.22));
      stone.scale.set(1.15, 1, 0.82); stone.receiveShadow = true; g.add(stone);
    }
    g.name = `SteppingStones_${placedObjects.length}`;
    groups.Props.add(g);
  }

  // 10) Samambaia Gigante / Folha Tropical + Mato Alto + Plaquinha Botânica
  function addGiantFern(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const fr = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.75, 5), k % 2 === 0 ? mats.fern : mats.canopyBloom);
      fr.position.set(Math.cos(a) * 0.72, 0.42, Math.sin(a) * 0.72);
      fr.rotation.z = -Math.cos(a) * 1.12; fr.rotation.x = Math.sin(a) * 1.12;
      fr.scale.set(1, 1, 0.3); fr.castShadow = true; g.add(fr);
    }
    g.name = `GiantFern_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  function addTallGrass(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const blGeo = new THREE.ConeGeometry(0.24, 1.05, 4);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const d = k < 3 ? 0.3 : 0.85;
      const bl = new THREE.Mesh(blGeo, k % 2 === 0 ? mats.tallGrassA : mats.tallGrassB);
      bl.position.set(Math.cos(a) * d, 0.48, Math.sin(a) * d); bl.rotation.set(0.18, -a, 0.15); bl.castShadow = true; g.add(bl);
    }
    g.name = `TallGrass_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  function addGardenSign(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = -0.18;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.24), mats.woodFence); p.position.y = 0.72; p.castShadow = true; g.add(p);
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.88, 0.18), mats.campWhite); b.position.set(0, 1.42, 0.06); b.castShadow = true; g.add(b);
    const f = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.98, 0.12), mats.campMint); f.position.set(0, 1.42, 0); g.add(f);
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 18 });
  }

  // --- COMPOSIÇÃO AUTORAL DO JARDIM DAS BAGAS & FLORES (PLANTA FÁCIL) ---
  addGiantGardenBloomLandmark(145, 765);

  // 2 Laguinhos Rasos com Vitórias-Régias e Lótus Rosa (sul-leste e norte!)
  if (isClear(1555, 825, 34, 0.6)) addLilyPond(1555, 825, 1.15);
  if (isClear(575, 95, 32, 0.6)) addLilyPond(575, 95, 0.95);

  // Lajotas de jardim saindo da Varanda Botânica TFT e perto dos laguinhos (zero oclusão!)
  addGardenSteppingStones(1470, 260, 3, 1.45);
  addGardenSteppingStones(1425, 835, 3, 0.15);
  addGardenSteppingStones(470, 102, 3, -0.15);

  // Canteiros de Horta estilo Folhaverde.png!
  [[265, 845, 0.1, 1.04], [1165, 865, -0.15, 1.04], [1165, 135, 0.2, 0.98]].forEach(([x, y, r, s]) => {
    if (isClear(x, y, 24, 1.1)) addGardenPlanterBox(x, y, r, s);
  });

  // Pergolados floridos de madeira
  if (isClear(765, 72, 24, 2.6)) addFlowerTrellisArch(765, 72, 0, 1.05);
  if (isClear(1335, 845, 24, 2.6)) addFlowerTrellisArch(1335, 845, 0.2, 1.02);

  // Girassóis gigantes (Sunflora!) em bolsões seguros do jardim
  [[52, 325, 1.02], [1235, 290, 0.98], [1395, 295, 0.96], [355, 882, 1.0], [725, 885, 1.0], [1465, 895, 0.96]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.6)) addSunfloraCluster(x, y, s);
  });

  // Arbustos Floridos de Bagas (Oran, Pecha, Sitrus, Cheri!) emoldurando o jardim
  [[62, 120, 0, 0.95], [470, 62, 1, 0.98], [675, 118, 2, 0.95], [1145, 78, 3, 0.96],
   [58, 705, 1, 0.98], [215, 695, 2, 0.92], [535, 882, 0, 0.96], [1015, 882, 3, 0.96],
   [1255, 865, 2, 0.96], [1618, 395, 1, 0.98], [1625, 625, 0, 0.95]].forEach(([x, y, bi, s]) => {
    if (isClear(x, y, 19, 1.2)) addFloweringBerryBush(x, y, bi, s);
  });

  // Buquês de Tulipas e Lótus nos canteiros abertos!
  [[435, 395, 0, 1.08], [435, 515, 2, 1.0], [765, 445, 1, 1.08], [765, 655, 3, 1.04],
   [1145, 425, 0, 1.0], [1565, 345, 2, 1.02], [1315, 335, 1, 1.0], [85, 515, 3, 1.02]].forEach(([x, y, ci, s]) => {
    if (isClear(x, y, 16, 1.1)) addFlowerBouquet(x, y, ci, s);
  });

  // Samambaias Gigantes
  [[88, 395, 1.02], [88, 635, 1.05], [635, 845, 1.04], [935, 845, 1.04], [1265, 755, 1.0], [1585, 685, 1.0]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.0)) addGiantFern(x, y, s);
  });

  // Árvores de Bagas Pokémon (Oran, Pecha, Sitrus e Cheri!) nas bordas norte e cantos
  [[245, 62, 0, 1.06], [385, 62, 1, 1.0], [935, 68, 2, 1.06], [1055, 72, 3, 1.0], [1225, 65, 0, 0.98],
   [62, 865, 2, 1.04], [445, 882, 0, 0.98], [865, 885, 1, 0.98], [1615, 725, 3, 1.0], [52, 58, 1, 0.94]].forEach(([x, y, bi, s]) => {
    if (isClear(x, y, 24 * s, 3.6 * s)) addBerryTree(x, y, bi, s);
  });

  // Mato Alto Viçoso + Plaquinha Botânica Kanto
  [[148, 56, 0.95], [320, 75, 0.94], [665, 62, 0.96], [855, 62, 0.96], [195, 882, 0.96], [565, 882, 0.96], [1075, 882, 0.96]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.1)) addTallGrass(x, y, s);
  });
  if (isClear(1265, 155, 16, 1.5)) addGardenSign(1265, 155);
  if (isClear(62, 315, 16, 1.5)) addGardenSign(62, 315);

  return {
    root, groups, camera, theme, sampledPaths,
    updateWind: () => {},
    metrics: finalizeMetrics(root, allSlots, camera, customSeed ?? theme.seed),
  };
}
