// PTD Maps — Gerador 3D Three.js r170 para Biomas PEDRA/TERRA (Caverna dos Cristais) e VENENOSO (Pântano Tóxico)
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

export const CAVERNA_PANTANO_THEMES = {
  'caverna-facil': {
    name: 'Caverna dos Cristais & Fósseis (PEDRA / TERRA Fácil)',
    seed: 202671,
    skyBg: 0x5c5366,
    sunColor: 0xfff0d4,
    sunIntensity: 1.38,
    hemiSky: 0xd9d4f2,
    hemiGround: 0x5f5149,
    hemiIntensity: 1.02,
  },
  'pantano-facil': {
    name: 'Pântano das Águas Venenosas (VENENOSO Fácil)',
    seed: 202681,
    skyBg: 0x567844,
    sunColor: 0xf9f3d8,
    sunIntensity: 1.36,
    hemiSky: 0xe6e0ff,
    hemiGround: 0x455c39,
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
// 1) PEDRA & TERRA FÁCIL — CAVERNA DOS CRISTAIS & FÓSSEIS (caverna-dos-cristais)
// Gruta iluminada estilo Mt. Moon / Rock Tunnel: Pedra da Lua, Fósseis Helix/Dome,
// Cristais Ciano/Ametista/Âmbar, Carrinho de Mineração, Cogumelos Bioluminescentes!
// ===========================================================================
export function buildCavernaRockGroundScene(hunt, customSeed = null) {
  const theme = CAVERNA_PANTANO_THEMES['caverna-facil'];
  const rng = createRng(customSeed ?? theme.seed);
  const camera = createOfficialCamera();

  const root = new THREE.Group(); root.name = `Hunt_${hunt.id}`;
  const groups = { Ground: new THREE.Group(), Roads: new THREE.Group(), Vegetation: new THREE.Group(), Props: new THREE.Group(), Animated: new THREE.Group() };
  Object.entries(groups).forEach(([k, g]) => { g.name = k; root.add(g); });

  const mats = {
    // Piso de caverna estilizado legível (cinza-lilás-ardósia médio — contraste limpo com HUD!)
    floorBase: mat(0x887d91, { roughness: 0.92, flat: false }),
    floorLight: mat(0x9b8fa6, { roughness: 0.9, flat: false }),
    floorDeep: mat(0x6d6378, { roughness: 0.94, flat: false }),
    wallRock: mat(0x5b5163, { roughness: 0.92 }),
    wallCap: mat(0x73687d, { roughness: 0.88 }),
    sandRock: mat(0xb8966e, { roughness: 0.9 }),
    // Trilha de terra-pedregulho creme-ocre claro (contraste 10/10!)
    roadFill: mat(0xebd6b0, { roughness: 0.9, flat: false }),
    roadBorder: mat(0xa38564, { roughness: 0.92, flat: true }),
    roadAccent: mat(0xf6e8cc, { roughness: 0.88, flat: false }),
    // Cristais & Pedra da Lua
    crystalCyan: mat(0x4be3f7, { roughness: 0.25, emissive: 0x1ca8c7, emissiveIntensity: 0.45 }),
    crystalPurple: mat(0xc46eff, { roughness: 0.28, emissive: 0x7b2cbf, emissiveIntensity: 0.42 }),
    crystalAmber: mat(0xffc145, { roughness: 0.3, emissive: 0xd98200, emissiveIntensity: 0.38 }),
    moonStone: mat(0x9ff2d8, { roughness: 0.22, emissive: 0x45d1a8, emissiveIntensity: 0.55 }),
    fossilShell: mat(0xf5e5c0, { roughness: 0.78 }),
    fossilGroove: mat(0x8c6d4e, { roughness: 0.88 }),
    oreGold: mat(0xffca3a, { roughness: 0.35, metalness: 0.35 }),
    cavePool: mat(0x46c6d9, { roughness: 0.22, emissive: 0x1b7a8c, emissiveIntensity: 0.28, flat: false }),
    shroomGlow: mat(0x69f0e8, { roughness: 0.35, emissive: 0x26b5ad, emissiveIntensity: 0.48 }),
    shroomStem: mat(0xe6f2ee, { roughness: 0.75 }),
    woodBeam: mat(0x875633, { roughness: 0.86 }),
    woodPlank: mat(0xb57c4a, { roughness: 0.84 }),
    ironDark: mat(0x495057, { roughness: 0.45, metalness: 0.4 }),
    campAmber: mat(0xe89b35, { roughness: 0.78 }),
    campCream: mat(0xfaf2e1, { roughness: 0.8 }),
    lanternGlow: mat(0xffe17d, { roughness: 0.28, emissive: 0xffb703, emissiveIntensity: 0.72, flat: false }),
    lanternFrame: mat(0x3f2e24, { roughness: 0.85 }),
    pokeballRed: mat(0xe64848, { roughness: 0.65 }),
    pokeballWhite: mat(0xf7f7f2, { roughness: 0.68 }),
    pokeballBand: mat(0x2d3238, { roughness: 0.75 }),
  };

  // 1) GROUND: Piso de gruta + estratos minerais + paredão rochoso na borda norte/cantos
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), mats.floorBase);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.name = 'Ground_Cavern';
  groups.Ground.add(ground);

  const diskGeo = new THREE.CylinderGeometry(1.8, 2.0, 0.04, 14);
  const addPatch = (px, py, rx, rz, rot, m, yOff = 0.012) => {
    const w = pxToWorld(px, py);
    const mesh = new THREE.Mesh(diskGeo, m);
    mesh.position.set(w.x, yOff, w.z); mesh.scale.set(rx, 1, rz); mesh.rotation.y = rot; mesh.receiveShadow = true;
    groups.Ground.add(mesh);
  };
  // Câmara central iluminada por claraboia + bolsões rochosos
  addPatch(810, 460, 7.6, 5.4, 0.08, mats.floorLight, 0.012);
  addPatch(465, 595, 5.0, 3.2, -0.1, mats.floorLight, 0.012);
  addPatch(760, 88, 6.2, 2.6, 0.04, mats.floorDeep, 0.011);
  addPatch(85, 690, 4.6, 4.4, 0.12, mats.floorDeep, 0.011);
  addPatch(1460, 825, 6.4, 3.8, -0.1, mats.floorDeep, 0.011);

  // Paredes de gruta contínuas e esculpidas na borda norte e cantos externos (fora de slots!)
  const addCliffWallSegment = (px, py, sx, sy, sz, rotY = 0, withCrystal = false) => {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY;
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), mats.wallRock);
    body.position.y = sy * 0.45; body.scale.set(sx, sy, sz); body.castShadow = true; body.receiveShadow = true; g.add(body);
    const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(1.12, 0), mats.wallCap);
    cap.position.set(0.2, sy * 0.88, -0.15); cap.scale.set(sx * 0.78, sy * 0.48, sz * 0.76); cap.castShadow = true; g.add(cap);
    if (withCrystal) {
      const cr = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.35, 5), mats.crystalCyan);
      cr.position.set(0.35, sy * 1.15, 0.35); cr.rotation.set(0.25, 0, -0.2); cr.castShadow = true; g.add(cr);
    }
    groups.Ground.add(g);
  };
  // Paredão rochoso contínuo emoldurando o topo da caverna (x=0..1240) + cantos inferiores
  [[30, 22, 3.2, 1.55, 2.0, 0.15, false], [125, 16, 3.1, 1.45, 1.8, -0.12, true],
   [225, 14, 3.3, 1.4, 1.75, 0.18, false], [325, 14, 3.2, 1.48, 1.8, -0.1, false],
   [425, 15, 3.3, 1.42, 1.75, 0.14, true], [525, 16, 3.2, 1.5, 1.85, -0.15, false],
   [625, 18, 3.1, 1.45, 1.8, 0.1, false], [885, 18, 3.2, 1.48, 1.85, -0.12, true],
   [990, 16, 3.3, 1.42, 1.75, 0.15, false], [1100, 18, 3.2, 1.5, 1.85, -0.1, false],
   [1205, 22, 2.9, 1.4, 1.7, 0.2, false],
   [28, 912, 3.2, 1.45, 1.9, 0.22, true], [1642, 912, 3.4, 1.5, 2.0, -0.2, true]].forEach((a) => addCliffWallSegment(...a));

  // 2) ROADS
  const sampledPaths = hunt.paths.map((d) => resamplePolyline(sampleSvgPathPx(d, 28, 10), 9));
  sampledPaths.forEach((pts, idx) => {
    const b = new THREE.Mesh(buildRibbonGeometry(pts, 50, 0.045, 0.015), mats.roadBorder); b.receiveShadow = true; b.name = `Road_Border_${idx}`; groups.Roads.add(b);
    const r = new THREE.Mesh(buildRibbonGeometry(pts, 44.5, 0.032, 0.05), mats.roadFill); r.receiveShadow = true; r.name = `Road_Surface_${idx}`; groups.Roads.add(r);
    const c = new THREE.Mesh(buildRibbonGeometry(pts, 25, 0.014, 0.075), mats.roadAccent); c.receiveShadow = true; c.name = `Road_Center_${idx}`; groups.Roads.add(c);
  });

  // 3) HUB DO TREINADOR (TFT) — Acampamento de Espeleologia (toldo âmbar + Picareta + Caixote de Cristais!)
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
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.15, 0.34), mats.woodBeam);
        post.position.set(x1 + dx * t, 0.64, z1 + dz * t); post.castShadow = true; g.add(post);
      }
      const ang = -Math.atan2(dz, dx);
      [0.46, 0.86].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.18, 0.14), mats.woodPlank);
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
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.45), s % 2 === 0 ? mats.campAmber : mats.campCream);
      sl.position.set(-1.44 + s * 0.72, 1.72, 0); sl.rotation.x = 0.14; sl.castShadow = true; tent.add(sl);
    }
    // Caixote com cristais brilhantes + picareta ao lado do toldo!
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 0.72), mats.woodPlank);
    crate.position.set(-2.05, 0.32, 0.1); crate.castShadow = true; tent.add(crate);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mats.crystalCyan);
    gem.position.set(-2.05, 0.78, 0.1); gem.scale.set(0.85, 1.4, 0.85); tent.add(gem);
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
  // BIBLIOTECA 3D DE CAVERNA PEDRA & TERRA (12 OBJETOS ÚNICOS!)
  // -------------------------------------------------------------------------

  // 1) MARCO PRINCIPAL: Altar da Pedra da Lua (Mt. Moon Landmark!)
  function addMoonStoneAltar(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(1.12);
    const step1 = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.45, 0.42, 8), mats.wallRock);
    step1.position.y = 0.21; step1.castShadow = true; step1.receiveShadow = true; g.add(step1);
    const step2 = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.72, 0.45, 8), mats.wallCap);
    step2.position.y = 0.62; step2.castShadow = true; g.add(step2);
    // Pedra da Lua luminosa no topo!
    const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(0.88, 0), mats.moonStone);
    moon.position.y = 1.65; moon.scale.set(1.15, 1.25, 0.85); moon.rotation.set(0.3, 0.5, 0.2); moon.castShadow = true; g.add(moon);
    // 5 cristais ao redor do altar
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.3;
      const sh = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.35, 5), k % 2 === 0 ? mats.crystalCyan : mats.crystalPurple);
      sh.position.set(Math.cos(a) * 1.55, 0.82, Math.sin(a) * 1.55);
      sh.rotation.z = -Math.cos(a) * 0.28; sh.rotation.x = Math.sin(a) * 0.28;
      sh.castShadow = true; g.add(sh);
    }
    g.name = 'Landmark_MoonStoneAltar';
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 46 });
  }

  // 2) Fóssil Pokémon (Helix / Dome Fossil encravado em rocha de arenito!)
  function addFossilRock(px, py, isHelix = true, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const slab = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.75, 0.65, 8), mats.sandRock);
    slab.position.y = 0.32; slab.scale.set(1.15, 1, 0.92); slab.castShadow = true; slab.receiveShadow = true; g.add(slab);
    if (isHelix) {
      // Espiral estilizada (Helix Fossil)
      const outer = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.22, 6, 12, Math.PI * 1.65), mats.fossilShell);
      outer.rotation.x = Math.PI / 2; outer.position.set(0, 0.72, 0); outer.castShadow = true; g.add(outer);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.16, 6, 10, Math.PI * 1.5), mats.fossilGroove);
      inner.rotation.x = Math.PI / 2; inner.position.set(0.05, 0.78, 0.05); g.add(inner);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 5), mats.fossilShell);
      core.position.set(0, 0.8, 0); g.add(core);
    } else {
      // Carapaça oval com sulcos (Dome Fossil)
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 6), mats.fossilShell);
      dome.position.set(0, 0.68, 0); dome.scale.set(1.15, 0.42, 0.88); dome.castShadow = true; g.add(dome);
      [-0.35, 0, 0.35].forEach((ox) => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 1.35), mats.fossilGroove);
        rib.position.set(ox, 0.88, 0); g.add(rib);
      });
    }
    g.name = `FossilRock_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 28 * scale });
  }

  // 3) Aglomerado de Cristais Luminosos (Ciano, Ametista ou Âmbar!)
  function addCrystalCluster(px, py, colorIdx = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), mats.wallRock);
    base.position.y = 0.35; base.scale.set(1.25, 0.55, 1.15); base.castShadow = true; g.add(base);
    const cMats = [mats.crystalCyan, mats.crystalPurple, mats.crystalAmber];
    const cm = cMats[colorIdx % 3];
    [[0, 1.45, 0, 0.42, 2.2, 0.08, -0.05], [0.58, 1.05, 0.32, 0.32, 1.55, 0.35, 0.28],
     [-0.52, 0.95, 0.25, 0.28, 1.35, -0.32, 0.25], [0.12, 0.88, -0.52, 0.26, 1.25, 0.1, -0.38]].forEach(([x, y, z, r, h, rx, rz]) => {
      const cr = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), cm);
      cr.position.set(x, y, z); cr.rotation.set(rx, 0, rz); cr.castShadow = true; g.add(cr);
    });
    g.name = `CrystalCluster_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 4) Carrinho de Mineração com Minério sobre Trilhos!
  function addMinecartOnTracks(px, py, rotY = 0.25, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    // Trilhos curtos com dormentes de madeira
    for (let t = -2; t <= 2; t++) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 1.65), mats.woodBeam);
      tie.position.set(t * 0.72, 0.05, 0); g.add(tie);
    }
    [-0.58, 0.58].forEach((rz) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.1, 0.12), mats.ironDark);
      rail.position.set(0, 0.14, rz); g.add(rail);
    });
    // Corpo do carrinho + rodas
    const cart = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.95, 1.25), mats.ironDark);
    cart.position.y = 0.85; cart.castShadow = true; g.add(cart);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.16, 1.36), mats.woodPlank);
    rim.position.y = 1.32; g.add(rim);
    [[-0.65, -0.62], [0.65, -0.62], [-0.65, 0.62], [0.65, 0.62]].forEach(([wx, wz]) => {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 8), mats.ironDark);
      wh.rotation.x = Math.PI / 2; wh.position.set(wx, 0.34, wz); g.add(wh);
    });
    // Pilha de pedras + cristais dourados e cianos dentro!
    [[0, 1.48, 0, mats.oreGold], [-0.45, 1.44, 0.18, mats.crystalCyan], [0.48, 1.45, -0.15, mats.crystalAmber], [0.1, 1.62, 0.12, mats.oreGold]].forEach(([ox, oy, oz, om]) => {
      const ch = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), om);
      ch.position.set(ox, oy, oz); g.add(ch);
    });
    g.name = `Minecart_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 30 * scale });
  }

  // 5) Estalagmites Rochosas Escalonadas
  function addStalagmiteGroup(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    [[0, 1.35, 0, 0.85, 2.7, mats.wallRock], [0.82, 0.85, 0.38, 0.58, 1.7, mats.wallCap], [-0.72, 0.72, -0.25, 0.52, 1.45, mats.sandRock]].forEach(([x, y, z, r, h, m]) => {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), m);
      sp.position.set(x, y, z); sp.castShadow = true; sp.receiveShadow = true; g.add(sp);
    });
    g.name = `Stalagmites_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 6) Pilar de Madeira de Mina com Lanterna Quente
  function addMineLanternPost(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.38, 2.45, 0.38), mats.woodBeam);
    post.position.y = 1.22; post.castShadow = true; g.add(post);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.22, 0.22), mats.woodPlank);
    arm.position.set(0.42, 2.28, 0); arm.castShadow = true; g.add(arm);
    const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), mats.lanternGlow);
    lamp.position.set(0.82, 1.88, 0); g.add(lamp);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.28, 6), mats.lanternFrame);
    cap.position.set(0.82, 2.18, 0); g.add(cap);
    g.name = `MineLantern_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  // 7) Cogumelos Bioluminescentes de Caverna (estilo Parasect / Mt. Moon!)
  function addGlowingCaveMushrooms(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0, 1.0], [0.68, 0.35, 0.72], [-0.55, 0.42, 0.64]].forEach(([ox, oz, s]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.24 * s, 0.92 * s, 6), mats.shroomStem);
      st.position.set(ox, 0.46 * s, oz); st.castShadow = true; g.add(st);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.62 * s, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58), mats.shroomGlow);
      cap.position.set(ox, 0.88 * s, oz); cap.castShadow = true; g.add(cap);
    });
    g.name = `GlowMushrooms_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  // 8) Rocha de Minério Dourado (Ore Boulder)
  function addOreBoulder(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.08, 0), mats.wallRock);
    rock.position.y = 0.55; rock.scale.set(1.22, 0.82, 1.05); rock.castShadow = true; g.add(rock);
    [[0.45, 1.15, 0.35], [-0.48, 1.08, 0.25], [0.1, 1.32, -0.32]].forEach(([ox, oy, oz]) => {
      const nugget = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mats.oreGold);
      nugget.position.set(ox, oy, oz); g.add(nugget);
    });
    g.name = `OreBoulder_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 21 * scale });
  }

  // 9) Torre de Pedras Empilhadas (Rock Cairn — assinatura PEDRA!)
  function addRockCairn(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0.92, 0.34, mats.wallRock], [0.68, 0.92, mats.sandRock], [0.46, 1.38, mats.wallCap], [0.28, 1.72, mats.oreGold]].forEach(([r, y, m]) => {
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), m);
      st.position.y = y; st.scale.set(1.15, 0.58, 1.05); st.castShadow = true; g.add(st);
    });
    g.name = `RockCairn_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  // 10) Poça Subterrânea Cristalina
  function addSubterraneanPool(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.02, w.z); g.scale.setScalar(scale);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.35, 0.12, 12), mats.wallCap);
    rim.position.y = 0.06; rim.receiveShadow = true; g.add(rim);
    const wat = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.82, 0.15, 12), mats.cavePool);
    wat.position.y = 0.08; g.add(wat);
    const cr = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.95, 5), mats.crystalCyan);
    cr.position.set(1.45, 0.45, -0.45); cr.castShadow = true; g.add(cr);
    g.name = `CavePool_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 30 * scale });
  }

  // 11) Caixote & Barril de Mineração + Cascalho Rasteiro (zero oclusão!)
  function addMiningCrate(px, py, rotY = 0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY;
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.95, 1.25), mats.woodPlank);
    box.position.y = 0.48; box.castShadow = true; g.add(box);
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 1.05, 8), mats.woodBeam);
    br.position.set(1.05, 0.52, 0.2); br.castShadow = true; g.add(br);
    g.name = `MiningCrate_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 });
  }

  function addCavePebbles(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.03, w.z); g.scale.setScalar(scale);
    [[0, 0, 0.48, mats.wallCap], [0.72, 0.25, 0.34, mats.sandRock], [-0.55, 0.38, 0.38, mats.wallRock], [0.25, -0.52, 0.28, mats.crystalCyan]].forEach(([ox, oz, r, m]) => {
      const p = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), m);
      p.position.set(ox, r * 0.35, oz); p.scale.set(1.2, 0.45, 1.0); g.add(p);
    });
    groups.Props.add(g);
  }

  // --- COMPOSIÇÃO AUTORAL DA CAVERNA DOS CRISTAIS & FÓSSEIS (PEDRA / TERRA FÁCIL) ---
  addMoonStoneAltar(750, 92);

  // Fósseis Pokémon (Helix & Dome) em destaque!
  if (isClear(82, 685, 28, 1.1)) addFossilRock(82, 685, true, 1.12);
  if (isClear(1465, 825, 28, 1.1)) addFossilRock(1465, 825, false, 1.12);
  if (isClear(810, 355, 26, 1.0)) addFossilRock(810, 355, true, 0.96);

  // Carrinhos de mineração sobre trilhos!
  if (isClear(1185, 815, 30, 1.5)) addMinecartOnTracks(1185, 815, -0.22, 1.05);
  if (isClear(1195, 165, 30, 1.5)) addMinecartOnTracks(1195, 165, 0.18, 0.96);

  // Poças subterrâneas cristalinas
  if (isClear(78, 425, 28, 0.7)) addSubterraneanPool(78, 425, 0.95);
  if (isClear(1615, 795, 28, 0.7)) addSubterraneanPool(1615, 795, 0.96);

  // Aglomerados de cristais (Ciano, Ametista e Âmbar!)
  [[62, 105, 0, 1.05], [645, 92, 1, 1.0], [910, 98, 2, 1.04], [815, 558, 0, 1.02],
   [595, 535, 1, 0.96], [235, 845, 2, 1.02], [1155, 675, 0, 0.98], [1618, 635, 1, 1.0],
   [1385, 865, 2, 0.98], [1255, 255, 0, 0.94]].forEach(([x, y, ci, s]) => {
    if (isClear(x, y, 20, 2.2)) addCrystalCluster(x, y, ci, s);
  });

  // Pilares de mina com lanterna iluminando curvas e passagens!
  [[455, 330, 0.95], [725, 345, 0.96], [905, 455, 0.96], [1165, 555, 0.96], [1280, 245, 0.95], [145, 770, 0.95]].forEach(([x, y, s]) => {
    if (isClear(x, y, 16, 2.4)) addMineLanternPost(x, y, s);
  });

  // Rochas de minério dourado + Cairns + Estalagmites + Cogumelos Bioluminescentes
  [[325, 555, 1.0], [905, 315, 0.96], [1395, 605, 0.98], [1575, 295, 0.94], [595, 885, 0.98]].forEach(([x, y, s]) => {
    if (isClear(x, y, 19, 1.4)) addOreBoulder(x, y, s);
  });
  [[68, 575, 1.0], [725, 465, 0.95], [1225, 675, 0.96], [1485, 285, 0.94], [1075, 865, 0.98]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.8)) addRockCairn(x, y, s);
  });
  [[210, 62, 0.95], [455, 58, 0.96], [1055, 82, 0.98], [58, 805, 1.0], [745, 895, 0.95], [1625, 315, 0.94]].forEach(([x, y, s]) => {
    if (isClear(x, y, 20, 2.5)) addStalagmiteGroup(x, y, s);
  });
  [[355, 545, 1.0], [675, 535, 1.0], [885, 555, 0.96], [115, 595, 0.98], [1315, 835, 1.0], [1235, 92, 0.95], [1565, 615, 0.96]].forEach(([x, y, s]) => {
    if (isClear(x, y, 16, 1.1)) addGlowingCaveMushrooms(x, y, s);
  });
  if (isClear(1260, 150, 20, 1.1)) addMiningCrate(1260, 150, -0.2);
  if (isClear(55, 315, 20, 1.1)) addMiningCrate(55, 315, 0.35);

  // Cascalhos rasteiros (zero oclusão)
  [[210, 330, 0.9], [360, 330, 0.9], [520, 565, 0.95], [755, 275, 0.95], [885, 395, 0.9],
   [1310, 295, 0.9], [1440, 290, 0.9], [1415, 695, 0.95], [435, 840, 0.9]].forEach(([x, y, s]) => {
    if (isClear(x, y, 10, 0.25, { allowOverlap: true })) addCavePebbles(x, y, s);
  });

  return {
    root, groups, camera, theme, sampledPaths,
    updateWind: () => {},
    metrics: finalizeMetrics(root, allSlots, camera, customSeed ?? theme.seed),
  };
}

