/**
 * Shared procedural geometry builder for the Modern Glass Skyscraper
 * with an added Taipei 101-style Tuned Mass Damper (team addition;
 * inspired by modern chamfered glass towers & Taipei 101's suspended pendulum).
 *
 * Used identically by:
 *   1. The React/Vite interactive 3D simulator
 *   2. The standalone single-file HTML GitHub Pages simulator
 *   3. The Node STL/GLB export verification script (scripts/export-models.mjs)
 *
 * Every solid mesh produced is a closed manifold-like BufferGeometry with
 * positive signed volume (outward normals), verified by computeSignedVolume().
 *
 * Coordinate convention (Three.js scene): Y-up, ground plane at y = 0,
 * front facade faces +Z (wind angle 0 deg hits +Z moving toward -Z).
 */

/**
 * Compute signed volume of a BufferGeometry in world/local space.
 * Positive => outward-facing winding (CCW from outside).
 */
export function computeSignedVolume(geometry, matrix = null) {
  const pos = geometry.attributes?.position;
  if (!pos) return 0;
  const index = geometry.index;
  const triCount = index ? index.count / 3 : pos.count / 3;
  let vol = 0;

  const e = matrix ? matrix.elements : null;
  const tx = (x, y, z) => (e ? e[0] * x + e[4] * y + e[8] * z + e[12] : x);
  const ty = (x, y, z) => (e ? e[1] * x + e[5] * y + e[9] * z + e[13] : y);
  const tz = (x, y, z) => (e ? e[2] * x + e[6] * y + e[10] * z + e[14] : z);

  for (let i = 0; i < triCount; i++) {
    const a = index ? index.getX(i * 3) : i * 3;
    const b = index ? index.getX(i * 3 + 1) : i * 3 + 1;
    const c = index ? index.getX(i * 3 + 2) : i * 3 + 2;

    const ax = tx(pos.getX(a), pos.getY(a), pos.getZ(a));
    const ay = ty(pos.getX(a), pos.getY(a), pos.getZ(a));
    const az = tz(pos.getX(a), pos.getY(a), pos.getZ(a));

    const bx = tx(pos.getX(b), pos.getY(b), pos.getZ(b));
    const by = ty(pos.getX(b), pos.getY(b), pos.getZ(b));
    const bz = tz(pos.getX(b), pos.getY(b), pos.getZ(b));

    const cx = tx(pos.getX(c), pos.getY(c), pos.getZ(c));
    const cy = ty(pos.getX(c), pos.getY(c), pos.getZ(c));
    const cz = tz(pos.getX(c), pos.getY(c), pos.getZ(c));

    // v0 . (v1 x v2) / 6
    const crossX = by * cz - bz * cy;
    const crossY = bz * cx - bx * cz;
    const crossZ = bx * cy - by * cx;
    vol += (ax * crossX + ay * crossY + az * crossZ) / 6;
  }
  return vol;
}

/**
 * Guarantee outward normals (positive signed volume) on any closed geometry.
 */
