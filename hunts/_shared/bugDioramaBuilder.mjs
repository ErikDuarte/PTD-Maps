// PTD Maps — Gerador 3D Three.js r170 para Hunts do tipo BUG (Espírito Pokémon + Bioma Inseto + Área do Treinador TFT)
// Contrato oficial: câmera ortográfica (0, 80, 60) -> (0, 0, 0), 1672x940, Y para cima.

import * as THREE from './vendor/three.module.min.js';

export const CANVAS_W = 1672;
export const CANVAS_H = 940;
export const WORLD_W = 100;
export const TILT_FACTOR = 0.8;

// Área livre dedicada ao Treinador (inspiração TFT) no canto superior direito
export const TFT_TRAINER_ZONE = { x: 1310, y: 18, w: 345, h: 212 };

export function pxToWorld(x, y) {
  const X = ((x - CANVAS_W * 0.5) * WORLD_W) / CANVAS_W;
  const Z = ((y - CANVAS_H * 0.5) * WORLD_W) / (CANVAS_W * TILT_FACTOR);
  return { x: X, z: Z };
}

export function worldToPxExact(X, Y, Z, camera) {
  const v = new THREE.Vector3(X, Y, Z);
  v.project(camera);
  return {
    x: (v.x * 0.5 + 0.5) * CANVAS_W,
    y: (-v.y * 0.5 + 0.5) * CANVAS_H,
  };
}

export function createOfficialCamera() {
  const top = (50 * CANVAS_H) / CANVAS_W;
  const camera = new THREE.OrthographicCamera(-50, 50, top, -top, 0.1, 260);
  camera.position.set(0, 80, 60);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return camera;
}

export function createRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleSvgPathPx(d, curveSteps = 28, lineStepPx = 10) {
  const tokens = d.match(/[MLHVQ]|-?\d+(?:\.\d+)?/g) || [];
  const pts = [];
  let x = 0, y = 0, i = 0, cmd = null;
  const pushLine = (nx, ny) => {
    const dist = Math.hypot(nx - x, ny - y);
    const steps = Math.max(1, Math.ceil(dist / lineStepPx));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      pts.push({ x: x + (nx - x) * t, y: y + (ny - y) * t });
    }
    x = nx; y = ny;
  };
  while (i < tokens.length) {
    if (/^[MLHVQ]$/.test(tokens[i])) cmd = tokens[i++];
    if (cmd === 'M') { x = parseFloat(tokens[i++]); y = parseFloat(tokens[i++]); pts.push({ x, y }); }
    else if (cmd === 'L') pushLine(parseFloat(tokens[i++]), parseFloat(tokens[i++]));
    else if (cmd === 'H') pushLine(parseFloat(tokens[i++]), y);
    else if (cmd === 'V') pushLine(x, parseFloat(tokens[i++]));
    else if (cmd === 'Q') {
      const cx = parseFloat(tokens[i++]), cy = parseFloat(tokens[i++]);
      const nx = parseFloat(tokens[i++]), ny = parseFloat(tokens[i++]);
      for (let s = 1; s <= curveSteps; s++) {
        const t = s / curveSteps, mt = 1 - t;
        pts.push({
          x: mt * mt * x + 2 * mt * t * cx + t * t * nx,
          y: mt * mt * y + 2 * mt * t * cy + t * t * ny,
        });
      }
      x = nx; y = ny;
    }
  }
  return pts;
}

export function resamplePolyline(pts, spacingPx = 9) {
  if (pts.length < 2) return pts.slice();
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  const total = cum[cum.length - 1];
  const out = [{ x: pts[0].x, y: pts[0].y }];
  let d = spacingPx, seg = 0;
  while (d < total) {
    while (seg < cum.length - 2 && cum[seg + 1] < d) seg++;
    const segLen = Math.max(1e-6, cum[seg + 1] - cum[seg]);
    const t = (d - cum[seg]) / segLen;
    out.push({
      x: pts[seg].x + (pts[seg + 1].x - pts[seg].x) * t,
      y: pts[seg].y + (pts[seg + 1].y - pts[seg].y) * t,
    });
    d += spacingPx;
  }
  out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
  return out;
}

// Fita 3D chanfrada com winding CCW (+Y para cima) seguindo exatamente o eixo da estrada em pixels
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

export const BUG_THEMES = {
  iniciante: {
    name: 'Bosque do Mel & Casulos (BUG Iniciante)',
    seed: 202611,
    skyBg: 0x9ed842,
    grassBase: 0x9ed842,
    grassLight: 0xb5e657,
    grassMid: 0x84c336,
    grassDeep: 0x6bad2b,
    tallGrassA: 0x4ca634,
    tallGrassB: 0x358225,
    roadFill: 0xf4cf7e,
    roadBorder: 0xdba954,
    roadAccent: 0xf9e19c,
    pineColors: [0x509c38, 0x3d832c, 0x2c6821],
    canopyColors: [0x68ba3d, 0x52a130, 0x7ecc48],
    bushColors: [0x58a834, 0x458e28],
    budColors: [0xfff6d9, 0xffd55e],
    trunkColor: 0x8d5c38,
    barkDark: 0x6b4326,
    woodCut: 0xe4be82,
    woodFence: 0x9c663b,
    woodDeck: 0xd99f62,
    honeyBright: 0xf8bc32,
    honeyDeep: 0xd98a1e,
    honeyCell: 0x7d440d,
    cocoonGold: 0xf2cd4e,
    cocoonLeaf: 0x7fd446,
    cocoonTip: 0x4f9428,
    mushroomCap: [0xe85a47, 0xf2a63b, 0xf4cc56],
    mushroomStem: 0xf9efda,
    flowerPetals: [0xffd84d, 0xff8a65, 0xfff3b0, 0xf48fb1],
    rockColor: 0x9fa994,
    rockLight: 0xb9c2ac,
    campCanvasA: 0x4aa35a,
    campCanvasB: 0xf7f2df,
    sunColor: 0xfff6dd,
    sunIntensity: 1.4,
    hemiSky: 0xfffbe9,
    hemiGround: 0x628f38,
    hemiIntensity: 0.98,
    landmarkPx: { x: 185, y: 740 },
  },
  expert: {
    name: 'Santuário da Colmeia Ancestral (BUG Expert)',
    seed: 202688,
    skyBg: 0x3b6935,
    grassBase: 0x42733a,
    grassLight: 0x558c44,
    grassMid: 0x345e31,
    grassDeep: 0x264827,
    tallGrassA: 0x2d6d34,
    tallGrassB: 0x1e4f28,
    roadFill: 0xdc9e54,
    roadBorder: 0x995e28,
    roadAccent: 0xeab66f,
    pineColors: [0x296336, 0x1e4d2d, 0x153924],
    canopyColors: [0x326e37, 0x24562e, 0x45853d],
    bushColors: [0x2f6832, 0x214d27],
    budColors: [0xffb703, 0xd883ff],
    trunkColor: 0x4d3122,
    barkDark: 0x382117,
    woodCut: 0xb8844c,
    woodFence: 0x5c3924,
    woodDeck: 0x8f5b34,
    honeyBright: 0xffb703,
    honeyDeep: 0xd4760a,
    honeyCell: 0x4a2104,
    cocoonGold: 0xebae28,
    cocoonLeaf: 0x56a83a,
    cocoonTip: 0x295420,
    mushroomCap: [0xc93b5b, 0xf28729, 0x9b5de5],
    mushroomStem: 0xe8d5ba,
    flowerPetals: [0xff9f1c, 0xc77dff, 0xff5964],
    rockColor: 0x5d6b61,
    rockLight: 0x76857a,
    campCanvasA: 0x2a5c3d,
    campCanvasB: 0xe8c987,
    sunColor: 0xffc978,
    sunIntensity: 1.48,
    hemiSky: 0xffe2b0,
    hemiGround: 0x273f2c,
    hemiIntensity: 0.78,
    landmarkPx: { x: 145, y: 615 },
  },
};

export function setupLighting(scene, theme) {
  const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, theme.hemiIntensity);
  hemi.position.set(0, 60, 0);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(theme.sunColor, theme.sunIntensity);
  sun.position.set(-44, 76, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 2048;
  sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 190;
  sun.shadow.camera.left = -64;
  sun.shadow.camera.right = 64;
  sun.shadow.camera.top = 52;
  sun.shadow.camera.bottom = -52;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.4;
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0xd9f2ff, 0.25);
  rim.position.set(45, 35, 45);
  scene.add(rim);

  return { hemi, sun, rim };
}