// ===========================================================================
// 2) VENENOSO FÁCIL — PÂNTANO DAS ÁGUAS VENENOSAS (pantano-toxico)
// Charco Pokémon com Águas Venenosas Roxas Borbulhantes, Ponte de Madeira sobre
// Canal Tóxico, Caldeirão de Lodo, Plantas Carnívoras, Cogumelos Roxos e Posto TFT!
// ===========================================================================
export function buildPantanoVenenoScene(hunt, customSeed = null) {
  const theme = CAVERNA_PANTANO_THEMES['pantano-facil'];
  const rng = createRng(customSeed ?? theme.seed);
  const camera = createOfficialCamera();

  const root = new THREE.Group(); root.name = `Hunt_${hunt.id}`;
  const groups = { Ground: new THREE.Group(), Roads: new THREE.Group(), Vegetation: new THREE.Group(), Props: new THREE.Group(), Animated: new THREE.Group() };
  Object.entries(groups).forEach(([k, g]) => { g.name = k; root.add(g); });

  const mats = {
    // Piso pantanoso legível (verde-musgo + manchas de brejo)
    bogBase: mat(0x6e9652, { roughness: 0.92, flat: false }),
    bogLight: mat(0x82ab5f, { roughness: 0.9, flat: false }),
    bogMud: mat(0x557543, { roughness: 0.94, flat: false }),
    // Águas Venenosas Roxas-Magenta Luminosas!
    poisonShore: mat(0x4b4259, { roughness: 0.92, flat: false }),
    poisonWater: mat(0x8d3cc4, { roughness: 0.26, emissive: 0x5c198f, emissiveIntensity: 0.35, flat: false }),
    poisonCore: mat(0xc25ef5, { roughness: 0.2, emissive: 0x9932cc, emissiveIntensity: 0.45, flat: false }),
    poisonBubble: mat(0xe39cff, { roughness: 0.18, emissive: 0xb852f0, emissiveIntensity: 0.4, flat: false }),
    poisonLime: mat(0x9ef048, { roughness: 0.35, emissive: 0x62b81f, emissiveIntensity: 0.35, flat: false }),
    // Trilha seca de areia-tábua clara (contraste 10/10 com o brejo e as águas roxas!)
    roadFill: mat(0xe8d9b5, { roughness: 0.9, flat: false }),
    roadBorder: mat(0x8a7957, { roughness: 0.92, flat: true }),
    roadAccent: mat(0xf4ead0, { roughness: 0.88, flat: false }),
    bridgePlank: mat(0xb87e4b, { roughness: 0.86 }),
    bridgePost: mat(0x7d4f2c, { roughness: 0.88 }),
    // Vegetação & Props Venenosos
    mangroveBark: mat(0x594238, { roughness: 0.92 }),
    mangroveLeafA: mat(0x477d4a, { roughness: 0.85 }),
    mangroveLeafB: mat(0x625387, { roughness: 0.84 }),
    pitcherYellow: mat(0xdbe04c, { roughness: 0.72 }),
    pitcherLip: mat(0xd94c8a, { roughness: 0.65 }),
    shroomPurple: mat(0x8a3cc9, { roughness: 0.68 }),
    shroomStem: mat(0xebe3d3, { roughness: 0.82 }),
    pechaPink: mat(0xff8fab, { roughness: 0.48, flat: false }),
    cattailStem: mat(0x46783b, { roughness: 0.86 }),
    cattailHead: mat(0x6e4326, { roughness: 0.88 }),
    lilyDark: mat(0x3a7a42, { roughness: 0.8 }),
    rockDark: mat(0x6e7378, { roughness: 0.9 }),
    antidoteYellow: mat(0xffd147, { roughness: 0.62 }),
    antidotePurple: mat(0x8647d1, { roughness: 0.72 }),
    campWhite: mat(0xf8f6fc, { roughness: 0.8 }),
    lanternGlow: mat(0xffe17d, { roughness: 0.28, emissive: 0xffb703, emissiveIntensity: 0.68, flat: false }),
    lanternFrame: mat(0x3e3242, { roughness: 0.85 }),
    pokeballRed: mat(0xe64848, { roughness: 0.65 }),
    pokeballWhite: mat(0xf7f7f2, { roughness: 0.68 }),
    pokeballBand: mat(0x2d3238, { roughness: 0.75 }),
  };

  // 1) GROUND: Brejo verde-musgo + Lagos e Canal de Águas Venenosas Roxas!
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), mats.bogBase);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.name = 'Ground_Swamp';
  groups.Ground.add(ground);

  const diskGeo = new THREE.CylinderGeometry(1.8, 2.0, 0.04, 14);
  const addPatch = (px, py, rx, rz, rot, m, yOff = 0.012) => {
    const w = pxToWorld(px, py);
    const mesh = new THREE.Mesh(diskGeo, m);
    mesh.position.set(w.x, yOff, w.z); mesh.scale.set(rx, 1, rz); mesh.rotation.y = rot; mesh.receiveShadow = true;
    groups.Ground.add(mesh);
  };
  addPatch(545, 470, 5.4, 5.4, 0.1, mats.bogLight, 0.012);
  addPatch(1025, 255, 4.4, 3.2, -0.1, mats.bogLight, 0.012);
  addPatch(100, 120, 5.6, 3.6, 0.15, mats.bogMud, 0.011);
  addPatch(1520, 815, 7.2, 4.8, -0.15, mats.bogMud, 0.011);
  addPatch(555, 860, 6.2, 3.0, 0.05, mats.bogMud, 0.011);

  // Função para criar polígonos orgânicos de ÁGUA VENENOSA ROXA com margem + núcleo brilhante (sem recortes nas bordas!)
  function addToxicWaterShape(ptsPx, yBase = 0.042, name = 'ToxicWater') {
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
    g.add(buildLayer(-14, 0.0, mats.poisonShore));
    g.add(buildLayer(0, 0.005, mats.poisonWater));
    g.add(buildLayer(28, 0.01, mats.poisonCore));
    groups.Ground.add(g);
  }

  // A) CANAL VENENOSO NORTE (corre suavemente por baixo da ponte em y=220 até a borda da Ilha Oeste!)
  addToxicWaterShape([
    [470, -80], [620, -80], [624, 65], [615, 145], [612, 265],
    [592, 298], [545, 312], [498, 298], [478, 265], [475, 145], [466, 65],
  ], 0.042, 'ToxicCanal_North');

  // B) GRANDE LAGO VENENOSO SUDESTE (curva orgânica no canto inferior direito, fora de todos os slots!)
  addToxicWaterShape([
    [1385, 845], [1408, 760], [1458, 702], [1535, 668], [1615, 656],
    [1790, 660], [1790, 1060], [1365, 1060], [1372, 915],
  ], 0.042, 'ToxicLake_SE');

  // C) LAGO VENENOSO NOROESTE (curva orgânica no canto superior esquerdo!)
  addToxicWaterShape([
    [-120, -90], [230, -90], [218, 45], [186, 104], [122, 138], [48, 144], [-120, 130],
  ], 0.042, 'ToxicLake_NW');

  // D) LAGO VENENOSO SUDOESTE (curva orgânica no canto inferior esquerdo!)
  addToxicWaterShape([
    [-120, 770], [45, 782], [128, 804], [185, 848], [214, 902], [208, 1060], [-120, 1060],
  ], 0.042, 'ToxicLake_SW');

  // 2) ROADS + PONTE DE MADEIRA SOBRE O CANAL TÓXICO NORTE!
  const sampledPaths = hunt.paths.map((d) => resamplePolyline(sampleSvgPathPx(d, 28, 10), 9));
  sampledPaths.forEach((pts, idx) => {
    const b = new THREE.Mesh(buildRibbonGeometry(pts, 50, 0.045, 0.048), mats.roadBorder); b.receiveShadow = true; b.name = `Road_Border_${idx}`; groups.Roads.add(b);
    const r = new THREE.Mesh(buildRibbonGeometry(pts, 44.5, 0.032, 0.072), mats.roadFill); r.receiveShadow = true; r.name = `Road_Surface_${idx}`; groups.Roads.add(r);
    const c = new THREE.Mesh(buildRibbonGeometry(pts, 25, 0.014, 0.094), mats.roadAccent); c.receiveShadow = true; c.name = `Road_Center_${idx}`; groups.Roads.add(c);
  });

  // Ponte de tábuas de madeira rústica sobre o Canal Tóxico Norte (x=455..635, y=220)
  {
    const g = new THREE.Group(); g.name = 'Props_SwampBridge_North';
    const wCenter = pxToWorld(545, 220);
    const bridgeW = (182 * WORLD_W) / CANVAS_W;
    const bridgeD = (96 * WORLD_W) / (CANVAS_W * TILT_FACTOR);
    const nPlanks = 12;
    for (let k = 0; k < nPlanks; k++) {
      const px = wCenter.x - bridgeW * 0.5 + (k + 0.5) * (bridgeW / nPlanks);
      const plank = new THREE.Mesh(new THREE.BoxGeometry((bridgeW / nPlanks) * 0.86, 0.14, bridgeD), k % 2 === 0 ? mats.bridgePlank : mats.roadBorder);
      plank.position.set(px, 0.13, wCenter.z); plank.receiveShadow = true; plank.castShadow = true; g.add(plank);
    }
    // Parapeitos laterais baixos da ponte (norte e sul da pista, sem cobrir lane slots!)
    [-bridgeD * 0.52, bridgeD * 0.52].forEach((oz) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(bridgeW + 0.4, 0.22, 0.22), mats.bridgePost);
      rail.position.set(wCenter.x, 0.64, wCenter.z + oz); rail.castShadow = true; g.add(rail);
      for (let p = 0; p < 5; p++) {
        const px = wCenter.x - bridgeW * 0.48 + p * (bridgeW * 0.24);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, 0.32), mats.bridgePost);
        post.position.set(px, 0.44, wCenter.z + oz); post.castShadow = true; g.add(post);
      }
    });
    groups.Roads.add(g);
  }

  // 3) HUB DO TREINADOR (TFT) — Posto de Antídotos (toldo roxo-e-branco + Frascos de Antídoto + Cesta de Bagas Pecha!)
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
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.15, 0.34), mats.bridgePost);
        post.position.set(x1 + dx * t, 0.64, z1 + dz * t); post.castShadow = true; g.add(post);
      }
      const ang = -Math.atan2(dz, dx);
      [0.46, 0.86].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.18, 0.14), mats.bridgePlank);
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
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.65, 5), mats.bridgePost);
      st.position.set(px, 0.82, pz); st.castShadow = true; tent.add(st);
    });
    for (let s = 0; s < 5; s++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.45), s % 2 === 0 ? mats.antidotePurple : mats.campWhite);
      sl.position.set(-1.44 + s * 0.72, 1.72, 0); sl.rotation.x = 0.14; sl.castShadow = true; tent.add(sl);
    }
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.72, 8), mats.antidoteYellow);
    bottle.position.set(-2.0, 0.38, 0.1); bottle.castShadow = true; tent.add(bottle);
    const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.22, 8), mats.antidotePurple);
    capB.position.set(-2.0, 0.82, 0.1); tent.add(capB);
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
  // BIBLIOTECA 3D DO PÂNTANO VENENOSO (12 OBJETOS ÚNICOS!)
  // -------------------------------------------------------------------------

  // 1) Bolhas Tóxicas 3D Estáticas + Vitória-Régia Roxa (flutuam nas águas venenosas!)
  function addToxicBubbles(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.06, w.z); g.scale.setScalar(scale);
    [[0, 0.28, 0, 0.52, mats.poisonBubble], [0.75, 0.2, 0.35, 0.34, mats.poisonCore],
     [-0.58, 0.18, 0.42, 0.28, mats.poisonLime], [0.22, 0.16, -0.58, 0.26, mats.poisonBubble]].forEach(([ox, oy, oz, r, m]) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 9, 7), m);
      b.position.set(ox, oy, oz); b.scale.set(1, 0.72, 1); g.add(b);
    });
    g.name = `ToxicBubbles_${groups.Props.children.length}`;
    groups.Props.add(g);
  }

  function addToxicWaterLily(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.07, w.z); g.scale.setScalar(scale);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.07, 10, 1, false, 0, Math.PI * 1.78), mats.lilyDark);
    pad.rotation.y = rng() * 6; g.add(pad);
    const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), mats.pitcherLip);
    fl.position.y = 0.24; fl.scale.set(1.15, 0.72, 1.15); fl.castShadow = true; g.add(fl);
    g.name = `ToxicLily_${groups.Props.children.length}`;
    groups.Vegetation.add(g);
  }

  // 2) Poça Venenosa Borbulhante (para o centro das ilhas e bolsões seguros!)
  function addToxicPuddle(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.03, w.z); g.scale.setScalar(scale);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.38, 0.1, 12), mats.poisonShore);
    rim.position.y = 0.05; rim.receiveShadow = true; g.add(rim);
    const wat = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.9, 0.13, 12), mats.poisonWater);
    wat.position.y = 0.07; g.add(wat);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.2, 0.15, 10), mats.poisonCore);
    core.position.y = 0.08; g.add(core);
    [[0.4, 0.26, 0.25, 0.36], [-0.55, 0.22, -0.35, 0.28], [0.15, 0.2, -0.68, 0.22]].forEach(([ox, oy, oz, r], idx) => {
      const bub = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), idx === 1 ? mats.poisonLime : mats.poisonBubble);
      bub.position.set(ox, oy, oz); bub.scale.set(1, 0.75, 1); g.add(bub);
    });
    g.name = `ToxicPuddle_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 30 * scale });
  }

  // 3) MARCO PRINCIPAL: Caldeirão de Lodo Tóxico Gigante com Rochas & Bolhas Neon!
  function addToxicCauldronLandmark(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0.05, w.z); g.scale.setScalar(1.22);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.55, 7, 12), mats.rockDark);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.35; ring.castShadow = true; ring.receiveShadow = true; g.add(ring);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 0.45, 12), mats.poisonCore);
    pool.position.y = 0.32; g.add(pool);
    [[0, 0.85, 0, 0.72, mats.poisonBubble], [0.85, 0.72, 0.45, 0.46, mats.poisonLime],
     [-0.75, 0.68, -0.35, 0.42, mats.poisonBubble], [0.25, 0.65, -0.82, 0.35, mats.poisonCore]].forEach(([ox, oy, oz, r, m]) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), m);
      b.position.set(ox, oy, oz); b.castShadow = true; g.add(b);
    });
    g.name = 'Landmark_ToxicCauldron';
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 46 });
  }

  // 4) Planta Carnívora / Bulbo Venenoso (inspirada em Victreebel/Bellsprout!)
  function addPitcherPlant(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const lf = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.35, 5), mats.mangroveLeafA);
      lf.position.set(Math.cos(a) * 0.65, 0.25, Math.sin(a) * 0.65);
      lf.rotation.z = -Math.cos(a) * 1.15; lf.rotation.x = Math.sin(a) * 1.15; lf.scale.set(1, 1, 0.35); g.add(lf);
    }
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.42, 1.35, 8), mats.pitcherYellow);
    cup.position.y = 0.82; cup.castShadow = true; g.add(cup);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.16, 6, 10), mats.pitcherLip);
    lip.rotation.x = Math.PI / 2; lip.position.y = 1.5; lip.castShadow = true; g.add(lip);
    const nectar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 8), mats.poisonCore);
    nectar.position.y = 1.44; g.add(nectar);
    g.name = `PitcherPlant_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 21 * scale });
  }

  // 5) Cogumelos Venenosos Roxos com Pintas Verde-Limão NO TOPO!
  function addPoisonMushrooms(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0, 1.08], [0.76, 0.38, 0.74], [-0.62, 0.32, 0.66]].forEach(([ox, oz, s]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.26 * s, 0.95 * s, 6), mats.shroomStem);
      st.position.set(ox, 0.48 * s, oz); st.castShadow = true; g.add(st);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.7 * s, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), mats.shroomPurple);
      cap.position.set(ox, 0.92 * s, oz); cap.castShadow = true; g.add(cap);
      [[0.26, 0.58, 0.18], [-0.28, 0.55, 0.22], [0.04, 0.68, -0.22]].forEach(([sx, sy, sz]) => {
        const sp = new THREE.Mesh(new THREE.SphereGeometry(0.14 * s, 6, 4), mats.poisonLime);
        sp.position.set(ox + sx * s, 0.92 * s + sy * s, oz + sz * s); g.add(sp);
      });
    });
    g.name = `PoisonMushrooms_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  // 6) Árvore Retorcida de Mangue Pantanoso
  function addSwampMangroveTree(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const rt = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.35, 5), mats.mangroveBark);
      rt.position.set(Math.cos(a) * 0.52, 0.55, Math.sin(a) * 0.52);
      rt.rotation.z = Math.cos(a) * 0.48; rt.rotation.x = -Math.sin(a) * 0.48; rt.castShadow = true; g.add(rt);
    }
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 1.75, 6), mats.mangroveBark);
    tr.position.y = 1.35; tr.castShadow = true; g.add(tr);
    const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.48, 1), mats.mangroveLeafA);
    c1.position.y = 2.8; c1.scale.set(1.22, 0.88, 1.18); c1.castShadow = true; g.add(c1);
    const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), mats.mangroveLeafB);
    c2.position.set(0.88, 2.55, 0.42); c2.castShadow = true; g.add(c2);
    g.name = `MangroveTree_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 26 * scale });
  }

  // 7) Taboas / Juncos de Brejo (Cattails!)
  function addCattailCluster(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0, 1.55], [0.42, 0.25, 1.32], [-0.38, 0.28, 1.4]].forEach(([ox, oz, h]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, h, 5), mats.cattailStem);
      st.position.set(ox, h * 0.5, oz); st.castShadow = true; g.add(st);
      const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.46, 6), mats.cattailHead);
      hd.position.set(ox, h - 0.18, oz); g.add(hd);
    });
    g.name = `Cattails_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 16 * scale });
  }

  // 8) Tronco Oco com Esporos Roxos (estilo Koffing / Gloom!)
  function addSporeHollowLog(px, py, rotY = 0.3, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rotY; g.scale.setScalar(scale);
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 2.35, 8), mats.mangroveBark);
    log.rotation.z = Math.PI / 2; log.position.y = 0.52; log.castShadow = true; g.add(log);
    [[1.35, 0.72, 0.1, 0.42], [1.75, 1.08, -0.15, 0.32], [1.45, 1.25, 0.28, 0.24]].forEach(([ox, oy, oz, r], idx) => {
      const sp = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), idx === 0 ? mats.poisonCore : mats.poisonBubble);
      sp.position.set(ox, oy, oz); g.add(sp);
    });
    g.name = `SporeLog_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // 9) Rocha com Lodo Tóxico Escorrendo (pedra visível + gotas roxas/limão!)
  function addSlimeRock(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = rng() * 6; g.scale.setScalar(scale);
    const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(1.12, 0), mats.rockDark);
    rk.position.y = 0.52; rk.scale.set(1.28, 0.8, 1.05); rk.castShadow = true; g.add(rk);
    const rk2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), mats.poisonShore);
    rk2.position.set(-0.78, 0.3, 0.35); rk2.castShadow = true; g.add(rk2);
    const ooze = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), mats.poisonCore);
    ooze.position.set(0.28, 1.05, 0.18); ooze.scale.set(1.1, 0.32, 0.9); g.add(ooze);
    const drip = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 5), mats.poisonLime);
    drip.position.set(0.68, 0.75, 0.48); g.add(drip);
    g.name = `SlimeRock_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  function addPechaBerryBush(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    [[0, 0.52, 0, 1.02], [0.76, 0.38, 0.32, 0.78], [-0.68, 0.36, 0.35, 0.76]].forEach(([ox, oy, oz, s]) => {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.78, 1), mats.mangroveLeafA);
      b.position.set(ox, oy, oz); b.scale.set(s, s * 0.82, s); b.castShadow = true; g.add(b);
    });
    [[0.2, 1.12, 0.28], [-0.38, 0.98, 0.38], [0.72, 0.84, 0.42], [-0.1, 1.16, -0.25]].forEach(([bx, by, bz]) => {
      const ber = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 5), mats.pechaPink);
      ber.position.set(bx, by, bz); g.add(ber);
    });
    g.name = `PechaBush_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  // 10) Mato Alto Pantanoso + Placa de Perigo Tóxico
  function addSwampGrass(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.scale.setScalar(scale);
    const blGeo = new THREE.ConeGeometry(0.24, 1.05, 4);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const d = k < 3 ? 0.28 : 0.82;
      const bl = new THREE.Mesh(blGeo, k % 2 === 0 ? mats.mangroveLeafA : mats.cattailStem);
      bl.position.set(Math.cos(a) * d, 0.46, Math.sin(a) * d); bl.rotation.set(0.2, -a, 0.16); bl.castShadow = true; g.add(bl);
    }
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 17 * scale });
  }

  function addToxicWarningSign(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z); g.rotation.y = -0.18;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.48, 0.24), mats.bridgePost); p.position.y = 0.74; p.castShadow = true; g.add(p);
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.92, 0.18), mats.antidoteYellow); b.position.set(0, 1.44, 0.06); b.castShadow = true; g.add(b);
    const mark = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), mats.antidotePurple); mark.position.set(0, 1.44, 0.18); mark.scale.set(1, 1, 0.35); g.add(mark);
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 18 });
  }

  // --- COMPOSIÇÃO AUTORAL DO PÂNTANO DAS ÁGUAS VENENOSAS (VENENOSO FÁCIL) ---
  addToxicCauldronLandmark(1545, 815);

  // Bolhas & Vitórias-Régias Roxas flutuando nas Águas Venenosas (Norte, NW, SW e SE)!
  [[545, 68, 1.05], [518, 138, 0.85], [575, 275, 0.82],
   [85, 65, 1.0], [155, 95, 0.85], [68, 865, 1.02], [148, 885, 0.85],
   [1455, 745, 0.95], [1615, 725, 0.95], [1435, 885, 0.9]].forEach(([x, y, s]) => addToxicBubbles(x, y, s));
  [[582, 95, 0.92], [125, 52, 0.95], [115, 835, 0.92], [1605, 895, 1.0], [1465, 815, 0.88]].forEach(([x, y, s]) => addToxicWaterLily(x, y, s));

  // Poças venenosas menores no interior das ilhas (verificadas c/ isClear!)
  if (isClear(545, 470, 28, 0.5)) addToxicPuddle(545, 470, 0.96);
  if (isClear(695, 855, 28, 0.5)) addToxicPuddle(695, 855, 1.02);
  if (isClear(1035, 120, 28, 0.5)) addToxicPuddle(1035, 120, 0.92);

  // Plantas Carnívoras / Bulbos Venenosos (estilo Victreebel!)
  [[245, 135, 1.05], [465, 475, 0.98], [625, 475, 0.98], [765, 865, 1.04],
   [1205, 815, 1.05], [1615, 615, 1.0], [925, 145, 1.0]].forEach(([x, y, s]) => {
    if (isClear(x, y, 19, 1.7)) addPitcherPlant(x, y, s);
  });

  // Cogumelos Venenosos Roxos com pintas neon!
  [[445, 745, 1.05], [635, 745, 1.0], [975, 485, 0.96], [1185, 305, 0.96],
   [1385, 255, 0.94], [1565, 265, 0.94], [75, 455, 1.04], [295, 855, 1.0]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.3)) addPoisonMushrooms(x, y, s);
  });

  // Troncos ocos soltando esporos roxos
  [[88, 355, 0.35, 1.0], [1175, 885, -0.25, 1.02], [385, 855, 0.2, 0.98]].forEach(([x, y, r, s]) => {
    if (isClear(x, y, 22, 1.3)) addSporeHollowLog(x, y, r, s);
  });

  // Rochas com lodo roxo + Arbustos de Bagas Pecha (Antídoto!)
  [[435, 65, 0.98], [655, 65, 0.98], [1345, 845, 1.02], [235, 835, 0.96], [1005, 365, 0.94]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.1)) addSlimeRock(x, y, s);
  });
  [[1245, 85, 0.98], [1325, 265, 0.94], [1485, 265, 0.94], [95, 745, 0.98], [895, 885, 0.98]].forEach(([x, y, s]) => {
    if (isClear(x, y, 18, 1.2)) addPechaBerryBush(x, y, s);
  });

  // Taboas / Juncos de Brejo margeando os canais e lagos venenosos!
  [[455, 138, 1.0], [635, 138, 1.0], [215, 152, 0.98], [1365, 785, 1.02], [1445, 665, 1.0],
   [245, 885, 0.98], [625, 885, 0.96], [965, 115, 0.96]].forEach(([x, y, s]) => {
    if (isClear(x, y, 14, 1.6)) addCattailCluster(x, y, s);
  });

  // Mato alto pantanoso + Árvores Retorcidas de Mangue nas bordas norte e cantos!
  [[375, 55, 0.96], [745, 58, 0.96], [1005, 62, 0.96], [62, 545, 0.96], [585, 885, 0.96], [1285, 875, 0.96], [1465, 625, 0.96]].forEach(([x, y, s]) => {
    if (isClear(x, y, 16, 1.0)) addSwampGrass(x, y, s);
  });
  [[295, 58, 1.0], [835, 65, 1.04], [1115, 62, 1.0], [52, 495, 0.96], [515, 885, 0.98], [1045, 895, 1.0]].forEach(([x, y, s]) => {
    if (isClear(x, y, 24 * s, 3.6 * s)) addSwampMangroveTree(x, y, s);
  });

  // Placas de Perigo Tóxico perto da Ponte e do Posto de Antídotos!
  if (isClear(1265, 155, 16, 1.5)) addToxicWarningSign(1265, 155);
  if (isClear(435, 145, 16, 1.5)) addToxicWarningSign(435, 145);

  return {
    root, groups, camera, theme, sampledPaths,
    updateWind: () => {},
    metrics: finalizeMetrics(root, allSlots, camera, customSeed ?? theme.seed),
  };
}