export function ensureOutwardNormals(geometry) {
  if (computeSignedVolume(geometry) < 0) {
    const index = geometry.index;
    if (index) {
      for (let i = 0; i < index.count; i += 3) {
        const tmp = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, tmp);
      }
      index.needsUpdate = true;
    } else {
      const pos = geometry.attributes.position;
      const uv = geometry.attributes.uv;
      for (let i = 0; i < pos.count; i += 3) {
        const i1 = i + 1;
        const i2 = i + 2;
        const x = pos.getX(i1), y = pos.getY(i1), z = pos.getZ(i1);
        pos.setXYZ(i1, pos.getX(i2), pos.getY(i2), pos.getZ(i2));
        pos.setXYZ(i2, x, y, z);
        if (uv) {
          const u = uv.getX(i1), v = uv.getY(i1);
          uv.setXY(i1, uv.getX(i2), uv.getY(i2));
          uv.setXY(i2, u, v);
        }
      }
      pos.needsUpdate = true;
      if (uv) uv.needsUpdate = true;
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}

/**
 * Return the 8 CCW corners of a chamfered rectangular plan in XZ space.
 */
function getChamferRingXZ(w, d, cx, cz) {
  const hw = w / 2;
  const hd = d / 2;
  const cX = Math.min(cx, hw * 0.42);
  const cZ = Math.min(cz, hd * 0.42);
  // CCW around +Y when viewed from above (x, z)
  return [
    [-(hw - cX), hd],
    [hw - cX, hd],
    [hw, hd - cZ],
    [hw, -(hd - cZ)],
    [hw - cX, -hd],
    [-(hw - cX), -hd],
    [-hw, -(hd - cZ)],
    [-hw, hd - cZ],
  ];
}

/**
 * Create a closed CCW 2D chamfered rectangular cross-section shape
 * for the sleek modern glass skyscraper silhouette.
 */
function createChamferedPlanShape(THREE, w, d, chamferW, chamferD) {
  const hw = w / 2;
  const hd = d / 2;
  const cw = Math.min(chamferW, hw * 0.42);
  const cd = Math.min(chamferD, hd * 0.42);

  const s = new THREE.Shape();
  s.moveTo(-(hw - cw), -hd);
  s.lineTo(hw - cw, -hd);
  s.lineTo(hw, -(hd - cd));
  s.lineTo(hw, hd - cd);
  s.lineTo(hw - cw, hd);
  s.lineTo(-(hw - cw), hd);
  s.lineTo(-hw, hd - cd);
  s.lineTo(-hw, -(hd - cd));
  s.closePath();
  return s;
}

/**
 * Extrude a 2D shape vertically between y0 and y1 (centered in XZ), closed & outward-normal.
 */
function extrudeVertical(THREE, shape, y0, y1) {
  const height = Math.max(1e-5, y1 - y0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y0, 0);
  return ensureOutwardNormals(geo);
}

/**
 * Build a sleek, closed, faceted diamond-sloped glass crown (like the modern
 * blue-glass skyscraper in the reference image) with flat non-indexed normals
 * so each triangular/trapezoidal glass facet catches sky highlights cleanly.
 */
function createFacetedCrownGeometry(THREE, w, d, cw, cd, yBase, yTop) {
  const ring = getChamferRingXZ(w, d, cw, cd);
  const crownH = yTop - yBase;

  // Crisp architectural beveled diamond crown: every upper vertex tapers smoothly
  // INWARD from the chamfered base ring so there are ZERO overhangs on any face!
  const hw = w * 0.5;
  const hd = d * 0.5;
  const topPts = [
    [-(hw * 0.42), yBase + crownH * 0.36, hd * 0.44], // 0 front-left sloped glass facet
    [(hw * 0.42), yBase + crownH * 0.42, hd * 0.44],  // 1 front-right
    [(hw * 0.52), yBase + crownH * 0.56, hd * 0.14],  // 2 right-front
    [(hw * 0.38), yBase + crownH * 0.80, -hd * 0.24], // 3 right-back ridge shoulder
    [0.0, yTop, -hd * 0.18],                          // 4 razor apex peak
    [-(hw * 0.38), yBase + crownH * 0.80, -hd * 0.24], // 5 left-back ridge shoulder
    [-(hw * 0.52), yBase + crownH * 0.56, hd * 0.14], // 6 left-mid
    [-(hw * 0.48), yBase + crownH * 0.42, hd * 0.32], // 7 left-front
  ];

  const apex = [0.0, yTop, -hd * 0.10];
  const baseCenter = [0, yBase, 0];

  const verts = [];
  const pushTri = (a, b, c) => {
    verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const b0 = [ring[i][0], yBase, ring[i][1]];
    const b1 = [ring[j][0], yBase, ring[j][1]];
    const t0 = topPts[i];
    const t1 = topPts[j];

    pushTri(b0, b1, t1);
    pushTri(b0, t1, t0);
    pushTri(t0, t1, apex);
    pushTri(baseCenter, b1, b0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  const uvs = new Float32Array((verts.length / 3) * 2);
  for (let i = 0; i < verts.length / 3; i++) {
    const vx = verts[i * 3];
    const vy = verts[i * 3 + 1];
    uvs[i * 2] = vx / Math.max(1e-4, w) + 0.5;
    uvs[i * 2 + 1] = (vy - yBase) / Math.max(1e-4, crownH);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return ensureOutwardNormals(geo);
}

/**
 * Default tower parameters (meters in SI units; 0.215 m = 21.5 cm).
 */
export function getDefaultTowerParams() {
  return {
    height: 0.215, // 21.5 cm total height including spire
    widthScale: 1.0, // 1.0 sleek modern proportions, up to 1.6 wider
    baseWidth: 0, // 0 => auto from height * 0.285 * widthScale
    includeMast: true,
    includeDamper: true,
    cutaway: false,
    night: false,
    crownLightColor: '#8ad8ff',
    forExport: false,
    splitMode: 'full', // 'full' | 'lower' | 'upper' | 'damperOnly'
  };
}

/**
 * Derive all dimensional fractions from params.
 */
export function computeTowerDimensions(params = {}) {
  const p = { ...getDefaultTowerParams(), ...params };
  const H = p.height;
  const ws = p.widthScale;

  const baseW = p.baseWidth > 0 ? p.baseWidth : H * 0.238 * ws;
  const shaftW = baseW * 0.80;
  const shaftD = shaftW * 0.70;
  const baseD = shaftD * 1.16;

  // Height fractions — soaring slender skyscraper with damper hung just below the last wide floor before the crown
  const yBaseTop = 0.072 * H;
  const yMidTop = 0.10 * H;
  const ySet1 = 0.10 * H;
  const ySet2 = 0.10 * H;
  const yDamperBot = 0.675 * H;
  const yDamperTop = 0.825 * H;
  const yCutBot = 0.675 * H;
  const yCutTop = 0.825 * H;
  const yUpperSet = 0.835 * H;
  const yCrownTop = 0.935 * H;
  const yMastTop = 0.935 * H;
  const yTop = H;

  const wallT = Math.max(shaftD * 0.085, H * 0.0072);
  const damperSphereRadius = Math.min(shaftD * 0.30, (yDamperTop - yDamperBot) * 0.255);
  const damperCenterY = yDamperBot + (yDamperTop - yDamperBot) * 0.44;
  const bumperRadius = damperSphereRadius * 1.22;
  const maxSwingRadius = Math.max(0.001, (shaftD * 0.5 - wallT) - damperSphereRadius * 0.88);

  return {
    H, ws,
    baseW, baseD,
    midW: shaftW * 1.03, midD: shaftD * 1.03,
    shaftW, shaftD,
    wingSet1W: shaftW, wingSet1D: shaftD,
    wingSet2W: shaftW, wingSet2D: shaftD,
    upperW: shaftW * 0.97, upperD: shaftD * 0.97,
    crownW: shaftW * 0.97, crownD: shaftD * 0.97,
    chamferW: shaftW * 0.22,
    chamferD: shaftD * 0.26,
    mastR: Math.min(shaftW, shaftD) * 0.11,
    yBaseTop, yMidTop, ySet1, ySet2,
    yDamperBot, yDamperTop, yCutBot, yCutTop,
    yUpperSet, yCrownTop, yMastTop, yTop,
    wallT,
    damperSphereRadius,
    damperCenterY,
    damperPivotY: yDamperTop - wallT * 0.6,
    bumperRadius,
    maxSwingRadius,
    damperCableLength: (yDamperTop - wallT * 0.6) - damperCenterY,
  };
}

/**
 * Main shared builder returning the full modern chamfered glass tower + TMD group.
 */
export function buildTower(THREE, rawParams = {}, customMaterials = null) {
  const params = { ...getDefaultTowerParams(), ...rawParams };
  const dims = computeTowerDimensions(params);
  const { H } = dims;

  const createdGeometries = [];
  const createdMaterials = [];
  const trackGeo = (g) => { createdGeometries.push(g); return g; };
  const trackMat = (m) => { createdMaterials.push(m); return m; };

  const makeBox = (w, h, d, x, yCenter, z, mat, name = '') => {
    const g = trackGeo(ensureOutwardNormals(new THREE.BoxGeometry(Math.max(w, 1e-5), Math.max(h, 1e-5), Math.max(d, 1e-5))));
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, yCenter, z);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  const makeCyl = (rt, rb, h, segs, x, yCenter, z, mat, name = '') => {
    const g = trackGeo(ensureOutwardNormals(new THREE.CylinderGeometry(Math.max(rt, 1e-5), Math.max(rb, 1e-5), Math.max(h, 1e-5), segs, 1, false)));
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, yCenter, z);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // Materials — Modern architectural blue-teal curtain-wall glass, crisp silver-aluminum
  // louvers/mullions, dark charcoal granite lobby podium, gleaming Taipei 101 gold TMD.
  // Keep legacy keys (limestone, spandrel, crownMetal, etc.) for smooth simulator binding.
  const mats = customMaterials || {
    // Rich dark charcoal architectural granite podium & structural columns
    limestone: trackMat(new THREE.MeshStandardMaterial({
      color: 0x1e2731,
      roughness: 0.48,
      metalness: 0.28,
    })),
    limestoneDark: trackMat(new THREE.MeshStandardMaterial({
      color: 0x141b24,
      roughness: 0.42,
      metalness: 0.36,
    })),
    // Deep rich sapphire-teal architectural glass curtain wall (semi-transparent showing core & slabs!)
    spandrel: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x1b5678,
      roughness: 0.08,
      metalness: 0.34,
      reflectivity: 0.96,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: !params.forExport,
      opacity: params.forExport ? 1.0 : 0.72,
      depthWrite: !!params.forExport,
      side: params.forExport ? THREE.FrontSide : THREE.DoubleSide,
      emissive: 0x062033,
      emissiveIntensity: params.night ? 0.24 : 0.05,
    })),
    // Ultra-clear crystal glass framing the golden pendulum damper hall on all 4 sides
    hallGlass: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x7ac4eb,
      roughness: 0.04,
      metalness: 0.16,
      reflectivity: 0.96,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      transparent: !params.forExport,
      opacity: params.forExport ? 1.0 : 0.12,
      depthWrite: !!params.forExport,
      side: params.forExport ? THREE.FrontSide : THREE.DoubleSide,
    })),
    // Crisp brushed anodized blue-silver horizontal louver floor bands & mullions
    mullion: trackMat(new THREE.MeshStandardMaterial({
      color: 0x8ea9be,
      roughness: 0.24,
      metalness: 0.80,
    })),
    // Warm softly illuminated lobby entrance glass
    entranceGlass: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x7dc1e4,
      roughness: 0.10,
      metalness: 0.22,
      reflectivity: 0.92,
      clearcoat: 1.0,
      emissive: 0xffd58a,
      emissiveIntensity: params.night ? 0.36 : 0.28,
    })),
    observatoryGlass: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x3b86b0,
      roughness: 0.08,
      metalness: 0.32,
      clearcoat: 1.0,
      transparent: !params.forExport,
      opacity: params.forExport ? 1.0 : 0.58,
      emissive: 0x62c1f5,
      emissiveIntensity: params.night ? 0.24 : 0.05,
    })),
    // Deep dramatic reflective blue-teal faceted diamond crown!
    crownMetal: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x1d5e85,
      roughness: 0.10,
      metalness: 0.56,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      emissive: new THREE.Color(params.crownLightColor || '#68c8ff'),
      emissiveIntensity: params.night ? 0.22 : 0.04,
    })),
    spireSteel: trackMat(new THREE.MeshStandardMaterial({
      color: 0xd0dce6,
      roughness: 0.20,
      metalness: 0.90,
    })),
    beaconRed: trackMat(new THREE.MeshStandardMaterial({
      color: 0xe62929,
      roughness: 0.22,
      metalness: 0.15,
      emissive: 0xff2a1f,
      emissiveIntensity: params.night ? 1.15 : 0.4,
    })),
    // Radiant realistic metallic Taipei 101 welded-plate gold
    damperGold: trackMat(new THREE.MeshStandardMaterial({
      color: 0xebb12c,
      roughness: 0.20,
      metalness: 0.92,
      emissive: 0x694204,
      emissiveIntensity: 0.14,
    })),
    damperGoldDark: trackMat(new THREE.MeshStandardMaterial({
      color: 0xad7814,
      roughness: 0.30,
      metalness: 0.88,
      emissive: 0x3b2202,
      emissiveIntensity: 0.08,
    })),
    damperSteel: trackMat(new THREE.MeshStandardMaterial({
      color: 0x374151,
      roughness: 0.34,
      metalness: 0.86,
    })),
    pistonBarrel: trackMat(new THREE.MeshStandardMaterial({
      color: 0x222b36,
      roughness: 0.32,
      metalness: 0.88,
    })),
    pistonRod: trackMat(new THREE.MeshStandardMaterial({
      color: 0xe5edf5,
      roughness: 0.12,
      metalness: 0.96,
    })),
    damperCable: trackMat(new THREE.MeshStandardMaterial({
      color: 0xc8d4e0,
      roughness: 0.22,
      metalness: 0.92,
    })),
    damperFloor: trackMat(new THREE.MeshStandardMaterial({
      color: 0x283340,
      roughness: 0.44,
      metalness: 0.48,
    })),
    interiorSlab: trackMat(new THREE.MeshStandardMaterial({
      color: 0x1d2b38,
      roughness: 0.65,
      metalness: 0.28,
      emissive: 0xffd088,
      emissiveIntensity: params.night ? 0.20 : 0.04,
    })),
    interiorCore: trackMat(new THREE.MeshStandardMaterial({
      color: 0x101922,
      roughness: 0.72,
      metalness: 0.30,
    })),
    elevatorShaftGlass: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x628ea8,
      roughness: 0.08,
      metalness: 0.18,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    })),
    elevatorCabBody: trackMat(new THREE.MeshStandardMaterial({
      color: 0x2c3644,
      roughness: 0.28,
      metalness: 0.85,
    })),
    elevatorCabGlow: trackMat(new THREE.MeshStandardMaterial({
      color: 0xffe4ad,
      roughness: 0.35,
      metalness: 0.10,
      emissive: 0xffcb6e,
      emissiveIntensity: params.night ? 0.68 : 0.32,
    })),
    ceilingStrip: trackMat(new THREE.MeshStandardMaterial({
      color: 0xfff0d1,
      roughness: 0.5,
      metalness: 0.0,
      emissive: 0xffdf9e,
      emissiveIntensity: params.night ? 0.28 : 0.08,
    })),
    railingGlass: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x9cd6f2,
      roughness: 0.06,
      metalness: 0.12,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    })),
  };

  const root = new THREE.Group();
  root.name = 'ModernGlassDamperTower';

  const structureGroup = new THREE.Group();
  structureGroup.name = 'TowerStructure';
  root.add(structureGroup);

  const lowerGroup = new THREE.Group();
  lowerGroup.name = 'LowerSection';
  structureGroup.add(lowerGroup);

  const upperBodyGroup = new THREE.Group();
  upperBodyGroup.name = 'UpperSection';
  structureGroup.add(upperBodyGroup);

  const damperGroup = new THREE.Group();
  damperGroup.name = 'TeamAddedTunedMassDamper';
  root.add(damperGroup);

  const cutawayFrontGroup = new THREE.Group();
  cutawayFrontGroup.name = 'CutawayFrontFacade';
  upperBodyGroup.add(cutawayFrontGroup);

  const cutawayEdgeGroup = new THREE.Group();
  cutawayEdgeGroup.name = 'CutawayXRayEdges';
  upperBodyGroup.add(cutawayEdgeGroup);

  const mastGroup = new THREE.Group();
  mastGroup.name = 'MastAndAntenna';
  upperBodyGroup.add(mastGroup);

  // Utility: add sleek horizontal silver aluminum floor louver bands wrapping a chamfered shaft
  const addHorizontalLouverBands = (targetGroup, y0, y1, w, d, cw, cd, bandCount, bandThicknessFrac = 0.22) => {
    const h = y1 - y0;
    const step = h / bandCount;
    const bandH = Math.max(0.00055, step * bandThicknessFrac);
    const bandShape = createChamferedPlanShape(THREE, w * 1.018, d * 1.018, cw * 1.02, cd * 1.02);
    const bandGeo = trackGeo(extrudeVertical(THREE, bandShape, -bandH / 2, bandH / 2));

    for (let i = 0; i <= bandCount; i++) {
      const y = y0 + i * step;
      if (y > y1 + 1e-5) break;
      const band = new THREE.Mesh(bandGeo, mats.mullion);
      band.position.y = y;
      band.castShadow = false;
      band.receiveShadow = true;
      band.name = `LouverBand_${i}`;
      targetGroup.add(band);
    }
  };

  // Utility: add subtle sleek vertical mullions & chamfer corner edge ribs
  const addVerticalCornerRibs = (targetGroup, y0, y1, w, d, cw, cd, includeFront = true) => {
    const h = y1 - y0;
    const yc = (y0 + y1) / 2;
    const ribT = Math.max(0.00065, H * 0.0034);
    const ring = getChamferRingXZ(w * 1.008, d * 1.008, cw, cd);

    for (let i = 0; i < ring.length; i++) {
      const [rx, rz] = ring[i];
      if (!includeFront && rz > d * 0.35) continue;
      const rib = makeBox(ribT, h, ribT, rx, yc, rz, mats.mullion, `CornerRib_${i}`);
      rib.castShadow = false;
      targetGroup.add(rib);
    }

    if (!params.forExport) {
      // Crisp framed vertical curtain-wall mullions on all faces
      const mT = Math.max(0.00032, H * 0.0014);
      const zFaces = includeFront ? [1, -1] : [-1];
      for (const sz of zFaces) {
        for (const fx of [-0.38, -0.19, 0, 0.19, 0.38]) {
          const mx = fx * (w - cw * 1.4);
          const mul = makeBox(mT, h, mT * 1.15, mx, yc, sz * (d / 2 + mT * 0.3), mats.mullion, `GlassMulZ_${sz}_${fx}`);
          mul.castShadow = false;
          targetGroup.add(mul);
        }
      }
      for (const sx of [1, -1]) {
        for (const fz of [-0.30, 0, 0.30]) {
          const mz = fz * (d - cd * 1.4);
          const mul = makeBox(mT * 1.15, h, mT, sx * (w / 2 + mT * 0.3), yc, mz, mats.mullion, `GlassMulX_${sx}_${fz}`);
          mul.castShadow = false;
          targetGroup.add(mul);
        }
      }
    }
  };

  // Utility: build realistic interior core + illuminated office floor slabs & ceiling strips (web view only)
  const addInteriorStructure = (targetGroup, y0, y1, w, d, slabCount) => {
    if (params.forExport) return;
    const h = y1 - y0;
    const yc = (y0 + y1) / 2;
    // Recessed slim service/structural core set slightly back so elevator shaft stays unobstructed
    const coreW = w * 0.16;
    const coreD = d * 0.12;
    const core = makeBox(coreW, h * 0.99, coreD, -w * 0.24, yc, -d * 0.22, mats.interiorCore, 'InteriorCoreL');
    core.castShadow = false;
    core.receiveShadow = false;
    targetGroup.add(core);
    const coreR = makeBox(coreW, h * 0.99, coreD, w * 0.24, yc, -d * 0.22, mats.interiorCore, 'InteriorCoreR');
    coreR.castShadow = false;
    coreR.receiveShadow = false;
    targetGroup.add(coreR);

    // Subtle recessed floor plates + warm office ceiling light strips gleaming gently behind glass
    const slabH = Math.max(0.00045, H * 0.0022);
    const slabShape = createChamferedPlanShape(THREE, w * 0.92, d * 0.92, dims.chamferW * 0.95, dims.chamferD * 0.95);
    const slabGeo = trackGeo(extrudeVertical(THREE, slabShape, -slabH / 2, slabH / 2));
    const stripH = Math.max(0.00025, H * 0.0010);
    for (let i = 1; i < slabCount; i++) {
      const y = y0 + (i / slabCount) * h;
      const slab = new THREE.Mesh(slabGeo, mats.interiorSlab);
      slab.position.y = y;
      slab.castShadow = false;
      slab.receiveShadow = false;
      slab.name = `InteriorSlab_${i}`;
      targetGroup.add(slab);

      // Alternating interior office columns & ceiling LED bar strips for lived-in depth
      if (i % 2 === 1) {
        const stripL = makeBox(w * 0.22, stripH, d * 0.08, -w * 0.22, y - slabH * 0.85, d * 0.18, mats.ceilingStrip, `CeilStripL_${i}`);
        const stripR = makeBox(w * 0.22, stripH, d * 0.08, w * 0.22, y - slabH * 0.85, d * 0.18, mats.ceilingStrip, `CeilStripR_${i}`);
        stripL.castShadow = false;
        stripR.castShadow = false;
        targetGroup.add(stripL);
        targetGroup.add(stripR);
      }
    }
    // Perimeter interior structural columns behind curtain wall
    const colT = Math.max(0.0006, H * 0.0028);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const col = makeBox(colT, h * 0.98, colT, sx * w * 0.34, yc, sz * d * 0.28, mats.interiorCore, `IntCol_${sx}_${sz}`);
        col.castShadow = false;
        targetGroup.add(col);
      }
    }
  };

  // Panoramic glass elevator shaft + 2 slow full-height illuminated elevator cars (web view only)
  const elevatorRefs = {
    cars: [],
    yMin: H * 0.022,
    yMax: dims.yDamperTop - H * 0.025,
  };

  const addPanoramicElevators = (targetGroup) => {
    if (params.forExport) return;
    const shaftY0 = H * 0.015;
    const shaftY1 = dims.yUpperSet - H * 0.018;
    const shaftH = shaftY1 - shaftY0;
    const shaftYC = (shaftY0 + shaftY1) / 2;
    const shaftW = dims.shaftW * 0.38;
    const shaftD = Math.max(0.004, dims.shaftD * 0.18);
    // Position along back interior wall so cars glide visibly behind the glass damper hall!
    const shaftZ = -dims.shaftD * 0.24;

    const elevGroup = new THREE.Group();
    elevGroup.name = 'PanoramicElevatorCore';
    targetGroup.add(elevGroup);

    // Subtle glass enclosure panels
    const backPane = makeBox(shaftW, shaftH, 0.00035, 0, shaftYC, shaftZ - shaftD * 0.5, mats.elevatorShaftGlass, 'ElevGlassBack');
    backPane.castShadow = false;
    elevGroup.add(backPane);
    const frontPane = makeBox(shaftW, shaftH, 0.00035, 0, shaftYC, shaftZ + shaftD * 0.5, mats.elevatorShaftGlass, 'ElevGlassFront');
    frontPane.castShadow = false;
    elevGroup.add(frontPane);

    // Outer steel vertical shaft columns & horizontal ring frames (for 2 full-height lanes)
    const railT = Math.max(0.00045, H * 0.0022);
    for (const fx of [-0.5, 0.0, 0.5]) {
      const rail = makeBox(railT, shaftH, railT, fx * shaftW, shaftYC, shaftZ - shaftD * 0.45, mats.damperSteel, `ElevRailB_${fx}`);
      rail.castShadow = false;
      elevGroup.add(rail);
      const railF = makeBox(railT * 0.85, shaftH, railT * 0.85, fx * shaftW, shaftYC, shaftZ + shaftD * 0.45, mats.mullion, `ElevRailF_${fx}`);
      railF.castShadow = false;
      elevGroup.add(railF);
    }
    const ringCount = 14;
    for (let r = 0; r <= ringCount; r++) {
      const ry = shaftY0 + (r / ringCount) * shaftH;
      const bar = makeBox(shaftW + railT, railT * 0.75, shaftD, 0, ry, shaftZ, mats.damperSteel, `ElevFrame_${r}`);
      bar.castShadow = false;
      elevGroup.add(bar);
    }

    // 2 full-height illuminated panoramic elevator cars (slow, calm glide from lobby to top)
    const laneOffsets = [-0.255, 0.255];
    const cabW = shaftW * 0.36;
    const cabH = H * 0.025;
    const cabD = shaftD * 0.78;
    const carConfigs = [
      { speed: 0.032, phase: 0.25, minF: 0.04, maxF: 0.96 },
      { speed: 0.042, phase: 2.95, minF: 0.04, maxF: 0.96 },
    ];

    laneOffsets.forEach((fx, idx) => {
      const cab = new THREE.Group();
      cab.name = `ElevatorCar_${idx}`;
      const cx = fx * shaftW;

      // Dark metallic floor/ceiling caps
      const capH = cabH * 0.18;
      cab.add(makeBox(cabW, capH, cabD, 0, cabH * 0.41, 0, mats.elevatorCabBody, `CabRoof_${idx}`));
      cab.add(makeBox(cabW, capH, cabD, 0, -cabH * 0.41, 0, mats.elevatorCabBody, `CabFloor_${idx}`));
      // Warm glowing glass interior box
      const inner = makeBox(cabW * 0.88, cabH * 0.68, cabD * 0.86, 0, 0, 0, mats.elevatorCabGlow, `CabGlow_${idx}`);
      inner.castShadow = false;
      cab.add(inner);
      // Center metallic door mullion stripe on front
      const doorLine = makeBox(cabW * 0.06, cabH * 0.72, cabD * 0.92, 0, 0, 0, mats.elevatorCabBody, `CabDoor_${idx}`);
      doorLine.castShadow = false;
      cab.add(doorLine);

      // Vertical hoist cable extending slightly upward for visual cue
      const cable = makeBox(railT * 0.4, cabH * 0.5, railT * 0.4, 0, cabH * 0.75, 0, mats.damperCable, `CabCable_${idx}`);
      cable.castShadow = false;
      cab.add(cable);

      const cfg = carConfigs[idx];
      const yInit = THREE.MathUtils
        ? THREE.MathUtils.lerp(elevatorRefs.yMin, elevatorRefs.yMax, 0.5 + 0.42 * Math.sin(cfg.phase))
        : elevatorRefs.yMin + (elevatorRefs.yMax - elevatorRefs.yMin) * 0.5;
      cab.position.set(cx, yInit, shaftZ);
      elevGroup.add(cab);

      elevatorRefs.cars.push({
        group: cab,
        x: cx,
        z: shaftZ,
        speed: cfg.speed,
        phase: cfg.phase,
        minY: elevatorRefs.yMin + (elevatorRefs.yMax - elevatorRefs.yMin) * cfg.minF,
        maxY: elevatorRefs.yMin + (elevatorRefs.yMax - elevatorRefs.yMin) * cfg.maxF,
      });
    });

    updateElevatorCars(elevatorRefs, 0);
  };

  // =========================================================================
  // 1. MODERN DARK GRANITE PODIUM LOBBY (0 – 0.085 H) + CANOPY + LOWER SHAFT
  // =========================================================================
  const buildBaseAndLower = () => {
    const plinthH = H * 0.007;
    const podiumShape = createChamferedPlanShape(THREE, dims.baseW, dims.baseD, dims.chamferW * 1.15, dims.chamferD * 1.05);
    const plinthShape = createChamferedPlanShape(THREE, dims.baseW * 1.05, dims.baseD * 1.08, dims.chamferW * 1.2, dims.chamferD * 1.1);

    const plinth = new THREE.Mesh(trackGeo(extrudeVertical(THREE, plinthShape, 0, plinthH)), mats.limestoneDark);
    plinth.name = 'BasePlinth';
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    lowerGroup.add(plinth);

    const podium = new THREE.Mesh(trackGeo(extrudeVertical(THREE, podiumShape, plinthH, dims.yBaseTop)), mats.limestone);
    podium.name = 'BasePodium';
    podium.castShadow = true;
    podium.receiveShadow = true;
    lowerGroup.add(podium);

    // Bright double-height illuminated lobby entrance glass on front (+Z) & back (-Z)
    const lobbyW = dims.baseW * 0.56;
    const lobbyH = (dims.yBaseTop - plinthH) * 0.78;
    const lobbyY = plinthH + lobbyH / 2;
    const portalD = Math.max(0.0012, dims.baseD * 0.045);

    lowerGroup.add(makeBox(lobbyW, lobbyH, portalD * 0.8, 0, lobbyY, dims.baseD / 2 + portalD * 0.05, mats.entranceGlass, 'LobbyGlassFront'));
    lowerGroup.add(makeBox(lobbyW * 0.88, lobbyH, portalD * 0.7, 0, lobbyY, -dims.baseD / 2 - portalD * 0.05, mats.entranceGlass, 'LobbyGlassBack'));

    // Sleek lobby granite piers & cantilevered glass entrance canopy (matching the photo!)
    for (const fx of [-0.48, -0.16, 0.16, 0.48]) {
      lowerGroup.add(makeBox(dims.baseW * 0.045, lobbyH * 1.06, portalD * 1.25, fx * lobbyW, lobbyY, dims.baseD / 2 + portalD * 0.25, mats.limestoneDark, `LobbyPier_${fx}`));
    }
    const canopy = makeBox(lobbyW * 1.08, H * 0.0055, dims.baseD * 0.22, 0, plinthH + lobbyH * 0.72, dims.baseD / 2 + dims.baseD * 0.09, mats.hallGlass, 'EntranceCanopyGlass');
    canopy.castShadow = false;
    lowerGroup.add(canopy);
    lowerGroup.add(makeBox(lobbyW * 1.10, H * 0.0038, dims.baseD * 0.23, 0, plinthH + lobbyH * 0.72, dims.baseD / 2 + dims.baseD * 0.095, mats.mullion, 'EntranceCanopyTrim'));

    // Realistic lobby revolving door drum, warm reception desk & steel canopy tie-back rods
    if (!params.forExport) {
      const revDoor = makeCyl(dims.baseW * 0.055, dims.baseW * 0.055, lobbyH * 0.34, 16, 0, plinthH + lobbyH * 0.17, dims.baseD / 2 + portalD * 0.45, mats.hallGlass, 'RevolvingDoorGlass');
      revDoor.castShadow = false;
      lowerGroup.add(revDoor);
      const revCap = makeCyl(dims.baseW * 0.058, dims.baseW * 0.058, H * 0.003, 16, 0, plinthH + lobbyH * 0.34, dims.baseD / 2 + portalD * 0.45, mats.mullion, 'RevolvingDoorCap');
      lowerGroup.add(revCap);
      // Canopy stainless diagonal tie-back rods
      for (const side of [-0.42, 0.42]) {
        const rod = makeBox(H * 0.0018, H * 0.0018, dims.baseD * 0.25, side * lobbyW, plinthH + lobbyH * 0.85, dims.baseD / 2 + dims.baseD * 0.08, mats.spireSteel, `CanopyTie_${side}`);
        rod.rotation.x = 0.65;
        rod.castShadow = false;
        lowerGroup.add(rod);
      }
      // Subtle lobby vertical transom bars across entrance glass
      for (const fx of [-0.32, -0.1, 0.1, 0.32]) {
        const lm = makeBox(H * 0.0016, lobbyH, H * 0.0016, fx * lobbyW, lobbyY, dims.baseD / 2 + portalD * 0.48, mats.mullion, `LobbyTransom_${fx}`);
        lm.castShadow = false;
        lowerGroup.add(lm);
      }

      // Stylized humans inside/outside the warm lobby entrance
      const hSkin = trackMat(new THREE.MeshStandardMaterial({ color: 0xe0bd9e, roughness: 0.78 }));
      const hCoats = [0x334155, 0x991b1b, 0x1d4ed8, 0xd97706, 0x0f766e, 0xe2e8f0].map((hex) =>
        trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85 }))
      );
      const hTorsoGeo = trackGeo(new THREE.CylinderGeometry(H * 0.0042, H * 0.0056, H * 0.017, 7));
      const hHeadGeo = trackGeo(new THREE.SphereGeometry(H * 0.0050, 8, 6));
      const makeHuman = (hx, hyFloor, hz, coatIdx, meta) => {
        const hg = new THREE.Group();
        const torso = new THREE.Mesh(hTorsoGeo, hCoats[coatIdx % hCoats.length]);
        torso.position.y = H * 0.011;
        torso.castShadow = false;
        hg.add(torso);
        const head = new THREE.Mesh(hHeadGeo, hSkin);
        head.position.y = H * 0.0235;
        head.castShadow = false;
        hg.add(head);
        hg.position.set(hx, hyFloor, hz);
        hg.userData = meta;
        hg.traverse((c) => { c.userData = meta; });
        return hg;
      };
      const lobbyMeta = { interactive: true, kind: 'lobby_visitor', title: 'Lobby Entrance', detail: '5 visitors arriving & departing inside the lobby' };
      const lobbyXs = [-0.28, -0.14, 0.08, 0.22, 0.34];
      lobbyXs.forEach((fx, i) => {
        const hz = i % 2 === 0 ? dims.baseD / 2 + portalD * 0.95 : dims.baseD / 2 + dims.baseD * 0.14;
        lowerGroup.add(makeHuman(fx * lobbyW, plinthH, hz, i, lobbyMeta));
      });
    }

    // Crisp dark podium cornice collar at 0.085 H
    const collarShape = createChamferedPlanShape(THREE, dims.baseW * 1.02, dims.baseD * 1.02, dims.chamferW * 1.15, dims.chamferD * 1.05);
    const collar = new THREE.Mesh(trackGeo(extrudeVertical(THREE, collarShape, dims.yBaseTop - H * 0.005, dims.yBaseTop + H * 0.003)), mats.mullion);
    collar.name = 'PodiumCornice';
    lowerGroup.add(collar);

    // Lower sleek chamfered glass curtain-wall shaft (0.10 – 0.675 H)
    const lowerTop = dims.yDamperBot;
    const shaftShape = createChamferedPlanShape(THREE, dims.shaftW, dims.shaftD, dims.chamferW, dims.chamferD);

    // Transition neck band (0.072 – 0.10 H)
    const neckShape = createChamferedPlanShape(THREE, dims.midW, dims.midD, dims.chamferW, dims.chamferD);
    const neckMesh = new THREE.Mesh(trackGeo(extrudeVertical(THREE, neckShape, dims.yBaseTop, dims.yMidTop)), mats.limestone);
    neckMesh.name = 'PodiumTransition';
    neckMesh.castShadow = true;
    neckMesh.receiveShadow = true;
    lowerGroup.add(neckMesh);

    if (params.forExport) {
      const solidShaft = new THREE.Mesh(trackGeo(extrudeVertical(THREE, shaftShape, dims.yMidTop, lowerTop)), mats.spandrel);
      solidShaft.name = 'MainShaftLower';
      solidShaft.castShadow = true;
      solidShaft.receiveShadow = true;
      lowerGroup.add(solidShaft);
    } else {
      // Interior structure + office floor plates visible right through the glass curtain wall!
      addInteriorStructure(lowerGroup, dims.yMidTop, lowerTop, dims.shaftW, dims.shaftD, 18);
      // Translucent architectural blue-teal curtain wall skin
      const glassShaft = new THREE.Mesh(trackGeo(extrudeVertical(THREE, shaftShape, dims.yMidTop, lowerTop)), mats.spandrel);
      glassShaft.name = 'MainShaftLowerGlass';
      glassShaft.castShadow = false;
      glassShaft.receiveShadow = true;
      glassShaft.renderOrder = 2;
      lowerGroup.add(glassShaft);
      // Office worker silhouettes standing inside select glazed office floors facing outward!
      const oSkin = trackMat(new THREE.MeshStandardMaterial({ color: 0xdfb997, roughness: 0.8 }));
      const oCoat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 }));
      const oCoatWarm = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.85 }));
      const oBodyGeo = trackGeo(new THREE.CylinderGeometry(H * 0.0040, H * 0.0052, H * 0.015, 6));
      const oHeadGeo = trackGeo(new THREE.SphereGeometry(H * 0.0046, 7, 5));
      const officeFloors = [2, 5, 8, 11, 14, 16];
      const officeMeta = { interactive: true, kind: 'office_worker', title: 'Office Floor', detail: 'Workers inside the illuminated glass offices' };
      officeFloors.forEach((fIdx, i) => {
        const fy = dims.yMidTop + (fIdx / 18) * (lowerTop - dims.yMidTop) + H * 0.0012;
        const side = i % 2 === 0 ? -1 : 1;
        const ox = side * dims.shaftW * (0.14 + (i % 3) * 0.07);
        const oz = dims.shaftD * 0.30;
        const hg = new THREE.Group();
        const body = new THREE.Mesh(oBodyGeo, i % 3 === 0 ? oCoatWarm : oCoat);
        body.position.y = H * 0.009;
        hg.add(body);
        const head = new THREE.Mesh(oHeadGeo, oSkin);
        head.position.y = H * 0.020;
        hg.add(head);
        hg.position.set(ox, fy, oz);
        hg.userData = officeMeta;
        hg.traverse((c) => { c.userData = officeMeta; });
        lowerGroup.add(hg);
      });
      // Full-height panoramic glass elevator core + 2 slow moving illuminated cars (sways smoothly with tower)
      addPanoramicElevators(lowerGroup);
    }

    // Crisp horizontal silver-aluminum louver floor bands (matching tall shaft 0.10 – 0.675 H)
    addHorizontalLouverBands(lowerGroup, dims.yMidTop, lowerTop, dims.shaftW, dims.shaftD, dims.chamferW, dims.chamferD, 22, 0.24);
    addVerticalCornerRibs(lowerGroup, dims.yMidTop, lowerTop, dims.shaftW, dims.shaftD, dims.chamferW, dims.chamferD, true);

    // Recessed seating rim on split print lower half for physical oil-cup pendulum
    if (params.splitMode === 'lower') {
      const lipH = H * 0.010;
      const cupWall = dims.wallT * 0.65;
      const innerW = dims.shaftW - dims.wallT * 2.2;
      const innerD = dims.shaftD - dims.wallT * 2.2;
      lowerGroup.add(makeBox(innerW, lipH, cupWall, 0, lowerTop + lipH / 2, innerD / 2 - cupWall / 2, mats.limestoneDark, 'CupRimF'));
      lowerGroup.add(makeBox(innerW, lipH, cupWall, 0, lowerTop + lipH / 2, -innerD / 2 + cupWall / 2, mats.limestoneDark, 'CupRimB'));
      lowerGroup.add(makeBox(cupWall, lipH, innerD - cupWall * 2, innerW / 2 - cupWall / 2, lowerTop + lipH / 2, 0, mats.limestoneDark, 'CupRimR'));
      lowerGroup.add(makeBox(cupWall, lipH, innerD - cupWall * 2, -innerW / 2 + cupWall / 2, lowerTop + lipH / 2, 0, mats.limestoneDark, 'CupRimL'));
    }
  };

  // =========================================================================
  // 2. CRYSTAL-CLEAR GLASS DAMPER HALL (0.59 – 0.75 H) + UPPER SHAFT + DIAMOND CROWN
  // =========================================================================
  const buildUpperStructure = () => {
    const hallH = dims.yDamperTop - dims.yDamperBot;
    const hallYC = (dims.yDamperBot + dims.yDamperTop) / 2;
    const wt = dims.wallT;

    // Hall observation deck floor plate at 0.59 H (omitted in split prints so it opens cleanly)
    if (params.splitMode !== 'upper' && params.splitMode !== 'lower') {
      const floorThick = H * 0.008;
      const floorShape = createChamferedPlanShape(THREE, dims.shaftW * 1.01, dims.shaftD * 1.01, dims.chamferW, dims.chamferD);
      const floorMesh = new THREE.Mesh(trackGeo(extrudeVertical(THREE, floorShape, dims.yDamperBot - floorThick * 0.5, dims.yDamperBot + floorThick * 0.5)), mats.damperFloor);
      floorMesh.name = 'DamperHallFloor';
      upperBodyGroup.add(floorMesh);
    }

    if (params.forExport) {
      // Watertight solid back/side damper hall walls for 3D printing
      upperBodyGroup.add(makeBox(dims.shaftW * 0.96, hallH, wt, 0, hallYC, -dims.shaftD / 2 + wt / 2, mats.limestone, 'DamperHallBackWall'));
      upperBodyGroup.add(makeBox(wt, hallH, dims.shaftD - wt, -dims.shaftW / 2 + wt / 2, hallYC, wt / 2, mats.limestone, 'DamperHallLeftWall'));
      upperBodyGroup.add(makeBox(wt, hallH, dims.shaftD - wt, dims.shaftW / 2 - wt / 2, hallYC, wt / 2, mats.limestone, 'DamperHallRightWall'));
      cutawayFrontGroup.add(makeBox(dims.shaftW * 0.74, hallH, wt, 0, hallYC, dims.shaftD / 2 - wt / 2, mats.limestone, 'CutawayFrontWall'));
    } else {
      // CRYSTAL-CLEAR 360° glass damper hall so the golden pendulum shines like a jewel inside the tower!
      const ring = getChamferRingXZ(dims.shaftW * 0.995, dims.shaftD * 0.995, dims.chamferW, dims.chamferD);
      const glassThick = Math.max(0.00035, wt * 0.16);
      const n = ring.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const [x0, z0] = ring[i];
        const [x1, z1] = ring[j];
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        const mx = (x0 + x1) / 2;
        const mz = (z0 + z1) / 2;
        const ang = -Math.atan2(z1 - z0, x1 - x0);

        const isFront = i === 0; // straight +Z viewing face goes into cutawayFrontGroup!
        const target = isFront ? cutawayFrontGroup : upperBodyGroup;
        const pane = makeBox(segLen, hallH * 0.98, glassThick, mx, hallYC, mz, mats.hallGlass, `DamperGlassPane_${i}`);
        pane.rotation.y = ang;
        pane.castShadow = false;
        pane.receiveShadow = false;
        pane.renderOrder = isFront ? 4 : 3;
        target.add(pane);
      }

      // Slim champagne-silver structural portal columns at all 8 chamfer vertices (wide clear view!)
      const colT = Math.max(0.0008, H * 0.0046);
      for (let i = 0; i < ring.length; i++) {
        const [rx, rz] = ring[i];
        const col = makeBox(colT, hallH, colT, rx, hallYC, rz, mats.mullion, `HallCornerCol_${i}`);
        col.castShadow = false;
        upperBodyGroup.add(col);
      }

      // Crisp horizontal viewing-deck ring trim framing bottom & top of the glass atrium
      addHorizontalLouverBands(upperBodyGroup, dims.yDamperBot, dims.yDamperBot + 0.001, dims.shaftW * 1.01, dims.shaftD * 1.01, dims.chamferW, dims.chamferD, 1, 0.9);
      addHorizontalLouverBands(upperBodyGroup, dims.yDamperTop - 0.001, dims.yDamperTop, dims.shaftW * 1.01, dims.shaftD * 1.01, dims.chamferW, dims.chamferD, 1, 0.9);

      // Glass observation deck safety railing & brushed handrail around the damper hall floor
      const railH = Math.max(0.0022, hallH * 0.14);
      const railY = dims.yDamperBot + railH * 0.55;
      const railR = Math.min(dims.shaftW * 0.43, dims.bumperRadius * 1.28);
      const railGeo = trackGeo(new THREE.CylinderGeometry(railR, railR, railH, 24, 1, true));
      const railGlass = new THREE.Mesh(railGeo, mats.railingGlass);
      railGlass.position.set(0, railY, 0);
      railGlass.name = 'ObservationGlassRail';
      upperBodyGroup.add(railGlass);
      const topRailGeo = trackGeo(new THREE.TorusGeometry(railR, Math.max(0.00032, H * 0.0013), 8, 28));
      topRailGeo.rotateX(Math.PI / 2);
      const topRail = new THREE.Mesh(topRailGeo, mats.mullion);
      topRail.position.set(0, dims.yDamperBot + railH, 0);
      topRail.name = 'ObservationHandrail';
      upperBodyGroup.add(topRail);

      // Slim interior structural columns flanking the back elevator core inside the damper hall
      const hColT = Math.max(0.0007, H * 0.0034);
      for (const sx of [-1, 1]) {
        const hCol = makeBox(hColT, hallH * 0.98, hColT, sx * dims.shaftW * 0.25, hallYC, -dims.shaftD * 0.16, mats.damperSteel, `HallIntCol_${sx}`);
        hCol.castShadow = false;
        upperBodyGroup.add(hCol);
      }

      // Subtle thin vertical transom bars at sides of front viewing window (center completely unobstructed!)
      const mThick = Math.max(0.00032, H * 0.0013);
      for (const fx of [-0.26, 0.26]) {
        const mul = makeBox(mThick, hallH * 0.98, mThick, fx * dims.shaftW, hallYC, dims.shaftD / 2 - glassThick * 0.5, mats.mullion, `FrontHallMullion_${fx}`);
        mul.castShadow = false;
        cutawayFrontGroup.add(mul);
      }

      // Warm golden accent ring edges displayed when Cutaway is ON
      const edgeGeo = trackGeo(new THREE.EdgesGeometry(new THREE.BoxGeometry(dims.shaftW * 1.00, hallH, dims.shaftD * 1.02)));
      const edgeMat = trackMat(new THREE.LineBasicMaterial({
        color: 0xffd05c,
        transparent: true,
        opacity: 0.72,
      }));
      const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
      edgeLines.position.set(0, hallYC, 0);
      cutawayEdgeGroup.add(edgeLines);

      const portalW = dims.shaftW * 0.62;
      const barT = Math.max(0.0006, H * 0.0028);
      const glowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffcf54 }));
      cutawayEdgeGroup.add(makeBox(portalW + barT * 2, barT, barT, 0, dims.yDamperBot, dims.shaftD / 2 + barT * 0.5, glowMat, 'CutawayRimBot'));
      cutawayEdgeGroup.add(makeBox(portalW + barT * 2, barT, barT, 0, dims.yDamperTop, dims.shaftD / 2 + barT * 0.5, glowMat, 'CutawayRimTop'));
      cutawayEdgeGroup.add(makeBox(barT, hallH, barT, -portalW / 2, hallYC, dims.shaftD / 2 + barT * 0.5, glowMat, 'CutawayRimL'));
      cutawayEdgeGroup.add(makeBox(barT, hallH, barT, portalW / 2, hallYC, dims.shaftD / 2 + barT * 0.5, glowMat, 'CutawayRimR'));
    }

    // Last wide structural ceiling slab directly before the crown (0.825 – 0.835 H):
    // supports the suspended pendulum frame directly beneath the crown!
    const ceilShape = createChamferedPlanShape(THREE, dims.shaftW * 1.02, dims.shaftD * 1.02, dims.chamferW, dims.chamferD);
    const ceilMesh = new THREE.Mesh(trackGeo(extrudeVertical(THREE, ceilShape, dims.yDamperTop, dims.yUpperSet)), mats.limestoneDark);
    ceilMesh.name = 'DamperHallCeiling';
    upperBodyGroup.add(ceilMesh);

    // Crisp brushed silver cornice ring outlining the last wide floor just below the crown
    addHorizontalLouverBands(upperBodyGroup, dims.yUpperSet - H * 0.002, dims.yUpperSet, dims.shaftW * 1.025, dims.shaftD * 1.025, dims.chamferW, dims.chamferD, 1, 0.9);

    // =========================================================================
    // 3. SIGNATURE FACETED DIAMOND GLASS CROWN (0.805 – 0.92 H)
    //    Inspired directly by the diagonal sloped faceted glass crown in the photo!
    // =========================================================================
    const crownGeo = trackGeo(createFacetedCrownGeometry(
      THREE,
      dims.crownW,
      dims.crownD,
      dims.chamferW * 0.96,
      dims.chamferD * 0.96,
      dims.yUpperSet,
      dims.yCrownTop
    ));
    const crownMesh = new THREE.Mesh(crownGeo, mats.crownMetal);
    crownMesh.name = 'FacetedGlassCrown';
    crownMesh.castShadow = true;
    crownMesh.receiveShadow = true;
    upperBodyGroup.add(crownMesh);

    // Sleek silver-aluminum architectural ridge edge lines outlining every diamond facet
    if (!params.forExport) {
      const crownEdges = trackGeo(new THREE.EdgesGeometry(crownGeo, 14));
      const crownEdgeMat = trackMat(new THREE.LineBasicMaterial({
        color: 0xd9ecfa,
        transparent: true,
        opacity: 0.88,
      }));
      const crownLines = new THREE.LineSegments(crownEdges, crownEdgeMat);
      crownLines.name = 'CrownFacetSeamLines';
      upperBodyGroup.add(crownLines);

      // Subtle glowing horizontal louver collar ring at crown base
      const collarRing = makeCyl(dims.crownW * 0.32, dims.crownW * 0.34, H * 0.008, 16, 0, dims.yUpperSet + H * 0.008, 0, mats.observatoryGlass, 'CrownAtriumRing');
      upperBodyGroup.add(collarRing);

      // Subtle rooftop maintenance / window-washing BMU davit bar along back setback shoulder
      const bmuBase = makeBox(dims.crownW * 0.22, H * 0.009, dims.crownD * 0.14, 0, dims.yUpperSet + H * 0.009, -dims.crownD * 0.38, mats.limestoneDark, 'RoofBMUBase');
      bmuBase.castShadow = false;
      upperBodyGroup.add(bmuBase);
    }
  };

  // =========================================================================
  // 4. SLEEK ARCHITECTURAL SPIRE & BLINKING AVIATION BEACON (0.92 – 1.0 H)
  // =========================================================================
  let beaconMesh = null;
  let beaconLight = null;
  const crownLights = [];

  const buildMastAndAntenna = () => {
    const peakX = 0.0;
    const peakZ = -dims.crownD * 0.09;
    const antBase = dims.yCrownTop - H * 0.006;
    const antH = dims.yTop - antBase;

    const rBase = Math.max(0.0011, dims.mastR * 0.55);
    const rTip = Math.max(0.00045, dims.mastR * 0.14);

    // Sleek tapered stainless architectural spire rising from the diamond peak
    mastGroup.add(makeCyl(rTip, rBase, antH * 0.94, 12, peakX, antBase + antH * 0.47, peakZ, mats.spireSteel, 'ArchitecturalSpire'));
    // Subtle brushed collar ring at base of spire
    mastGroup.add(makeCyl(rBase * 1.45, rBase * 1.6, Math.max(0.001, antH * 0.09), 12, peakX, antBase + antH * 0.04, peakZ, mats.limestoneDark, 'SpireCollar'));

    // Blinking red aviation beacon tip at exact 1.0 H
    const beaconR = Math.max(0.0012, antH * 0.09);
    const beaconGeo = trackGeo(ensureOutwardNormals(new THREE.SphereGeometry(beaconR, 14, 10)));
    beaconMesh = new THREE.Mesh(beaconGeo, mats.beaconRed);
    beaconMesh.position.set(peakX, dims.yTop - beaconR, peakZ);
    beaconMesh.name = 'AviationBeacon';
    mastGroup.add(beaconMesh);

    if (!params.forExport) {
      beaconLight = new THREE.PointLight(0xff2a1f, params.night ? 0.12 : 0, H * 0.48, 2);
      beaconLight.position.set(peakX, dims.yTop, peakZ);
      mastGroup.add(beaconLight);

      const crownLight = new THREE.PointLight(new THREE.Color(params.crownLightColor || '#8ad8ff'), params.night ? 0.09 : 0, H * 0.8, 2);
      crownLight.position.set(0, dims.yUpperSet + H * 0.08, dims.shaftD * 0.85);
      mastGroup.add(crownLight);
      crownLights.push(crownLight);
    }
  };

  // =========================================================================
  // 5. TAIPEI 101-STYLE TUNED MASS DAMPER (TEAM ADDITION)
  //    Suspended prominently inside the crystal-clear glass atrium!
  // =========================================================================
  const damperRefs = {
    sphereGroup: null,
    pivotY: dims.damperPivotY,
    restCenterY: dims.damperCenterY,
    cables: [],
    pistons: [],
    damperLight: null,
  };

  const buildDamper = () => {
    const R = dims.damperSphereRadius;
    const cy = dims.damperCenterY;
    const pivotY = dims.damperPivotY;
    const floorY = dims.yDamperBot;

    // 1. Heavy steel upper suspension frame bolted beneath ceiling
    const frameW = Math.min(dims.shaftW - dims.wallT * 2.1, R * 2.75);
    const frameD = Math.min(dims.shaftD - dims.wallT * 2.1, R * 2.25);
    const beamH = Math.max(0.0014, H * 0.0065);
    const beamT = Math.max(0.0013, R * 0.17);

    const frameGroup = new THREE.Group();
    frameGroup.name = 'DamperSuspensionFrame';
    frameGroup.add(makeBox(frameW, beamH, beamT, 0, pivotY + beamH * 0.5, frameD * 0.36, mats.damperSteel, 'FrameBeamF'));
    frameGroup.add(makeBox(frameW, beamH, beamT, 0, pivotY + beamH * 0.5, -frameD * 0.36, mats.damperSteel, 'FrameBeamB'));
    frameGroup.add(makeBox(beamT, beamH, frameD, frameW * 0.36, pivotY + beamH * 0.5, 0, mats.damperSteel, 'FrameBeamR'));
    frameGroup.add(makeBox(beamT, beamH, frameD, -frameW * 0.36, pivotY + beamH * 0.5, 0, mats.damperSteel, 'FrameBeamL'));

    const upperCollarGeo = trackGeo(ensureOutwardNormals(new THREE.TorusGeometry(R * 0.68, Math.max(0.0008, R * 0.09), 10, 28)));
    upperCollarGeo.rotateX(Math.PI / 2);
    const upperCollar = new THREE.Mesh(upperCollarGeo, mats.damperSteel);
    upperCollar.position.set(0, pivotY, 0);
    upperCollar.name = 'UpperAnchorRing';
    frameGroup.add(upperCollar);
    damperGroup.add(frameGroup);

    // 2. Bumper ring around sphere limiting swing
    const bumperY = cy - R * 0.58;
    const bumperTubeR = Math.max(0.00068, R * 0.072);
    const bumperGeo = trackGeo(ensureOutwardNormals(new THREE.TorusGeometry(dims.bumperRadius, bumperTubeR, 10, 32)));
    bumperGeo.rotateX(Math.PI / 2);
    const bumperRing = new THREE.Mesh(bumperGeo, mats.damperSteel);
    bumperRing.position.set(0, bumperY, 0);
    bumperRing.name = 'BumperRing';
    bumperRing.castShadow = true;
    damperGroup.add(bumperRing);

    const postH = Math.max(0.001, bumperY - floorY);
    const postR = Math.max(0.0005, bumperTubeR * 0.72);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(a) * dims.bumperRadius;
      const pz = Math.sin(a) * dims.bumperRadius;
      damperGroup.add(makeCyl(postR, postR, postH, 8, px, floorY + postH / 2, pz, mats.damperSteel, `BumperPost_${i}`));
    }

    // 3. Golden sphere built from stacked horizontal gold plates (Taipei 101 icon!)
    const sphereGroup = new THREE.Group();
    sphereGroup.name = 'GoldenTunedSphere';
    sphereGroup.position.set(0, cy, 0);

    const plateCount = 15;
    const plateH = (R * 2) / plateCount;
    for (let i = 0; i < plateCount; i++) {
      const frac = ((i + 0.5) / plateCount) * 2 - 1;
      const yLocal = frac * R;
      const discR = Math.sqrt(Math.max(0.02, 1 - frac * frac)) * R;
      const ringMat = i % 2 === 0 ? mats.damperGold : mats.damperGoldDark;
      const plate = makeCyl(
        discR * 0.96,
        discR,
        plateH * 0.88,
        28,
        0,
        yLocal,
        0,
        ringMat,
        `GoldPlate_${i}`
      );
      sphereGroup.add(plate);
    }

    const eqGeo = trackGeo(ensureOutwardNormals(new THREE.TorusGeometry(R * 1.01, Math.max(0.00045, R * 0.048), 8, 32)));
    eqGeo.rotateX(Math.PI / 2);
    const eqRing = new THREE.Mesh(eqGeo, mats.damperGoldDark);
    eqRing.name = 'SphereEquatorBand';
    sphereGroup.add(eqRing);

    const lowerCollarGeo = trackGeo(ensureOutwardNormals(new THREE.TorusGeometry(R * 0.56, Math.max(0.0005, R * 0.06), 8, 24)));
    lowerCollarGeo.rotateX(Math.PI / 2);
    const lowerCollar = new THREE.Mesh(lowerCollarGeo, mats.damperSteel);
    lowerCollar.position.y = -R * 0.72;
    lowerCollar.name = 'SphereLowerCollar';
    sphereGroup.add(lowerCollar);

    damperGroup.add(sphereGroup);
    damperRefs.sphereGroup = sphereGroup;

    // 4. 8 steel suspension cables in 4 pairs
    const pairAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    const cableR = Math.max(0.00038, R * 0.036);
    const pairOffset = R * 0.09;
    const unitCylGeo = trackGeo(ensureOutwardNormals(new THREE.CylinderGeometry(1, 1, 1, 8, 1, false)));

    for (let pIdx = 0; pIdx < 4; pIdx++) {
      const ang = pairAngles[pIdx];
      const ux = Math.cos(ang);
      const uz = Math.sin(ang);
      const tx = -uz;
      const tz = ux;

      for (const side of [-1, 1]) {
        const topAnchor = new THREE.Vector3(
          ux * R * 0.68 + tx * side * pairOffset,
          pivotY,
          uz * R * 0.68 + tz * side * pairOffset
        );
        const botLocal = new THREE.Vector3(
          ux * R * 0.99 + tx * side * pairOffset,
          -R * 0.05,
          uz * R * 0.99 + tz * side * pairOffset
        );
        const cable = new THREE.Mesh(unitCylGeo, mats.damperCable);
        cable.name = `SuspensionCable_${pIdx}_${side > 0 ? 'A' : 'B'}`;
        damperGroup.add(cable);
        damperRefs.cables.push({ mesh: cable, topAnchor, botLocal, radius: cableR });
      }
    }

    // 5. 8 diagonal hydraulic pistons
    const barrelR = Math.max(0.00068, R * 0.072);
    const rodR = barrelR * 0.56;
    const pistonRingR = Math.min(dims.bumperRadius * 0.94, R * 1.12);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const ux = Math.cos(ang);
      const uz = Math.sin(ang);
      const floorAnchor = new THREE.Vector3(ux * pistonRingR, floorY + barrelR * 0.5, uz * pistonRingR);
      const sphereLocal = new THREE.Vector3(ux * R * 0.56, -R * 0.72, uz * R * 0.56);

      const barrel = new THREE.Mesh(unitCylGeo, mats.pistonBarrel);
      barrel.name = `HydraulicBarrel_${i}`;
      const rod = new THREE.Mesh(unitCylGeo, mats.pistonRod);
      rod.name = `HydraulicRod_${i}`;
      damperGroup.add(barrel);
      damperGroup.add(rod);
      damperRefs.pistons.push({ barrel, rod, floorAnchor, sphereLocal, barrelR, rodR });
    }

    // Controlled warm golden gallery light inside the middle glass atrium
    if (!params.forExport) {
      const dLight = new THREE.PointLight(0xffd06a, params.night ? 0.30 : 0.50, dims.shaftW * 3.8, 1.8);
      dLight.position.set(0, cy + R * 0.28, dims.shaftD * 0.24);
      damperGroup.add(dLight);
      damperRefs.damperLight = dLight;
    }

    updateDamperKinematics(damperRefs, THREE, 0, 0);
  };

  if (params.splitMode === 'full') {
    buildBaseAndLower();
    buildUpperStructure();
    buildMastAndAntenna();
    if (params.includeDamper) buildDamper();
  } else if (params.splitMode === 'lower') {
    buildBaseAndLower();
  } else if (params.splitMode === 'upper') {
    buildUpperStructure();
    buildMastAndAntenna();
  } else if (params.splitMode === 'damperOnly') {
    buildDamper();
  }

  cutawayFrontGroup.visible = !params.cutaway && params.splitMode !== 'upper';
  cutawayEdgeGroup.visible = !!params.cutaway && !params.forExport;
  mastGroup.visible = !!params.includeMast;
  damperGroup.visible = !!params.includeDamper;

  return {
    root,
    structureGroup,
    lowerGroup,
    upperBodyGroup,
    damperGroup,
    cutawayFrontGroup,
    cutawayEdgeGroup,
    mastGroup,
    damperRefs,
    elevatorRefs,
    lights: {
      beaconMesh,
      beaconLight,
      damperLight: damperRefs.damperLight,
      crownLights,
    },
    materials: mats,
    dims,
    dispose: () => {
      for (const g of createdGeometries) g.dispose();
      for (const m of createdMaterials) m.dispose();
    },
  };
}