export function buildBugHuntScene(hunt, mode = 'iniciante', customSeed = null) {
  const theme = BUG_THEMES[mode] || BUG_THEMES.iniciante;
  const rng = createRng(customSeed ?? theme.seed);
  const camera = createOfficialCamera();

  const root = new THREE.Group();
  root.name = `Hunt_${hunt.id}`;

  const groups = {
    Ground: new THREE.Group(),
    Roads: new THREE.Group(),
    Vegetation: new THREE.Group(),
    Props: new THREE.Group(),
    Animated: new THREE.Group(),
  };
  Object.entries(groups).forEach(([k, g]) => { g.name = k; root.add(g); });

  const mat = (color, opts = {}) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.86,
      metalness: opts.metalness ?? 0.0,
      flatShading: opts.flat ?? true,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 0,
    });

  const mats = {
    grassBase: mat(theme.grassBase, { roughness: 0.92, flat: false }),
    grassLight: mat(theme.grassLight, { roughness: 0.92, flat: false }),
    grassMid: mat(theme.grassMid, { roughness: 0.92, flat: false }),
    grassDeep: mat(theme.grassDeep, { roughness: 0.93, flat: false }),
    tallGrassA: mat(theme.tallGrassA, { roughness: 0.84 }),
    tallGrassB: mat(theme.tallGrassB, { roughness: 0.86 }),
    roadFill: mat(theme.roadFill, { roughness: 0.9, flat: false }),
    roadBorder: mat(theme.roadBorder, { roughness: 0.92, flat: true }),
    roadAccent: mat(theme.roadAccent, { roughness: 0.9, flat: false }),
    pines: theme.pineColors.map((c) => mat(c, { roughness: 0.84 })),
    canopies: theme.canopyColors.map((c) => mat(c, { roughness: 0.84 })),
    bushes: theme.bushColors.map((c) => mat(c, { roughness: 0.86 })),
    buds: theme.budColors.map((c) => mat(c, { roughness: 0.72, flat: false })),
    trunk: mat(theme.trunkColor, { roughness: 0.9 }),
    barkDark: mat(theme.barkDark, { roughness: 0.92 }),
    woodCut: mat(theme.woodCut, { roughness: 0.86 }),
    woodFence: mat(theme.woodFence, { roughness: 0.86 }),
    woodDeck: mat(theme.woodDeck, { roughness: 0.84 }),
    honeyBright: mat(theme.honeyBright, {
      roughness: mode === 'expert' ? 0.32 : 0.42,
      emissive: mode === 'expert' ? 0x994c00 : 0x5c3400,
      emissiveIntensity: mode === 'expert' ? 0.34 : 0.12,
    }),
    honeyDeep: mat(theme.honeyDeep, { roughness: 0.52 }),
    honeyCell: mat(theme.honeyCell, { roughness: 0.82 }),
    cocoonGold: mat(theme.cocoonGold, { roughness: 0.72 }),
    cocoonLeaf: mat(theme.cocoonLeaf, { roughness: 0.74 }),
    cocoonTip: mat(theme.cocoonTip, { roughness: 0.8 }),
    mushCaps: theme.mushroomCap.map((c, idx) =>
      mat(c, {
        roughness: mode === 'expert' ? 0.55 : 0.72,
        emissive: mode === 'expert' ? c : 0x000000,
        emissiveIntensity: mode === 'expert' ? (idx === 2 ? 0.38 : 0.22) : 0,
      })
    ),
    mushStem: mat(theme.mushroomStem, { roughness: 0.84 }),
    flowers: theme.flowerPetals.map((c) => mat(c, { roughness: 0.74 })),
    rock: mat(theme.rockColor, { roughness: 0.9 }),
    rockLight: mat(theme.rockLight, { roughness: 0.88 }),
    silk: mat(0xfbf8ec, { roughness: 0.75, flat: false }),
    sprout: mat(0x7be838, { roughness: 0.74 }),
    campA: mat(theme.campCanvasA, { roughness: 0.8 }),
    campB: mat(theme.campCanvasB, { roughness: 0.82 }),
    firefly: mat(0xffe97f, { roughness: 0.2, emissive: 0xffc300, emissiveIntensity: 0.95, flat: false }),
    lanternGlow: mat(0xffe17d, { roughness: 0.3, emissive: 0xffb703, emissiveIntensity: 0.65, flat: false }),
    lanternFrame: mat(0x4a3525, { roughness: 0.85 }),
    pokeballRed: mat(0xe64848, { roughness: 0.65 }),
    pokeballWhite: mat(0xf7f7f2, { roughness: 0.68 }),
    pokeballBand: mat(0x2d3238, { roughness: 0.75 }),
    // Novos materiais BUG variados
    terracotta: mat(mode === 'expert' ? 0x9e5c3b : 0xc97b4b, { roughness: 0.92 }),
    terracottaDark: mat(mode === 'expert' ? 0x6b3a22 : 0x995832, { roughness: 0.94 }),
    tunnelDark: mat(0x1f140e, { roughness: 0.96 }),
    pitcherBody: mat(mode === 'expert' ? 0x5ca832 : 0x7bc93e, { roughness: 0.72 }),
    pitcherLip: mat(mode === 'expert' ? 0xc73866 : 0xe85d68, { roughness: 0.62, emissive: mode === 'expert' ? 0x4a0c22 : 0x000000, emissiveIntensity: mode === 'expert' ? 0.25 : 0 }),
    dewDrop: mat(0x9be7ff, { roughness: 0.18, emissive: 0x3da5d9, emissiveIntensity: 0.2, flat: false }),
    amberCrystal: mat(0xffaa1d, { roughness: 0.22, emissive: 0xd96b00, emissiveIntensity: mode === 'expert' ? 0.45 : 0.22 }),
    eggPearl: mat(0xfaf3dc, { roughness: 0.48, flat: false }),
    leafBright: mat(mode === 'expert' ? 0x4ca638 : 0x69c73c, { roughness: 0.78 }),
    leafVein: mat(0xb5eb6c, { roughness: 0.76 }),
  };

  // Geometrias reutilizáveis
  const geos = {
    pineTop: new THREE.ConeGeometry(1.12, 2.15, 6),
    pineMid: new THREE.ConeGeometry(1.52, 1.95, 6),
    pineBot: new THREE.ConeGeometry(1.88, 1.75, 6),
    trunkCyl: new THREE.CylinderGeometry(0.32, 0.44, 1.8, 6),
    canopyPuff: new THREE.IcosahedronGeometry(1.42, 1),
    bushSphere: new THREE.DodecahedronGeometry(0.75, 1),
    budSphere: new THREE.SphereGeometry(0.2, 6, 5),
    cocoonBody: new THREE.OctahedronGeometry(0.4, 1),
    hexPillar: new THREE.CylinderGeometry(0.58, 0.62, 1.0, 6),
    hexHole: new THREE.CylinderGeometry(0.38, 0.38, 0.08, 6),
    mushStem: new THREE.CylinderGeometry(0.18, 0.27, 0.72, 6),
    mushCap: new THREE.SphereGeometry(0.64, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.62),
    mushSpot: new THREE.SphereGeometry(0.1, 5, 4),
    logCyl: new THREE.CylinderGeometry(0.48, 0.56, 3.6, 7),
    logCap: new THREE.CircleGeometry(0.44, 7),
    rockBase: new THREE.DodecahedronGeometry(0.85, 0),
    grassBlade: new THREE.ConeGeometry(0.26, 1.15, 4),
    smallTuft: new THREE.ConeGeometry(0.2, 0.58, 4),
    cloverDisk: new THREE.CylinderGeometry(1.8, 2.0, 0.04, 14),
    stumpBody: new THREE.CylinderGeometry(1.38, 1.95, 1.6, 8),
    stumpTop: new THREE.CylinderGeometry(1.24, 1.26, 0.08, 8),
    rootLeg: new THREE.BoxGeometry(0.56, 0.52, 1.85),
    sproutLeaf: new THREE.ConeGeometry(0.38, 0.95, 5),
    fencePost: new THREE.BoxGeometry(0.34, 1.15, 0.34),
    fenceRail: new THREE.BoxGeometry(2.2, 0.22, 0.16),
    petal: new THREE.ConeGeometry(0.36, 0.72, 5),
    flowerCore: new THREE.SphereGeometry(0.34, 7, 5),
    bigLeaf: new THREE.ConeGeometry(0.7, 1.65, 5),
    silkRod: new THREE.CylinderGeometry(0.032, 0.032, 1.0, 4),
    stepStone: new THREE.CylinderGeometry(0.55, 0.64, 0.08, 7),
  };

  // -------------------------------------------------------------------------
  // 1) GROUND
  // -------------------------------------------------------------------------
  const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), mats.grassBase);
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.y = 0;
  groundPlane.receiveShadow = true;
  groundPlane.name = 'Ground_Base';
  groups.Ground.add(groundPlane);

  const sampledPaths = hunt.paths.map((d) => resamplePolyline(sampleSvgPathPx(d, 28, 10), 9));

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

  const addGrassPatch = (px, py, rx, rz, rot, material, yOff = 0.012) => {
    const w = pxToWorld(px, py);
    const m = new THREE.Mesh(geos.cloverDisk, material);
    m.position.set(w.x, yOff, w.z);
    m.scale.set(rx, 1, rz);
    m.rotation.y = rot;
    m.receiveShadow = true;
    groups.Ground.add(m);
  };

  if (mode === 'iniciante') {
    addGrassPatch(730, 445, 7.2, 5.1, 0.12, mats.grassLight, 0.012);
    addGrassPatch(240, 480, 5.4, 4.3, -0.18, mats.grassLight, 0.012);
    addGrassPatch(1460, 720, 6.2, 4.2, -0.1, mats.grassMid, 0.011);
    addGrassPatch(160, 810, 6.2, 4.3, 0.25, mats.grassMid, 0.011);
    addGrassPatch(740, 82, 7.0, 3.0, 0.05, mats.grassMid, 0.011);
  } else {
    addGrassPatch(520, 310, 6.0, 2.2, 0.05, mats.grassLight, 0.012);
    addGrassPatch(1000, 322, 5.4, 2.1, -0.05, mats.grassLight, 0.012);
    addGrassPatch(335, 646, 5.3, 2.2, 0.06, mats.grassLight, 0.012);
    addGrassPatch(805, 652, 5.6, 2.2, -0.06, mats.grassLight, 0.012);
    addGrassPatch(1425, 704, 5.4, 2.1, 0.04, mats.grassLight, 0.012);
    addGrassPatch(220, 52, 6.5, 2.4, 0.08, mats.grassDeep, 0.011);
    addGrassPatch(780, 40, 7.0, 2.3, -0.08, mats.grassDeep, 0.011);
    addGrassPatch(170, 910, 6.4, 2.3, -0.1, mats.grassDeep, 0.011);
    addGrassPatch(1500, 910, 6.4, 2.3, 0.1, mats.grassDeep, 0.011);
  }

  // -------------------------------------------------------------------------
  // 2) ROADS (92px contínuas, com pedrinhas de passagem sutis na entrada)
  // -------------------------------------------------------------------------
  sampledPaths.forEach((pts, idx) => {
    const borderMesh = new THREE.Mesh(buildRibbonGeometry(pts, 50, 0.045, 0.012), mats.roadBorder);
    borderMesh.receiveShadow = true;
    borderMesh.name = `Road_Border_${idx}`;
    groups.Roads.add(borderMesh);

    const roadMesh = new THREE.Mesh(buildRibbonGeometry(pts, 44.5, 0.032, 0.048), mats.roadFill);
    roadMesh.receiveShadow = true;
    roadMesh.name = `Road_Surface_${idx}`;
    groups.Roads.add(roadMesh);

    const centerMesh = new THREE.Mesh(buildRibbonGeometry(pts, 25, 0.014, 0.074), mats.roadAccent);
    centerMesh.receiveShadow = true;
    centerMesh.name = `Road_Center_${idx}`;
    groups.Roads.add(centerMesh);
  });

  // -------------------------------------------------------------------------
  // 3) ÁREA DO TREINADOR (INSPIRAÇÃO TFT) — CANTO SUPERIOR DIREITO
  // Espaço amplo, plano e 100% livre para o personagem andar!
  // -------------------------------------------------------------------------
  function buildTrainerHubTFT(isExpert) {
    const g = new THREE.Group();
    g.name = 'Props_TrainerHub_TFT';

    const cx = TFT_TRAINER_ZONE.x + TFT_TRAINER_ZONE.w * 0.5; // ~1482
    const cy = TFT_TRAINER_ZONE.y + TFT_TRAINER_ZONE.h * 0.52; // ~128
    const wCenter = pxToWorld(cx, cy);
    const wHalfW = (TFT_TRAINER_ZONE.w * 0.48 * WORLD_W) / CANVAS_W; // ~9.9
    const wHalfD = (TFT_TRAINER_ZONE.h * 0.46 * WORLD_W) / (CANVAS_W * TILT_FACTOR); // ~7.3

    // Plataforma caminhável principal (plana e aberta!)
    if (!isExpert) {
      // INICIANTE: Acampamento de Rota Kanto (praça circular/oval de terra batida suave estilo Folhaverde!)
      const rimBase = new THREE.Mesh(new THREE.BoxGeometry(wHalfW * 2.02, 0.08, wHalfD * 2.02), mats.roadBorder);
      rimBase.position.set(wCenter.x, 0.04, wCenter.z);
      rimBase.receiveShadow = true;
      g.add(rimBase);

      const campFloor = new THREE.Mesh(new THREE.BoxGeometry(wHalfW * 1.92, 0.09, wHalfD * 1.9), mats.roadAccent);
      campFloor.position.set(wCenter.x, 0.055, wCenter.z);
      campFloor.receiveShadow = true;
      g.add(campFloor);

      // Tapete circular sutil de centro de comando (sem bloquear nada — totalmente plano!)
      const centerRing = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.0, 0.02, 24), mats.roadFill);
      centerRing.position.set(wCenter.x - 0.5, 0.105, wCenter.z + 0.4);
      centerRing.receiveShadow = true;
      g.add(centerRing);
    } else {
      // EXPERT: Deck de Madeira de Posto Avançado (tábuas estilo ponte de Folhaverde.png!)
      const frame = new THREE.Mesh(new THREE.BoxGeometry(wHalfW * 2.04, 0.14, wHalfD * 2.04), mats.barkDark);
      frame.position.set(wCenter.x, 0.07, wCenter.z);
      frame.receiveShadow = true;
      frame.castShadow = true;
      g.add(frame);

      const plankCount = 12;
      const plankW = (wHalfW * 1.92) / plankCount;
      for (let i = 0; i < plankCount; i++) {
        const pxPos = wCenter.x - wHalfW * 0.96 + plankW * (i + 0.5);
        const plank = new THREE.Mesh(
          new THREE.BoxGeometry(plankW * 0.91, 0.08, wHalfD * 1.9),
          i % 2 === 0 ? mats.woodDeck : mats.woodCut
        );
        plank.position.set(pxPos, 0.15, wCenter.z);
        plank.receiveShadow = true;
        g.add(plank);
      }
    }

    // Cerquinha baixa estilo Kanto (Folhaverde.png!) nas bordas OESTE e SUL (com abertura central voltada à arena!)
    const addFenceSegment = (x1, z1, x2, z2) => {
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const count = Math.max(2, Math.round(len / 2.2) + 1);
      for (let k = 0; k < count; k++) {
        const t = k / (count - 1);
        const post = new THREE.Mesh(geos.fencePost, mats.woodFence);
        post.position.set(x1 + dx * t, 0.62, z1 + dz * t);
        post.castShadow = true;
        post.receiveShadow = true;
        g.add(post);
      }
      const ang = -Math.atan2(dz, dx);
      [0.45, 0.85].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.18, 0.14), mats.woodFence);
        rail.position.set((x1 + x2) * 0.5, ry, (z1 + z2) * 0.5);
        rail.rotation.y = ang;
        rail.castShadow = true;
        g.add(rail);
      });
    };

    const leftX = wCenter.x - wHalfW * 0.98;
    const rightX = wCenter.x + wHalfW * 0.96;
    const topZ = wCenter.z - wHalfD * 0.94;
    const botZ = wCenter.z + wHalfD * 0.96;

    // Borda oeste completa (separa o hub do campo)
    addFenceSegment(leftX, topZ + 0.6, leftX, botZ - 0.6);
    // Borda sul com abertura central larga para o Treinador "olhar" a hunt
    addFenceSegment(leftX + 0.4, botZ, wCenter.x - 3.0, botZ);
    addFenceSegment(wCenter.x + 3.0, botZ, rightX - 0.5, botZ);

    // 2 Postes com lanterna quente na abertura sul (estilo praça de Folhaverde.png!)
    [-2.9, 2.9].forEach((ox) => {
      const lx = wCenter.x + ox;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.55, 6), mats.lanternFrame);
      pole.position.set(lx, 0.82, botZ);
      pole.castShadow = true;
      g.add(pole);

      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), mats.lanternGlow);
      lamp.position.set(lx, 1.72, botZ);
      g.add(lamp);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.35, 6), mats.lanternFrame);
      cap.position.set(lx, 2.02, botZ);
      cap.castShadow = true;
      g.add(cap);
    });

    // Mini Barraca/Toldo de Campo (estilo barraca de Folhaverde.png) encostada no cantinho extremo superior direito
    // (mantém >85% do piso completamente livre para o Treinador andar!)
    const tentX = rightX - 2.3;
    const tentZ = topZ + 1.85;
    const tentGroup = new THREE.Group();
    tentGroup.position.set(tentX, 0.14, tentZ);

    // 4 estacas de madeira
    [[-1.6, -1.0], [1.6, -1.0], [-1.6, 1.0], [1.6, 1.0]].forEach(([px, pz]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.65, 5), mats.woodFence);
      st.position.set(px, 0.82, pz);
      st.castShadow = true;
      tentGroup.add(st);
    });
    // Lona listrada (estilo toldo da barraca em Folhaverde.png, nas cores BUG verde/creme!)
    const stripes = 5;
    const stripeW = 3.6 / stripes;
    for (let s = 0; s < stripes; s++) {
      const sl = new THREE.Mesh(
        new THREE.BoxGeometry(stripeW * 0.98, 0.18, 2.45),
        s % 2 === 0 ? mats.campA : mats.campB
      );
      sl.position.set(-1.8 + stripeW * (s + 0.5), 1.72, 0);
      sl.rotation.x = 0.14;
      sl.castShadow = true;
      tentGroup.add(sl);
    }
    // Caixinha de suprimentos + esfera decorativa estilo Poké-gear (100% geométrica) sob o toldo
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.72, 0.85), mats.woodFence);
    crate.position.set(0.65, 0.38, -0.15);
    crate.castShadow = true;
    tentGroup.add(crate);

    // Pote de mel dourado (temática BUG!) ao lado da caixa
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.58, 7), mats.honeyBright);
    pot.position.set(-0.55, 0.32, 0.05);
    pot.castShadow = true;
    tentGroup.add(pot);
    const potLid = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 7), mats.woodCut);
    potLid.position.set(-0.55, 0.64, 0.05);
    tentGroup.add(potLid);

    // Rede de Caçador de Insetos (Bug-Catcher Net — assinatura Pokémon BUG!) encostada ao lado do toldo
    const netGroup = new THREE.Group();
    netGroup.position.set(-1.95, 0.45, -0.35);
    netGroup.rotation.z = 0.42;
    netGroup.rotation.y = 0.35;
    const netPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.35, 5), mats.woodCut);
    netPole.position.y = 0.75;
    netPole.castShadow = true;
    netGroup.add(netPole);
    const netRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 6, 12), mats.woodFence);
    netRing.position.set(0, 2.15, 0);
    netGroup.add(netRing);
    const netBag = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.95, 8), mats.silk);
    netBag.position.set(0, 2.15, -0.45);
    netBag.rotation.x = -Math.PI / 2;
    netBag.castShadow = true;
    netGroup.add(netBag);
    tentGroup.add(netGroup);

    g.add(tentGroup);

    // Pequeno tapetinho-emblema circular (estilo Poké-bússola minimalista, plano no chão, caminhável!)
    const badgeX = leftX + 2.35;
    const badgeZ = topZ + 2.2;
    const bRed = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.98, 0.03, 16, 1, false, 0, Math.PI), mats.pokeballRed);
    bRed.position.set(badgeX, 0.19, badgeZ);
    bRed.rotation.y = Math.PI / 2;
    g.add(bRed);
    const bWhite = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.98, 0.03, 16, 1, false, Math.PI, Math.PI), mats.pokeballWhite);
    bWhite.position.set(badgeX, 0.19, badgeZ);
    bWhite.rotation.y = Math.PI / 2;
    g.add(bWhite);
    const bBand = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.036, 0.18), mats.pokeballBand);
    bBand.position.set(badgeX, 0.195, badgeZ);
    g.add(bBand);
    const bCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.044, 12), mats.pokeballWhite);
    bCenter.position.set(badgeX, 0.2, badgeZ);
    g.add(bCenter);

    // No Expert: cantoneiras de pedra chanfrada e iluminação quente de posto avançado ao entardecer!
    if (isExpert) {
      const pillarGeo = new THREE.CylinderGeometry(0.55, 0.68, 1.35, 6);
      [[leftX, topZ], [leftX, botZ], [rightX, botZ]].forEach(([px, pz]) => {
        const st = new THREE.Mesh(pillarGeo, mats.rock);
        st.position.set(px, 0.68, pz);
        st.castShadow = true;
        st.receiveShadow = true;
        g.add(st);
      });
      const deckLight = new THREE.PointLight(0xffbe55, 18, 22, 1.6);
      deckLight.position.set(wCenter.x, 3.6, botZ - 1.0);
      g.add(deckLight);
    }

    groups.Props.add(g);
  }

  buildTrainerHubTFT(mode === 'expert');

  // -------------------------------------------------------------------------
  // Sistema de Clearance 2D + 3D (protege VAGAS, ESTRADAS, ENTRADAS e ZONA TFT!)
  // -------------------------------------------------------------------------
  const allSlots = [
    ...hunt.lane.map(([x, y]) => ({ x, y, type: 'lane' })),
    ...hunt.front.map(([x, y]) => ({ x, y, type: 'front' })),
    ...hunt.rear.map(([x, y]) => ({ x, y, type: 'rear' })),
  ];

  const placedObjects = [];
  const isClear = (px, py, baseRpx, heightWorld, opts = {}) => {
    const minRoad = opts.minRoad ?? (46 + baseRpx + 10);
    if (distToRoadsPx(px, py) < minRoad) return false;

    // Protege 100% da Zona do Treinador (TFT) no canto superior direito!
    const topShiftPx = heightWorld * 10.4;
    const canopyTopY = py - topShiftPx;
    const canopyHalfW = baseRpx * (opts.canopyFactor ?? 1.05);

    const tftPad = 24;
    if (
      px + canopyHalfW > TFT_TRAINER_ZONE.x - tftPad &&
      px - canopyHalfW < TFT_TRAINER_ZONE.x + TFT_TRAINER_ZONE.w + tftPad &&
      py + baseRpx > TFT_TRAINER_ZONE.y - tftPad &&
      canopyTopY - canopyHalfW * 0.5 < TFT_TRAINER_ZONE.y + TFT_TRAINER_ZONE.h + tftPad
    ) {
      return false;
    }

    // Protege entradas e saídas
    for (const pts of sampledPaths) {
      const start = pts[0], end = pts[pts.length - 1];
      if (px < 130 && Math.abs(py - start.y) < 100 + heightWorld * 13) return false;
      if (px > CANVAS_W - 130 && Math.abs(py - end.y) < 100 + heightWorld * 13) return false;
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

  // -------------------------------------------------------------------------
  // Fábricas de Assets Pokémon + BUG
  // -------------------------------------------------------------------------
  let animIndex = 0;

  function addPineTree(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    const trunk = new THREE.Mesh(geos.trunkCyl, mats.trunk);
    trunk.position.y = 0.75; trunk.castShadow = true; trunk.receiveShadow = true; g.add(trunk);
    const bot = new THREE.Mesh(geos.pineBot, mats.pines[2]);
    bot.position.y = 1.85; bot.castShadow = true; bot.receiveShadow = true; g.add(bot);
    const mid = new THREE.Mesh(geos.pineMid, mats.pines[1]);
    mid.position.y = 2.95; mid.rotation.y = 0.5; mid.castShadow = true; mid.receiveShadow = true; g.add(mid);
    const top = new THREE.Mesh(geos.pineTop, mats.pines[0]);
    top.position.y = 4.05; top.rotation.y = 1.0; top.castShadow = true; top.receiveShadow = true; g.add(top);

    g.name = `Pine_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
    return g;
  }

  // Árvore BUG de copa larga com Casulos (Verde-Folha ou Dourado) ou Colmeiazinha pendurada!
  function addBroadBugTree(px, py, scale = 1.0, bugOrnament = 'cocoon') {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    const trunk = new THREE.Mesh(geos.trunkCyl, mats.trunk);
    trunk.position.y = 1.05; trunk.scale.set(1.18, 1.35, 1.18);
    trunk.castShadow = true; trunk.receiveShadow = true; g.add(trunk);

    const crown = new THREE.Group();
    crown.position.y = 2.75;
    const cMain = new THREE.Mesh(geos.canopyPuff, mats.canopies[0]);
    cMain.scale.set(1.2, 0.94, 1.14); cMain.castShadow = true; cMain.receiveShadow = true; crown.add(cMain);
    const cSide1 = new THREE.Mesh(geos.canopyPuff, mats.canopies[1]);
    cSide1.position.set(0.96, -0.2, 0.42); cSide1.scale.set(0.84, 0.74, 0.84); cSide1.castShadow = true; crown.add(cSide1);
    const cSide2 = new THREE.Mesh(geos.canopyPuff, mats.canopies[2]);
    cSide2.position.set(-0.88, -0.15, -0.45); cSide2.scale.set(0.88, 0.78, 0.85); cSide2.castShadow = true; crown.add(cSide2);
    g.add(crown);

    if (bugOrnament === 'cocoon' || bugOrnament === 'hive') {
      const worldCoc = new THREE.Group();
      worldCoc.name = `sway_cocoon_${animIndex++}`;
      const sideSign = rng() > 0.5 ? 1 : -1;
      worldCoc.position.set(w.x + sideSign * 1.48 * scale, 2.35 * scale, w.z + 0.96 * scale);
      worldCoc.scale.setScalar(scale * 1.2);

      const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.65, 4), mats.silk);
      thread.position.y = 0.28;
      worldCoc.add(thread);

      if (bugOrnament === 'hive') {
        // Colmeia pendurada em 3 anéis dourados + buraco de entrada
        [[-0.1, 0.42], [-0.36, 0.56], [-0.62, 0.46], [-0.84, 0.28]].forEach(([oy, rad]) => {
          const ring = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.96, 0.26, 7), mats.honeyBright);
          ring.position.y = oy;
          ring.castShadow = true;
          worldCoc.add(ring);
        });
        const hole = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), mats.honeyCell);
        hole.position.set(0, -0.42, 0.48);
        worldCoc.add(hole);
      } else {
        // Casulo de seda (alterna entre Casulo Verde-Folha e Casulo Dourado-Âmbar!)
        const isLeaf = rng() > 0.45;
        const body = new THREE.Mesh(geos.cocoonBody, isLeaf ? mats.cocoonLeaf : mats.cocoonGold);
        body.scale.set(1.08, 1.72, 1.08);
        body.position.y = -0.35;
        body.castShadow = true;
        worldCoc.add(body);
        const cap = new THREE.Mesh(geos.cocoonBody, isLeaf ? mats.cocoonTip : mats.honeyDeep);
        cap.scale.set(0.76, 0.52, 0.76);
        cap.position.y = 0.14;
        worldCoc.add(cap);
      }
      groups.Animated.add(worldCoc);
    }

    const isPeripheral = px < 220 || px > CANVAS_W - 220 || py < 140 || py > CANVAS_H - 140;
    if (isPeripheral) { g.name = `sway_canopy_${animIndex++}`; groups.Animated.add(g); }
    else { g.name = `BroadTree_${placedObjects.length}`; groups.Vegetation.add(g); }
    placedObjects.push({ x: px, y: py, r: 28 * scale });
    return g;
  }

  // MATO ALTO POKÉMON (Tall Grass Patch — assinatura instantânea!)
  function addPokemonTallGrass(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.scale.setScalar(scale);

    // Base escura discreta de folha sob o mato alto
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.6, 0.06, 8), mats.grassDeep);
    base.position.y = 0.03;
    base.receiveShadow = true;
    g.add(base);

    // 11 lâminas espessas em 2 tons de verde-esmeralda (parece grama alta de rota Pokémon!)
    for (let k = 0; k < 11; k++) {
      const ang = (k / 11) * Math.PI * 2 + (rng() - 0.5) * 0.4;
      const dist = k < 3 ? 0.35 : 0.92 + rng() * 0.35;
      const blade = new THREE.Mesh(geos.grassBlade, k % 2 === 0 ? mats.tallGrassA : mats.tallGrassB);
      const bh = 0.85 + rng() * 0.5;
      blade.position.set(Math.cos(ang) * dist, 0.48 * bh, Math.sin(ang) * dist);
      blade.scale.set(1.0, bh, 0.55);
      blade.rotation.y = -ang;
      blade.rotation.z = (rng() - 0.5) * 0.38;
      blade.rotation.x = 0.16 + rng() * 0.18;
      blade.castShadow = true;
      g.add(blade);
    }

    g.name = `sway_tallgrass_${animIndex++}`;
    groups.Animated.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // AGLOMERADO DE FAVOS HEXAGONAIS DE COLMEIA (Assinatura BUG!)
  function addHexHiveCluster(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    const cells = [
      [0, 0, 1.55, mats.honeyBright],
      [0.98, 0.0, 1.15, mats.honeyDeep],
      [-0.49, 0.85, 1.28, mats.honeyBright],
      [-0.49, -0.85, 0.92, mats.honeyDeep],
      [0.49, 0.85, 0.82, mats.honeyBright],
      [0.49, -0.85, 1.05, mats.honeyBright],
    ];
    cells.forEach(([ox, oz, h, material]) => {
      const col = new THREE.Mesh(geos.hexPillar, material);
      col.position.set(ox, h * 0.5, oz);
      col.scale.set(1, h, 1);
      col.castShadow = true;
      col.receiveShadow = true;
      g.add(col);

      // Cavidade escura do favo no topo
      const hole = new THREE.Mesh(geos.hexHole, mats.honeyCell);
      hole.position.set(ox, h + 0.01, oz);
      g.add(hole);
    });

    // Poça brilhante de mel escorrendo no pé da colmeia
    const puddle = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.85, 0.05, 10), mats.honeyBright);
    puddle.position.set(0.15, 0.025, 0.15);
    puddle.receiveShadow = true;
    g.add(puddle);

    g.name = `HexHive_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 26 * scale });
  }

  // FLORES GIGANTES DE PÓLEN / NÉCTAR (Bioma BUG!)
  function addGiantPollenFlower(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    const petalMat = mats.flowers[Math.floor(rng() * mats.flowers.length)];
    // Folhas verdes na base
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2;
      const lf = new THREE.Mesh(geos.bigLeaf, mats.canopies[0]);
      lf.position.set(Math.cos(a) * 0.62, 0.16, Math.sin(a) * 0.62);
      lf.rotation.x = Math.PI / 2 - 0.18;
      lf.rotation.z = -a - Math.PI / 2;
      lf.scale.set(0.65, 0.65, 0.35);
      lf.castShadow = true;
      g.add(lf);
    }
    // Haste curta
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.72, 5), mats.tallGrassA);
    stem.position.y = 0.36;
    g.add(stem);

    // Cabeça da flor (5 pétalas + miolo dourado de pólen)
    const head = new THREE.Group();
    head.position.y = 0.78;
    head.rotation.x = 0.22;
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const pt = new THREE.Mesh(geos.petal, petalMat);
      pt.position.set(Math.cos(a) * 0.48, 0.02, Math.sin(a) * 0.48);
      pt.rotation.z = -Math.cos(a) * 1.35;
      pt.rotation.x = Math.sin(a) * 1.35;
      pt.scale.set(0.92, 0.85, 0.42);
      pt.castShadow = true;
      head.add(pt);
    }
    const core = new THREE.Mesh(geos.flowerCore, mats.honeyBright);
    core.position.y = 0.14;
    core.scale.set(1.05, 0.65, 1.05);
    head.add(core);
    g.add(head);

    g.name = `PollenFlower_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 18 * scale });
  }

  // TEIA DE SEDA GEOMÉTRICA (entre dois galhos/postes naturais nas bordas!)
  function addSilkWeb(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    // 2 galhos de apoio
    [-1.4, 1.4].forEach((sx) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 2.2, 5), mats.barkDark);
      post.position.set(sx, 1.05, 0);
      post.rotation.z = sx > 0 ? -0.12 : 0.12;
      post.castShadow = true;
      g.add(post);
    });

    // Fios radiais + anéis da teia de seda
    const webCenterY = 1.18;
    for (let r = 0; r < 6; r++) {
      const ang = (r / 6) * Math.PI;
      const spoke = new THREE.Mesh(geos.silkRod, mats.silk);
      spoke.position.set(0, webCenterY, 0);
      spoke.scale.set(1, 2.55, 1);
      spoke.rotation.z = ang;
      g.add(spoke);
    }
    [0.45, 0.85, 1.2].forEach((rad) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.03, 4, 6), mats.silk);
      ring.position.set(0, webCenterY, 0);
      g.add(ring);
    });

    g.name = `SilkWeb_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // PLAQUINHA DE ROTA KANTO + CERQUINHA POKÉMON (perto da entrada esquerda!)
  function addKantoRouteSign(px, py, rotY = 0.25) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rotY;

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.24), mats.woodFence);
    post.position.y = 0.72; post.castShadow = true; g.add(post);

    const board = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.88, 0.18), mats.woodCut);
    board.position.set(0, 1.42, 0.06);
    board.castShadow = true;
    g.add(board);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.98, 0.12), mats.woodFence);
    frame.position.set(0, 1.42, 0);
    g.add(frame);

    // Linhas simbólicas pintadas (sem texto legível/HUD!)
    [-0.14, 0.14].forEach((ly) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.09, 0.04), mats.barkDark);
      bar.position.set(0, 1.42 + ly, 0.16);
      g.add(bar);
    });

    g.name = `RouteSign_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 20 });
  }

  function addFolhaBushCluster(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    [[0, 0.42, 0, 1.0, 0], [0.72, 0.32, 0.35, 0.76, 1], [-0.64, 0.3, 0.42, 0.72, 0]].forEach(([ox, oy, oz, s, mi]) => {
      const m = new THREE.Mesh(geos.bushSphere, mats.bushes[mi]);
      m.position.set(ox, oy, oz); m.scale.set(s, s * 0.84, s); m.castShadow = true; m.receiveShadow = true; g.add(m);
      if (rng() > 0.25) {
        const bud = new THREE.Mesh(geos.budSphere, mats.buds[rng() > 0.5 ? 0 : 1]);
        bud.position.set(ox + (rng() - 0.5) * 0.22, oy + 0.52 * s, oz + (rng() - 0.5) * 0.22);
        g.add(bud);
      }
    });

    g.name = `Bush_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  function addMushroomCluster(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    const capMat = mats.mushCaps[Math.floor(rng() * mats.mushCaps.length)];
    [[0, 0, 1.08], [0.68, 0.3, 0.74], [-0.52, 0.44, 0.6]].forEach(([ox, oz, s]) => {
      const stem = new THREE.Mesh(geos.mushStem, mats.mushStem);
      stem.position.set(ox, 0.34 * s, oz); stem.scale.setScalar(s); stem.castShadow = true; g.add(stem);
      const cap = new THREE.Mesh(geos.mushCap, capMat);
      cap.position.set(ox, 0.62 * s, oz); cap.scale.set(s * 1.12, s * 0.9, s * 1.12); cap.castShadow = true; cap.receiveShadow = true; g.add(cap);
      for (let k = 0; k < 3; k++) {
        const ang = (k / 3) * Math.PI * 2 + ox;
        const spot = new THREE.Mesh(geos.mushSpot, mats.mushStem);
        spot.position.set(ox + Math.cos(ang) * 0.35 * s, 0.95 * s, oz + Math.sin(ang) * 0.35 * s);
        spot.scale.setScalar(s); g.add(spot);
      }
    });

    g.name = `Mushrooms_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 19 * scale });
  }

  function addFallenLog(px, py, rotY, scale = 1.0, withCocoon = true) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const log = new THREE.Mesh(geos.logCyl, mats.barkDark);
    log.rotation.z = Math.PI / 2; log.position.y = 0.42; log.castShadow = true; log.receiveShadow = true; g.add(log);
    [-1.81, 1.81].forEach((side) => {
      const cap = new THREE.Mesh(geos.logCap, mats.woodCut);
      cap.position.set(side, 0.42, 0); cap.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; g.add(cap);
    });
    const moss = new THREE.Mesh(geos.bushSphere, mats.bushes[0]);
    moss.position.set(-0.45, 0.78, 0.1); moss.scale.set(0.68, 0.34, 0.54); g.add(moss);

    if (withCocoon) {
      // Casulo repousando no tronco musgoso!
      const coc = new THREE.Mesh(geos.cocoonBody, mats.cocoonLeaf);
      coc.position.set(0.75, 0.94, 0.05);
      coc.scale.set(0.75, 1.15, 0.75);
      coc.rotation.z = -0.35;
      coc.castShadow = true;
      g.add(coc);
    }

    g.name = `FallenLog_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 28 * scale });
  }

  // MARCO VISUAL INICIANTE: ÁRVORE DE MEL (Honey Tree estilo Pokémon!)
  function addHoneyTreeLandmark(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.scale.setScalar(1.22);

    // Base de raízes + poça de mel dourado
    const puddle = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.5, 0.06, 12), mats.honeyBright);
    puddle.position.set(0.25, 0.03, 0.4);
    puddle.receiveShadow = true;
    g.add(puddle);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.48, 2.55, 8), mats.trunk);
    trunk.position.y = 1.25; trunk.castShadow = true; trunk.receiveShadow = true; g.add(trunk);

    // 3 faixas de mel dourado escorrendo pelo tronco!
    [0.2, 0.8, -0.55].forEach((ang, idx) => {
      const drip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.55 - idx * 0.2, 0.22), mats.honeyBright);
      drip.position.set(Math.sin(ang) * 1.12, 1.0 + idx * 0.15, Math.cos(ang) * 1.12);
      drip.rotation.y = ang;
      g.add(drip);
    });

    // Copa dourado-verde vibrante (árvore especial de Mel!)
    const c1 = new THREE.Mesh(geos.canopyPuff, mats.canopies[2]);
    c1.position.set(0, 3.45, 0); c1.scale.set(1.55, 1.12, 1.45); c1.castShadow = true; g.add(c1);
    const c2 = new THREE.Mesh(geos.canopyPuff, mats.honeyBright);
    c2.position.set(1.18, 2.95, 0.65); c2.scale.set(0.75, 0.62, 0.75); c2.castShadow = true; g.add(c2);
    const c3 = new THREE.Mesh(geos.canopyPuff, mats.canopies[0]);
    c3.position.set(-1.15, 3.05, -0.35); c3.scale.set(1.05, 0.85, 1.0); c3.castShadow = true; g.add(c3);

    // Grande colmeia dourada pendurada (animada!)
    const hive = new THREE.Group();
    hive.name = 'sway_cocoon_honeytree';
    hive.position.set(w.x + 1.95, 2.55, w.z + 1.2);
    hive.scale.setScalar(1.35);
    [[-0.1, 0.42], [-0.36, 0.58], [-0.64, 0.48], [-0.88, 0.3]].forEach(([oy, rad]) => {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.96, 0.27, 7), mats.honeyBright);
      ring.position.y = oy; ring.castShadow = true; hive.add(ring);
    });
    const hole = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), mats.honeyCell);
    hole.position.set(0, -0.44, 0.5);
    hive.add(hole);
    groups.Animated.add(hive);

    g.name = 'Landmark_HoneyTree';
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 52 });
  }

  // MARCO VISUAL EXPERT: TOCO-COLMEIA ANCESTRAL (6 raízes + favos hexagonais + broto!)
  function addAncestralHiveLandmark(px, py) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.scale.setScalar(1.16);

    const body = new THREE.Mesh(geos.stumpBody, mats.barkDark);
    body.position.y = 0.78; body.castShadow = true; body.receiveShadow = true; g.add(body);
    const top = new THREE.Mesh(geos.stumpTop, mats.woodCut);
    top.position.y = 1.62; top.receiveShadow = true; g.add(top);

    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2 + 0.25;
      const leg = new THREE.Mesh(geos.rootLeg, mats.barkDark);
      leg.position.set(Math.cos(ang) * 1.55, 0.24, Math.sin(ang) * 1.55);
      leg.rotation.y = -ang + Math.PI / 2; leg.rotation.x = 0.24;
      leg.castShadow = true; leg.receiveShadow = true; g.add(leg);
    }

    // Favos hexagonais dourados incrustados ao redor do toco ancestral!
    [[0.7, 0.8, 1.35], [1.35, 0.35, 0.98], [-0.8, 0.78, 1.15]].forEach(([ox, oz, h]) => {
      const hex = new THREE.Mesh(geos.hexPillar, mats.honeyBright);
      hex.position.set(ox, h * 0.5 + 0.1, oz);
      hex.scale.set(0.85, h, 0.85);
      hex.castShadow = true;
      g.add(hex);
      const hole = new THREE.Mesh(geos.hexHole, mats.honeyCell);
      hole.position.set(ox, h + 0.11, oz);
      hole.scale.setScalar(0.85);
      g.add(hole);
    });

    // Muda verde brotando do centro (animada!)
    const sprout = new THREE.Group();
    sprout.name = 'sprout_landmark';
    sprout.position.set(w.x, 1.92, w.z);
    sprout.scale.setScalar(1.18);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.95, 5), mats.sprout);
    stem.position.y = 0.45; sprout.add(stem);
    for (let l = 0; l < 3; l++) {
      const ang = (l / 3) * Math.PI * 2;
      const leaf = new THREE.Mesh(geos.sproutLeaf, mats.sprout);
      leaf.position.set(Math.cos(ang) * 0.36, 0.92, Math.sin(ang) * 0.36);
      leaf.rotation.z = -Math.cos(ang) * 0.9; leaf.rotation.x = Math.sin(ang) * 0.9;
      leaf.scale.set(0.95, 1.05, 0.45); leaf.castShadow = true; sprout.add(leaf);
    }
    groups.Animated.add(sprout);

    g.name = 'Landmark_AncestralHive';
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 46 });
  }

  // =========================================================================
  // BIBLIOTECA VARIADA DE OBJETOS 3D BUG (ZERO REPETIÇÃO!)
  // =========================================================================

  // 1) FORMIGUEIRO / CUPINZEIRO ESCULPIDO (Anthill / Termite Spire)
  function addTermiteMound(px, py, scale = 1.0, tall = false) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    const tiers = tall
      ? [[0, 1.38, 1.05, 0.7, mats.terracotta], [0.68, 1.02, 0.72, 0.72, mats.terracottaDark], [1.34, 0.72, 0.44, 0.72, mats.terracotta], [1.96, 0.44, 0.18, 0.65, mats.terracottaDark]]
      : [[0, 1.32, 0.85, 0.65, mats.terracotta], [0.58, 0.86, 0.42, 0.62, mats.terracottaDark], [1.1, 0.42, 0.18, 0.42, mats.terracotta]];

    tiers.forEach(([by, rb, rt, h, material], idx) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 7), material);
      m.position.set(idx % 2 ? 0.08 : -0.05, by + h * 0.5, idx % 2 ? -0.06 : 0.05);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    });
    // Túnel escuro na base e cratera no topo
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.45, 6), mats.tunnelDark);
    arch.rotation.x = Math.PI / 2;
    arch.position.set(0, 0.34, 1.05);
    g.add(arch);

    const crater = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 6), mats.tunnelDark);
    crater.position.y = tall ? 2.62 : 1.54;
    g.add(crater);

    g.name = `TermiteMound_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // 2) FOLHA GIGANTE MORDIDA POR LAGARTA + GOTAS DE ORVALHO
  function addGiantChewedLeaf(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    // Folha estilizada composta por lóbulos chanfrados (simula bordas mordidas por lagartas!)
    const lobes = [
      [0, 0.2, 0, 1.25, 0.12, 1.65],
      [-0.78, 0.22, -0.35, 0.72, 0.12, 0.78],
      [0.75, 0.22, 0.28, 0.68, 0.12, 0.85],
      [0.12, 0.24, -1.15, 0.62, 0.12, 0.72],
    ];
    lobes.forEach(([ox, oy, oz, sx, sy, sz]) => {
      const lb = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.86, 1, 7), mats.leafBright);
      lb.position.set(ox, oy, oz);
      lb.scale.set(sx, sy, sz);
      lb.rotation.z = 0.08;
      lb.castShadow = true; lb.receiveShadow = true;
      g.add(lb);
    });
    // Nervura central clara
    const vein = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 2.75), mats.leafVein);
    vein.position.set(0, 0.26, -0.15);
    g.add(vein);
    // 2 Gotinhas de orvalho brilhantes (azul-cristalino!)
    [[0.42, 0.38, 0.35, 0.24], [-0.35, 0.36, -0.45, 0.18]].forEach(([dx, dy, dz, dr]) => {
      const dew = new THREE.Mesh(new THREE.SphereGeometry(dr, 7, 5), mats.dewDrop);
      dew.position.set(dx, dy, dz);
      dew.scale.set(1.1, 0.7, 1.1);
      g.add(dew);
    });

    g.name = `ChewedLeaf_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 3) PLANTA-JARRO CARNÍVORA / NÉCTAR (Pitcher Plant — vibe Floresta Selvagem Pokémon!)
  function addPitcherPlant(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    // Folhas de base
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      const lf = new THREE.Mesh(geos.bigLeaf, mats.tallGrassA);
      lf.position.set(Math.cos(a) * 0.72, 0.22, Math.sin(a) * 0.72);
      lf.rotation.x = Math.PI / 2 - 0.25;
      lf.rotation.z = -a - Math.PI / 2;
      lf.scale.set(0.75, 0.7, 0.35);
      lf.castShadow = true;
      g.add(lf);
    }

    // Dois jarros inclinados (principal + menor)
    [[0, 0, 1.05, 0.14], [0.78, 0.32, 0.72, -0.22]].forEach(([ox, oz, s, tilt]) => {
      const cup = new THREE.Group();
      cup.position.set(ox, 0.15, oz);
      cup.rotation.z = tilt;
      cup.scale.setScalar(s);

      const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.34, 1.35, 7), mats.pitcherBody);
      belly.position.y = 0.68; belly.castShadow = true; cup.add(belly);

      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.14, 6, 8), mats.pitcherLip);
      lip.rotation.x = Math.PI / 2; lip.position.y = 1.36; lip.castShadow = true; cup.add(lip);

      const nectar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 7), mats.honeyBright);
      nectar.position.y = 1.3; cup.add(nectar);

      // Tampinha aberta inclinada da planta carnívora
      const lid = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.38, 6), mats.pitcherLip);
      lid.position.set(0, 1.72, -0.34);
      lid.rotation.x = -0.75;
      lid.castShadow = true;
      cup.add(lid);

      g.add(cup);
    });

    g.name = `PitcherPlant_${placedObjects.length}`;
    groups.Vegetation.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 4) CRISTAL DE ÂMBAR / RESINA FÓSSIL DE INSETOS
  function addAmberResinCrystal(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    // Base de pedra/casca escura
    const base = new THREE.Mesh(geos.rockBase, mats.barkDark);
    base.position.y = 0.28; base.scale.set(1.25, 0.5, 1.15); base.castShadow = true; base.receiveShadow = true; g.add(base);

    // 4 prismas de âmbar dourado-laranja brilhante inclinados em ângulos variados!
    [[0, 0, 1.75, 0.42, 0.12, 0.05], [0.68, 0.28, 1.25, 0.34, -0.28, 0.22], [-0.58, 0.34, 1.12, 0.32, 0.32, 0.25], [0.15, -0.62, 0.96, 0.28, -0.15, -0.35]].forEach(([ox, oz, h, r, rz, rx]) => {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), mats.amberCrystal);
      shard.position.set(ox, h * 0.48 + 0.15, oz);
      shard.rotation.set(rx, rng() * Math.PI, rz);
      shard.castShadow = true;
      g.add(shard);
    });

    g.name = `AmberResin_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 22 * scale });
  }

  // 5) NINHO DE CASULO GIGANTE ENVOLTO EM SEDA (ancorado em tripé de galhos!)
  function addGiantCocoonNest(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    // 3 galhos formando berço/tripé
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 2.0, 5), mats.barkDark);
      twig.position.set(Math.cos(a) * 0.72, 0.85, Math.sin(a) * 0.72);
      twig.rotation.z = Math.cos(a) * 0.38;
      twig.rotation.x = -Math.sin(a) * 0.38;
      twig.castShadow = true;
      g.add(twig);
    }

    // Grande casulo central envolto em anéis de seda branca!
    const core = new THREE.Mesh(geos.cocoonBody, mats.cocoonLeaf);
    core.position.y = 0.92; core.scale.set(1.55, 2.2, 1.45); core.rotation.z = 0.24; core.castShadow = true; g.add(core);

    [-0.35, 0.05, 0.42].forEach((oy) => {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.62 - Math.abs(oy) * 0.3, 0.075, 5, 8), mats.silk);
      wrap.position.set(0, 0.92 + oy, 0);
      wrap.rotation.x = Math.PI / 2 + 0.18;
      wrap.rotation.y = oy;
      g.add(wrap);
    });

    g.name = `GiantCocoonNest_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 23 * scale });
  }

  // 6) NINHO DE OVOS DE SEDA (Silk Egg Clutch sobre folhas largas)
  function addSilkEggClutch(px, py, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    const leafBed = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.45, 0.12, 8), mats.leafBright);
    leafBed.position.y = 0.08; leafBed.receiveShadow = true; g.add(leafBed);
    const silkBed = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.22, 8), mats.silk);
    silkBed.position.y = 0.18; silkBed.receiveShadow = true; g.add(silkBed);

    // 5 ovinhos perolados aninhados!
    [[0, 0.48, 0, 1.1], [0.46, 0.42, 0.24, 0.9], [-0.45, 0.42, 0.22, 0.92], [0.22, 0.4, -0.45, 0.85], [-0.28, 0.4, -0.42, 0.88]].forEach(([ox, oy, oz, s]) => {
      const egg = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), mats.eggPearl);
      egg.position.set(ox, oy, oz);
      egg.scale.set(s * 0.9, s * 1.25, s * 0.9);
      egg.castShadow = true;
      g.add(egg);
    });

    g.name = `SilkEggClutch_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 20 * scale });
  }

  // 7) TRONCO OCO INFESTADO DE BESOURO (Hollow Beetle Log com seiva brilhante!)
  function addHollowBeetleLog(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 3.8, 8), mats.barkDark);
    log.rotation.z = Math.PI / 2; log.position.y = 0.62; log.castShadow = true; log.receiveShadow = true; g.add(log);

    // Interior oco escuro nas duas pontas
    [-1.91, 1.91].forEach((side) => {
      const rim = new THREE.Mesh(new THREE.CircleGeometry(0.66, 8), mats.woodCut);
      rim.position.set(side, 0.62, 0); rim.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; g.add(rim);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.45, 8), mats.tunnelDark);
      hole.position.set(side + (side > 0 ? 0.02 : -0.02), 0.62, 0); hole.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; g.add(hole);
    });

    // Seiva âmbar escorrendo + orelhas-de-pau (fungos de casca!)
    const sap = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 0.06, 7), mats.amberCrystal);
    sap.position.set(0.3, 0.04, 0.68); g.add(sap);
    [[-0.8, 0.96, 0.42, 0.55], [-0.4, 0.82, 0.55, 0.42], [0.75, 1.08, -0.25, 0.48]].forEach(([fx, fy, fz, fs]) => {
      const shelf = new THREE.Mesh(new THREE.CylinderGeometry(fs, fs * 0.7, 0.14, 7), mats.mushCaps[1]);
      shelf.position.set(fx, fy, fz); shelf.castShadow = true; g.add(shelf);
    });

    g.name = `HollowBeetleLog_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 30 * scale });
  }

  // 8) COGUMELO GUARDA-CHUVA GIGANTE (Giant Parasol Toadstool)
  function addGiantParasolToadstool(px, py, capIdx = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rng() * Math.PI * 2;
    g.scale.setScalar(scale);

    const capMat = mats.mushCaps[capIdx % mats.mushCaps.length];
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 1.65, 7), mats.mushStem);
    stem.position.y = 0.82; stem.rotation.z = 0.1; stem.castShadow = true; g.add(stem);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(1.22, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
    cap.position.set(-0.08, 1.5, 0); cap.scale.set(1.15, 0.72, 1.15); cap.castShadow = true; cap.receiveShadow = true; g.add(cap);

    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 4), mats.mushStem);
      sp.position.set(-0.08 + Math.cos(a) * 0.72, 2.24, Math.sin(a) * 0.72);
      sp.scale.set(1.15, 0.55, 1.15); g.add(sp);
    }
    const topSp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 4), mats.mushStem);
    topSp.position.set(-0.08, 2.38, 0); topSp.scale.set(1.1, 0.45, 1.1); g.add(topSp);

    // Cogumelo filhote ao pé
    const miniS = new THREE.Mesh(geos.mushStem, mats.mushStem);
    miniS.position.set(0.92, 0.28, 0.45); miniS.scale.setScalar(0.8); g.add(miniS);
    const miniC = new THREE.Mesh(geos.mushCap, capMat);
    miniC.position.set(0.92, 0.54, 0.45); miniC.scale.setScalar(0.82); miniC.castShadow = true; g.add(miniC);

    g.name = `GiantToadstool_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // 9) MURETA DE RAÍZES ANCESTRAIS RETORCIDAS (Gnarled Root Ridge)
  function addGnarledRootRidge(px, py, rotY = 0, scale = 1.0) {
    const w = pxToWorld(px, py);
    const g = new THREE.Group();
    g.position.set(w.x, 0, w.z);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    // 2 arcos de raízes grossas emergindo da terra + gotinhas de âmbar
    [[-0.6, 0, 0.85, 0.2], [0.55, 0.2, 0.68, -0.35]].forEach(([ox, oz, rad, ry]) => {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.24, 6, 9, Math.PI), mats.barkDark);
      arch.position.set(ox, 0.1, oz); arch.rotation.y = ry; arch.castShadow = true; arch.receiveShadow = true; g.add(arch);
    });
    const moss = new THREE.Mesh(geos.bushSphere, mats.bushes[0]);
    moss.position.set(0, 0.42, 0.15); moss.scale.set(0.85, 0.45, 0.65); g.add(moss);
    const amber = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mats.amberCrystal);
    amber.position.set(0.45, 0.52, 0.45); g.add(amber);

    g.name = `GnarledRoots_${placedObjects.length}`;
    groups.Props.add(g);
    placedObjects.push({ x: px, y: py, r: 24 * scale });
  }

  // -------------------------------------------------------------------------
  // 4) COMPOSIÇÃO AUTORAL POR HUNT (Cada bolso tem uma micro-história BUG única!)
  // -------------------------------------------------------------------------
  if (mode === 'iniciante') {
    // --- INICIANTE: Bosque do Mel & Casulos ---
    // Marco principal: Árvore de Mel!
    addHoneyTreeLandmark(theme.landmarkPx.x, theme.landmarkPx.y);

    // Plaquinhas de Rota Kanto
    if (isClear(1265, 155, 14, 1.5)) addKantoRouteSign(1265, 155, -0.2);
    if (isClear(495, 140, 14, 1.5)) addKantoRouteSign(495, 140, 0.15);

    // Apenas 1 Colmeia Hexagonal especial (canto sul-leste) — zero repetição!
    if (isClear(1315, 795, 22, 1.6)) addHexHiveCluster(1315, 795, 1.0);

    // Formigueiros acolhedores de barro (norte e oeste)
    if (isClear(1175, 118, 22, 1.7)) addTermiteMound(1175, 118, 0.92, false);
    if (isClear(318, 795, 22, 1.7)) addTermiteMound(318, 795, 0.96, false);

    // Folhas Gigantes Mordidas com Orvalho (assinatura de lagarta em clareiras abertas!)
    [[645, 428, 0.35, 1.05], [820, 432, -0.5, 0.95], [275, 695, 0.8, 1.0], [1295, 355, -0.25, 0.98], [1565, 355, 0.4, 0.92]].forEach(([x, y, r, s]) => {
      if (isClear(x, y, 18, 0.7)) addGiantChewedLeaf(x, y, r, s);
    });

    // Ninhos de Casulo Gigante envolto em seda & Ninhos de Ovos perolados
    if (isClear(118, 560, 22, 1.8)) addGiantCocoonNest(118, 560, 1.0);
    if (isClear(1035, 815, 20, 1.1)) addSilkEggClutch(1035, 815, 1.05);
    if (isClear(615, 232, 20, 1.1)) addSilkEggClutch(615, 232, 0.95);

    // Tronco Oco Infestado de Besouro (sul) & Cogumelo Guarda-Chuva Gigante (sudeste e norte)
    if (isClear(385, 845, 28, 1.4)) addHollowBeetleLog(385, 845, 0.22, 0.96);
    if (isClear(1555, 760, 28, 1.4)) addHollowBeetleLog(1555, 760, -0.35, 0.92);
    if (isClear(1185, 815, 22, 2.0)) addGiantParasolToadstool(1185, 815, 0, 1.0);
    if (isClear(845, 238, 22, 2.0)) addGiantParasolToadstool(845, 238, 1, 0.88);

    // 1 Planta-Jarro simpática e 1 Cristal de Âmbar perto da Árvore de Mel
    if (isClear(1385, 815, 20, 1.6)) addPitcherPlant(1385, 815, 0.95);
    if (isClear(282, 855, 20, 1.6)) addAmberResinCrystal(282, 855, 0.92);

    // Teias de seda nas bordas
    [[555, 72, 0.15, 0.95], [72, 595, 1.35, 0.9]].forEach(([x, y, r, s]) => {
      if (isClear(x, y, 20, 2.0)) addSilkWeb(x, y, r, s);
    });

    // Mato Alto Pokémon nas bordas seguras
    const tallGrassSpots = [
      [180, 62, 1.0], [345, 68, 0.92], [655, 72, 1.02], [860, 66, 0.95], [1085, 82, 0.9],
      [75, 395, 0.95], [75, 488, 0.9], [1605, 705, 1.0], [485, 868, 0.98], [1465, 872, 0.96],
    ];
    for (const [x, y, s] of tallGrassSpots) {
      if (isClear(x, y, 20 * s, 1.2 * s)) addPokemonTallGrass(x, y, s);
    }

    // Flores gigantes de pólen (em pares acolhedores)
    [[112, 665, 1.0], [565, 255, 0.92], [900, 255, 0.92], [1280, 710, 1.0], [1585, 655, 0.95]].forEach(([x, y, s]) => {
      if (isClear(x, y, 16, 1.0)) addGiantPollenFlower(x, y, s);
    });

    // Árvores de copa larga com casulos e colmeias nas bordas (fora da Zona TFT!)
    const bugTrees = [
      [105, 55, 1.05, 'hive'], [495, 62, 1.06, 'cocoon'], [775, 55, 1.02, 'cocoon'],
      [1025, 64, 1.04, 'hive'], [1235, 72, 1.0, 'cocoon'],
      [68, 445, 0.94, 'cocoon'], [1620, 815, 1.02, 'hive'], [545, 885, 0.96, 'cocoon'],
    ];
    for (const [x, y, s, orn] of bugTrees) {
      if (isClear(x, y, 26 * s, 3.9 * s)) addBroadBugTree(x, y, s, orn);
    }

    const pines = [
      [255, 48, 0.94], [415, 48, 0.86], [610, 48, 0.92], [935, 48, 0.94], [1155, 52, 0.88],
      [58, 865, 0.96], [115, 875, 1.04], [210, 888, 0.88], [1535, 888, 0.84],
      [1605, 865, 0.94], [1632, 745, 0.92], [1632, 415, 0.84],
    ];
    for (const [x, y, s] of pines) {
      if (isClear(x, y, 22 * s, 4.3 * s)) addPineTree(x, y, s);
    }
  } else {
    // --- EXPERT: Santuário da Colmeia Ancestral ---
    // ZERO repetição: cada bolso entre as 3 trilhas tem um micro-ecossistema BUG distinto!

    // Marco principal: Toco-Colmeia Ancestral!
    addAncestralHiveLandmark(theme.landmarkPx.x, theme.landmarkPx.y);

    // Plaquinhas de Rota Kanto
    if (isClear(1262, 232, 14, 1.5)) addKantoRouteSign(1262, 232, -0.2);
    if (isClear(335, 255, 14, 1.5)) addKantoRouteSign(335, 255, 0.12);

    // === FAIXA NORTE-CENTRO (esquerda → direita: Cupinzeiro → Planta Carnívora → 1 Colmeia → Tronco Oco → Âmbar → Cupinzeiro Leste) ===
    if (isClear(102, 308, 18, 1.9)) addTermiteMound(102, 308, 0.96, true);
    if (isClear(365, 312, 21, 1.6)) addPitcherPlant(365, 312, 1.08);
    if (isClear(690, 314, 24, 1.8)) addHexHiveCluster(690, 314, 1.18);
    if (isClear(845, 316, 26, 1.4)) addHollowBeetleLog(845, 316, -0.18, 0.96);
    if (isClear(1145, 395, 21, 1.8)) addAmberResinCrystal(1145, 395, 1.12);
    if (isClear(1425, 472, 20, 1.9)) addTermiteMound(1425, 472, 1.06, true);
    if (isClear(1612, 472, 18, 1.8)) addGiantCocoonNest(1612, 472, 0.96);

    // === FAIXA CENTRO-SUL (esquerda → direita: Casulo Gigante → Cogumelo Bioluminescente → Raízes → 2ª Colmeia → Planta Carnívora + Âmbar) ===
    if (isClear(245, 646, 21, 1.8)) addGiantCocoonNest(245, 646, 1.06);
    if (isClear(475, 646, 23, 2.0)) addGiantParasolToadstool(475, 646, 2, 1.08);
    if (isClear(645, 648, 24, 1.5)) addGnarledRootRidge(645, 648, 0.14, 1.05);
    if (isClear(965, 646, 24, 1.8)) addHexHiveCluster(965, 646, 1.18);
    if (isClear(1135, 648, 21, 1.7)) addPitcherPlant(1135, 648, 1.06);
    if (isClear(1345, 704, 20, 1.8)) addAmberResinCrystal(1345, 704, 1.06);
    if (isClear(1585, 585, 22, 2.1)) addTermiteMound(1585, 585, 1.0, true);

    // Folhas Gigantes Mordidas & Ninhos de Ovos de Seda preenchendo bolsos intermediários
    [[425, 312, 0.25, 0.96], [1110, 322, -0.4, 0.92], [565, 648, -0.2, 0.95], [1225, 650, 0.35, 0.96]].forEach(([x, y, r, s]) => {
      if (isClear(x, y, 18, 0.7)) addGiantChewedLeaf(x, y, r, s);
    });
    if (isClear(605, 315, 19, 1.0)) addSilkEggClutch(605, 315, 0.98);
    if (isClear(725, 650, 19, 1.0)) addSilkEggClutch(725, 650, 0.98);
    if (isClear(1055, 648, 22, 2.0)) addGiantParasolToadstool(1055, 648, 0, 0.95);

    // Teias de seda grandes nos divisores e topo
    [[275, 312, 0.15, 0.98], [720, 42, 0.05, 1.05], [895, 648, -0.15, 0.95]].forEach(([x, y, r, s]) => {
      if (isClear(x, y, 18, 1.9)) addSilkWeb(x, y, r, s);
    });

    // Vagalumes / esporos âmbar luminosos discretos ao redor dos pontos focais
    const fireflyGeo = new THREE.SphereGeometry(0.18, 6, 5);
    const fireflySpots = [
      [145, 600], [365, 300], [690, 302], [965, 634], [1145, 382],
      [475, 634], [130, 56], [450, 56], [1020, 56], [240, 892], [1400, 895],
    ];
    fireflySpots.forEach(([fx, fy], idx) => {
      const w = pxToWorld(fx + (idx % 2 ? 12 : -12), fy);
      const orb = new THREE.Mesh(fireflyGeo, mats.firefly);
      orb.name = `firefly_${idx}`;
      orb.position.set(w.x, 1.85 + (idx % 3) * 0.45, w.z);
      orb.userData.baseY = orb.position.y;
      groups.Animated.add(orb);
    });

    // Mato Alto Pokémon denso nas bordas
    const tallGrassSpots = [
      [185, 52, 0.96], [355, 48, 0.92], [535, 42, 0.9], [855, 42, 0.94], [1075, 48, 0.92],
      [70, 312, 0.9], [775, 318, 0.86], [1415, 465, 0.88],
      [120, 905, 0.96], [485, 912, 0.94], [835, 910, 0.94], [1185, 910, 0.94], [1485, 908, 0.96],
    ];
    for (const [x, y, s] of tallGrassSpots) {
      if (isClear(x, y, 18 * s, 1.15 * s)) addPokemonTallGrass(x, y, s);
    }

    // Cogumelos-esporo menores nos cantos extremos
    [[80, 900, 1.0], [1585, 898, 1.0], [1585, 455, 0.94]].forEach(([x, y, s]) => {
      if (isClear(x, y, 16, 1.1)) addMushroomCluster(x, y, s);
    });

    // Copas largas com colmeias e casulos na borda norte (à esquerda da Zona TFT!) e sul
    const bugTrees = [
      [125, 42, 1.02, 'hive'], [445, 42, 1.04, 'cocoon'], [1015, 42, 1.04, 'hive'],
      [1215, 48, 0.98, 'cocoon'],
      [235, 906, 0.98, 'cocoon'], [765, 912, 0.96, 'hive'], [1395, 910, 1.0, 'cocoon'],
    ];
    for (const [x, y, s, orn] of bugTrees) {
      if (isClear(x, y, 22 * s, 3.6 * s)) addBroadBugTree(x, y, s, orn);
    }

    const pines = [
      [52, 46, 0.96], [245, 40, 0.92], [335, 42, 0.86], [1115, 42, 0.92],
      [58, 908, 0.94], [148, 912, 0.98], [335, 915, 0.88], [595, 915, 0.86],
      [910, 912, 0.92], [1515, 912, 0.98], [1625, 904, 0.96],
    ];
    for (const [x, y, s] of pines) {
      if (isClear(x, y, 20 * s, 4.1 * s)) addPineTree(x, y, s);
    }
  }

  // Arbustos Folhaverde preenchendo suavemente apenas vãos realmente livres (menos quantidade para não diluir os props BUG!)
  for (let attempt = 0; attempt < 55; attempt++) {
    const px = 55 + rng() * (CANVAS_W - 110);
    const py = 55 + rng() * (CANVAS_H - 110);
    const sc = 0.72 + rng() * 0.28;
    if (isClear(px, py, 20 * sc, 1.25 * sc)) addFolhaBushCluster(px, py, sc);
  }

  // Florzinhas miúdas esparsas na grama (fora da Zona TFT e fora das trilhas)
  const petalDotGeo = new THREE.SphereGeometry(0.14, 5, 4);
  const petalDotMats = [
    mat(0xfff5d6, { roughness: 0.75, flat: false }),
    mat(0xffcf56, { roughness: 0.75, flat: false }),
    mat(0xf2845c, { roughness: 0.75, flat: false }),
  ];
  for (let attempt = 0; attempt < 42; attempt++) {
    const px = 50 + rng() * (CANVAS_W - 100);
    const py = 50 + rng() * (CANVAS_H - 100);
    if (distToRoadsPx(px, py) < 58) continue;
    if (px > TFT_TRAINER_ZONE.x - 16 && py < TFT_TRAINER_ZONE.y + TFT_TRAINER_ZONE.h + 16) continue;
    const w = pxToWorld(px, py);
    const dot = new THREE.Mesh(petalDotGeo, petalDotMats[Math.floor(rng() * petalDotMats.length)]);
    dot.position.set(w.x, 0.08, w.z); dot.scale.set(1, 0.55, 1);
    groups.Vegetation.add(dot);
  }

  // Validação de erro de reprojeção 3D -> 2D (<= 1 px)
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

  const updateWind = (timeSec) => {
    let idx = 0;
    for (const child of groups.Animated.children) {
      const phase = idx * 0.85;
      if (child.name.startsWith('sway_cocoon_')) {
        child.rotation.z = Math.sin(timeSec * 1.9 + phase) * 0.08;
        child.rotation.x = Math.cos(timeSec * 1.4 + phase) * 0.04;
      } else if (child.name === 'sprout_landmark') {
        child.rotation.z = Math.sin(timeSec * 2.1) * 0.06;
      } else if (child.name.startsWith('sway_tallgrass_')) {
        child.rotation.z = Math.sin(timeSec * 2.2 + phase) * 0.035;
      } else if (child.name.startsWith('firefly_')) {
        child.position.y = (child.userData.baseY ?? 2.0) + Math.sin(timeSec * 2.6 + phase) * 0.28;
      } else {
        child.rotation.z = Math.sin(timeSec * 1.3 + phase) * 0.024;
      }
      idx++;
    }
  };

  return {
    root,
    groups,
    camera,
    theme,
    sampledPaths,
    updateWind,
    metrics: {
      seed: customSeed ?? theme.seed,
      triangles: Math.round(triangles),
      drawCalls,
      maxReprojErrPx: Number(maxReprojErr.toFixed(4)),
    },
  };
}