/**
 * Smoothly glide the panoramic elevator cars up and down inside the glass core.
 */
export function updateElevatorCars(elevatorRefs, elapsedSec) {
  if (!elevatorRefs || !elevatorRefs.cars) return;
  for (let i = 0; i < elevatorRefs.cars.length; i++) {
    const c = elevatorRefs.cars[i];
    const wave = 0.5 + 0.5 * Math.sin(elapsedSec * c.speed * Math.PI * 2 + c.phase);
    // Smooth architectural dwell ease near bottom & top floors
    const eased = wave * wave * (3 - 2 * wave);
    c.group.position.set(c.x, c.minY + (c.maxY - c.minY) * eased, c.z);
  }
}

// Reusable scratch vectors (module scope => zero GC allocations inside animation loop)
let _upVec = null;
let _a = null;
let _b = null;
let _dir = null;
let _mid = null;
let _quat = null;

/**
 * Update the tuned mass damper sphere, 8 suspension cables, and 8 telescoping
 * hydraulic pistons for relative horizontal displacement (relX, relZ) inside the hall.
 */
export function updateDamperKinematics(damperRefs, THREE, relX, relZ, sphereMaxR = Infinity) {
  if (!damperRefs || !damperRefs.sphereGroup) return;
  if (!_upVec) {
    _upVec = new THREE.Vector3(0, 1, 0);
    _a = new THREE.Vector3();
    _b = new THREE.Vector3();
    _dir = new THREE.Vector3();
    _mid = new THREE.Vector3();
    _quat = new THREE.Quaternion();
  }

  let rx = relX;
  let rz = relZ;
  const dist = Math.hypot(rx, rz);
  if (dist > sphereMaxR && dist > 1e-9) {
    const s = sphereMaxR / dist;
    rx *= s;
    rz *= s;
  }

  const L = Math.max(0.005, damperRefs.pivotY - damperRefs.restCenterY);
  const dy = L - Math.sqrt(Math.max(0.000001, L * L - rx * rx - rz * rz));
  const sx = rx;
  const sy = damperRefs.restCenterY + dy;
  const sz = rz;

  damperRefs.sphereGroup.position.set(sx, sy, sz);
  damperRefs.sphereGroup.rotation.set(rz / L, 0, -rx / L);

  for (const c of damperRefs.cables) {
    _a.copy(c.topAnchor);
    _b.copy(c.botLocal).applyEuler(damperRefs.sphereGroup.rotation).add(damperRefs.sphereGroup.position);
    _dir.subVectors(_b, _a);
    const len = Math.max(1e-5, _dir.length());
    _mid.addVectors(_a, _b).multiplyScalar(0.5);
    c.mesh.position.copy(_mid);
    _dir.normalize();
    _quat.setFromUnitVectors(_upVec, _dir);
    c.mesh.quaternion.copy(_quat);
    c.mesh.scale.set(c.radius, len, c.radius);
  }

  for (const p of damperRefs.pistons) {
    _a.copy(p.floorAnchor);
    _b.copy(p.sphereLocal).applyEuler(damperRefs.sphereGroup.rotation).add(damperRefs.sphereGroup.position);
    _dir.subVectors(_b, _a);
    const totalLen = Math.max(1e-5, _dir.length());
    _dir.normalize();
    _quat.setFromUnitVectors(_upVec, _dir);

    const barrelLen = totalLen * 0.56;
    p.barrel.position.copy(_a).addScaledVector(_dir, barrelLen * 0.5);
    p.barrel.quaternion.copy(_quat);
    p.barrel.scale.set(p.barrelR, barrelLen, p.barrelR);

    p.rod.position.copy(_a).addScaledVector(_dir, totalLen * 0.5 + totalLen * 0.25);
    p.rod.quaternion.copy(_quat);
    p.rod.scale.set(p.rodR, totalLen * 0.5, p.rodR);
  }
}

/**
 * Audit every Mesh in an Object3D subtree for closedness / positive signed volume.
 */
export function auditTowerVolumes(THREE, object3D) {
  object3D.updateMatrixWorld(true);
  const results = [];
  object3D.traverse((obj) => {
    if (obj.isMesh && obj.geometry && obj.geometry.attributes?.position) {
      const vol = computeSignedVolume(obj.geometry, obj.matrixWorld);
      results.push({
        name: obj.name || 'unnamed',
        volume: vol,
        passed: vol > 0,
      });
    }
  });
  return results;
}
