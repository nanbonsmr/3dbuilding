import * as THREE from 'three';

/**
 * Deterministic PRNG so city lights, trees, and facade textures never flicker.
 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ProceduralTextures {
  limestoneAlbedo: THREE.CanvasTexture;
  limestoneBump: THREE.CanvasTexture;
  windowDay: THREE.CanvasTexture;
  windowNight: THREE.CanvasTexture;
  cityFacades: Array<{ albedo: THREE.CanvasTexture; nightEmissive: THREE.CanvasTexture }>;
  streetMap: THREE.CanvasTexture;
  waterMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const all: THREE.Texture[] = [];
  const prep = (c: HTMLCanvasElement, isColor: boolean, rx = 1, ry = 1) => {
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    all.push(tex);
    return tex;
  };

  // 1. Sleek dark architectural granite / panel texture for podium
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 256;
  stoneCanvas.height = 256;
  const sctx = stoneCanvas.getContext('2d')!;
  const rand = mulberry32(2026);
  sctx.fillStyle = '#2d3744';
  sctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    for (let x = 0; x < 256; x += 48) {
      const shade = Math.floor((rand() - 0.5) * 14);
      sctx.fillStyle = `rgb(${44 + shade},${54 + shade},${67 + shade})`;
      sctx.fillRect(x + 1, y + 1, 46, 22);
    }
  }
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    bctx.fillStyle = '#606060';
    bctx.fillRect(0, y, 256, 2);
  }
  const limestoneAlbedo = prep(stoneCanvas, true, 1, 1);
  const limestoneBump = prep(bumpCanvas, false, 1, 1);

  // 2. Hero tower blue-teal curtain wall glass texture with crisp horizontal silver bands
  const winDayCanvas = document.createElement('canvas');
  winDayCanvas.width = 256;
  winDayCanvas.height = 512;
  const wdCtx = winDayCanvas.getContext('2d')!;
  const winNightCanvas = document.createElement('canvas');
  winNightCanvas.width = 256;
  winNightCanvas.height = 512;
  const wnCtx = winNightCanvas.getContext('2d')!;

  const glassGrad = wdCtx.createLinearGradient(0, 0, 0, 512);
  glassGrad.addColorStop(0, '#367ba3');
  glassGrad.addColorStop(0.5, '#194d6e');
  glassGrad.addColorStop(1, '#0e2d45');
  wdCtx.fillStyle = glassGrad;
  wdCtx.fillRect(0, 0, 256, 512);

  wnCtx.fillStyle = '#000000';
  wnCtx.fillRect(0, 0, 256, 512);

  const wRand = mulberry32(443);
  const cols = 14;
  const rows = 30;
  const cw = 256 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    // Crisp light-silver horizontal spandrel louver strip
    wdCtx.fillStyle = 'rgba(182, 206, 224, 0.72)';
    wdCtx.fillRect(0, r * rh, 256, 3.5);
    for (let c = 0; c < cols; c++) {
      const gx = c * cw + 1.5;
      const gy = r * rh + 4;
      const gw = cw - 2.5;
      const gh = rh - 5;
      const skyTint = wRand();
      wdCtx.fillStyle = skyTint > 0.68
        ? 'rgba(130, 192, 226, 0.25)'
        : skyTint > 0.3
          ? 'rgba(12, 42, 68, 0.36)'
          : 'rgba(255, 255, 255, 0.06)';
      wdCtx.fillRect(gx, gy, gw, gh);
      // Subtle crisp vertical frame divider per window bay
      wdCtx.fillStyle = 'rgba(15, 32, 48, 0.42)';
      wdCtx.fillRect(c * cw, r * rh + 3.5, 1.2, rh - 3.5);
      // Realistic scattered night office windows (mostly dark, some warm/cool lit offices)
      const litRoll = wRand();
      if (litRoll > 0.68) {
        wnCtx.fillStyle = litRoll > 0.90 ? '#a8d4f5' : litRoll > 0.78 ? '#ffd891' : '#c9a66b';
        wnCtx.fillRect(gx + 0.5, gy + 1.2, gw - 1, gh - 2.4);
      }
    }
  }
  const windowDay = prep(winDayCanvas, true, 1, 1);
  const windowNight = prep(winNightCanvas, true, 1, 1);

  // 3. Modern city skyline facade palettes matching the reference photo:
  //    [0] Cool blue-silver glass skyscraper
  //    [1] Pale teal-steel glass office tower
  //    [2] Warm terracotta / sandstone modern residential tower
  //    [3] Crisp white modern commercial courtyard building
  const palettes = [
    { wall: '#3e6a8d', trim: '#92b4ce', winOff: '#1b3e59', horiz: true, cols: 10, rows: 22, seed: 101 },
    { wall: '#5e819a', trim: '#aec5d6', winOff: '#274863', horiz: true, cols: 8, rows: 18, seed: 202 },
    { wall: '#a16c48', trim: '#c79c7b', winOff: '#242c36', horiz: false, cols: 6, rows: 14, seed: 303 },
    { wall: '#bac4ce', trim: '#dde4ea', winOff: '#293b4d', horiz: true, cols: 10, rows: 7, seed: 404 },
  ];
  const cityFacades = palettes.map((pal) => {
    const fc = document.createElement('canvas');
    fc.width = 256;
    fc.height = 256;
    const fctx = fc.getContext('2d')!;
    const nc = document.createElement('canvas');
    nc.width = 256;
    nc.height = 256;
    const nctx = nc.getContext('2d')!;
    const r = mulberry32(pal.seed);

    fctx.fillStyle = pal.wall;
    fctx.fillRect(0, 0, 256, 256);
    nctx.fillStyle = '#000000';
    nctx.fillRect(0, 0, 256, 256);

    const cellW = 256 / pal.cols;
    const cellH = 256 / pal.rows;
    for (let y = 0; y < pal.rows; y++) {
      fctx.fillStyle = pal.trim;
      fctx.fillRect(0, y * cellH, 256, pal.horiz ? 3.5 : 2);
      for (let x = 0; x < pal.cols; x++) {
        const padX = pal.horiz ? 2 : 5;
        const padY = pal.horiz ? 4.5 : 4;
        const px = x * cellW + padX;
        const py = y * cellH + padY;
        const pw = cellW - padX * 2;
        const ph = cellH - padY * 1.5;
        const glint = r();
        fctx.fillStyle = glint > 0.72 && pal.horiz ? '#73a4c7' : pal.winOff;
        fctx.fillRect(px, py, pw, ph);
        if (r() > 0.56) {
          nctx.fillStyle = r() > 0.4 ? '#ffdfa0' : '#cce9ff';
          nctx.fillRect(px, py, pw, ph);
        }
      }
    }
    return {
      albedo: prep(fc, true, 1, 1),
      nightEmissive: prep(nc, true, 1, 1),
    };
  });

  // 4. Modern bright concrete city plaza, landscaped greens, boulevards & curving drop-off court
  const st = document.createElement('canvas');
  st.width = 512;
  st.height = 512;
  const stCtx = st.getContext('2d')!;
  // Richer realistic urban concrete base (prevents chalky whiteout under bright sun)
  stCtx.fillStyle = '#9aa3ac';
  stCtx.fillRect(0, 0, 512, 512);

  // Clean dark slate-grey asphalt avenues
  stCtx.fillStyle = '#404a55';
  stCtx.fillRect(216, 0, 52, 512);
  stCtx.fillRect(0, 326, 512, 46);
  stCtx.fillRect(362, 0, 44, 512);

  // Crisp lane markings
  stCtx.fillStyle = '#d4dce3';
  for (let i = 0; i < 512; i += 28) {
    stCtx.fillRect(241, i, 2.5, 14);
    stCtx.fillRect(383, i, 2.5, 14);
    stCtx.fillRect(i, 348, 14, 2.5);
  }

  // Landscaped central plaza court around the hero tower
  stCtx.fillStyle = '#899e86';
  stCtx.beginPath();
  stCtx.arc(256, 256, 98, 0, Math.PI * 2);
  stCtx.fill();
  stCtx.fillStyle = '#adb6be';
  stCtx.beginPath();
  stCtx.arc(256, 256, 76, 0, Math.PI * 2);
  stCtx.fill();
  stCtx.strokeStyle = '#6f7c89';
  stCtx.lineWidth = 3;
  stCtx.stroke();

  // Rich emerald manicured lawn park beds framing the tower base
  const drawLawn = (x: number, y: number, w: number, h: number) => {
    stCtx.fillStyle = '#3b6a30';
    stCtx.fillRect(x, y, w, h);
    stCtx.fillStyle = '#4f823e';
    stCtx.fillRect(x + 4, y + 4, w - 8, h - 8);
  };
  drawLawn(168, 286, 56, 34);
  drawLawn(288, 286, 56, 34);
  drawLawn(158, 198, 34, 72);
  drawLawn(318, 198, 34, 72);
  drawLawn(288, 382, 62, 52);

  // Curving pale stone drop-off driveway apron in front of lobby
  stCtx.strokeStyle = '#cfd7de';
  stCtx.lineWidth = 10;
  stCtx.beginPath();
  stCtx.arc(256, 336, 48, Math.PI * 1.1, Math.PI * 1.9);
  stCtx.stroke();

  // Subtle pedestrian paving lines
  stCtx.strokeStyle = 'rgba(72, 84, 96, 0.25)';
  stCtx.lineWidth = 1;
  for (let i = 180; i <= 332; i += 19) {
    stCtx.beginPath();
    stCtx.moveTo(i, 180);
    stCtx.lineTo(i, 332);
    stCtx.stroke();
  }
  const streetMap = prep(st, true, 1, 1);

  // 5. Shimmering river water ripple texture
  const wc = document.createElement('canvas');
  wc.width = 256;
  wc.height = 256;
  const wctx = wc.getContext('2d')!;
  wctx.fillStyle = '#7da9c9';
  wctx.fillRect(0, 0, 256, 256);
  const rwRand = mulberry32(991);
  for (let i = 0; i < 420; i++) {
    const wx = rwRand() * 256;
    const wy = rwRand() * 256;
    const wl = 12 + rwRand() * 34;
    wctx.fillStyle = rwRand() > 0.45 ? 'rgba(218, 240, 255, 0.26)' : 'rgba(65, 114, 148, 0.22)';
    wctx.fillRect(wx, wy, wl, 2);
  }
  const waterMap = prep(wc, true, 3, 8);

  // 6. Soft radial contact shadow
  const sh = document.createElement('canvas');
  sh.width = 128;
  sh.height = 128;
  const shCtx = sh.getContext('2d')!;
  const grad = shCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, 'rgba(16, 28, 42, 0.48)');
  grad.addColorStop(0.55, 'rgba(16, 28, 42, 0.18)');
  grad.addColorStop(1, 'rgba(16, 28, 42, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(sh);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  all.push(contactShadow);

  return {
    limestoneAlbedo,
    limestoneBump,
    windowDay,
    windowNight,
    cityFacades,
    streetMap,
    waterMap,
    contactShadow,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}

/**
 * Bright, crisp cerulean blue daytime sky gradient (matching the attached city photo)
 * smoothly transitioning to a calm cobalt twilight at night.
 */
export function createSkyDome(radius = 3.2) {
  const geo = new THREE.SphereGeometry(radius, 28, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2870b5) },
      horizonColor: { value: new THREE.Color(0xaed3ee) },
      bottomColor: { value: new THREE.Color(0x7c97ad) },
      sunDir: { value: new THREE.Vector3(0.55, 0.52, -0.4).normalize() },
      sunIntensity: { value: 0.22 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform float sunIntensity;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        vec3 col = h >= 0.0
          ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.46))
          : mix(horizonColor, bottomColor, pow(clamp(-h, 0.0, 1.0), 0.5));
        float sunGlow = pow(max(dot(dir, sunDir), 0.0), 18.0);
        col += vec3(1.0, 0.96, 0.88) * sunGlow * sunIntensity;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SkyDome';
  return {
    mesh,
    setNight: (night: boolean) => {
      if (night) {
        mat.uniforms.topColor.value.setHex(0x030814);
        mat.uniforms.horizonColor.value.setHex(0x0d1b30);
        mat.uniforms.bottomColor.value.setHex(0x050a14);
        mat.uniforms.sunIntensity.value = 0.0;
      } else {
        mat.uniforms.topColor.value.setHex(0x2870b5);
        mat.uniforms.horizonColor.value.setHex(0xaed3ee);
        mat.uniforms.bottomColor.value.setHex(0x7c97ad);
        mat.uniforms.sunIntensity.value = 0.22;
      }
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Helper to create a clean flush-seated gabled/angled glass prism cap (NO floating skewed boxes!).
 */
function addAngledRoofCap(
  group: THREE.Group,
  mats: THREE.Material[],
  geos: THREE.BufferGeometry[],
  mat: THREE.Material,
  x: number,
  yBase: number,
  z: number,
  w: number,
  d: number,
  capH: number
) {
  const s = new THREE.Shape();
  s.moveTo(-w * 0.5, 0);
  s.lineTo(w * 0.5, 0);
  s.lineTo(0, capH);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  geos.push(geo);
  const cap = new THREE.Mesh(geo, mat);
  cap.position.set(x, yBase, z);
  cap.castShadow = true;
  cap.receiveShadow = true;
  group.add(cap);
  void mats;
}

/**
 * Vibrant modern waterfront city inspired by the attached image:
 * - Sleek blue-silver angled glass skyscrapers
 * - Warm terracotta/sandstone mid-rise residential blocks
 * - Crisp white modern courtyard buildings
 * - Landscaped green plaza trees, lawn islands, and red plaza banners
 * - Shimmering riverfront along the right edge receding into sky haze
 */
export function buildCityBlock(textures: ProceduralTextures, H: number) {
  const group = new THREE.Group();
  group.name = 'ModernWaterfrontCity';
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };

  // Wide seamless urban ground plane receding cleanly into hazy cerulean sky fog
  const farGroundGeo = trackGeo(new THREE.CircleGeometry(3.8, 56));
  farGroundGeo.rotateX(-Math.PI / 2);
  const farGroundMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x73808c,
    roughness: 0.92,
    metalness: 0.04,
  }));
  const farGround = new THREE.Mesh(farGroundGeo, farGroundMat);
  farGround.position.y = -0.0006;
  farGround.receiveShadow = true;
  group.add(farGround);

  // Textured central modern plaza, boulevards & lawn beds
  const blockGeo = trackGeo(new THREE.PlaneGeometry(0.92, 0.92));
  blockGeo.rotateX(-Math.PI / 2);
  const blockMat = trackMat(new THREE.MeshStandardMaterial({
    map: textures.streetMap,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  }));
  const block = new THREE.Mesh(blockGeo, blockMat);
  block.position.y = 0.0002;
  block.receiveShadow = true;
  group.add(block);

  // Shimmering waterfront river clearly visible along the right side (+X) like the reference photo!
  const riverGeo = trackGeo(new THREE.PlaneGeometry(1.15, 3.6));
  riverGeo.rotateX(-Math.PI / 2);
  const riverMat = trackMat(new THREE.MeshPhysicalMaterial({
    map: textures.waterMap,
    color: 0x5c96be,
    roughness: 0.14,
    metalness: 0.36,
    clearcoat: 0.9,
    clearcoatRoughness: 0.10,
  }));
  const river = new THREE.Mesh(riverGeo, riverMat);
  river.position.set(0.76, 0.0005, -0.32);
  river.rotation.y = 0.08;
  group.add(river);

  // Clean concrete waterfront embankment wall separating avenue from river
  const boxUnit = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const bankMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xaab4be, roughness: 0.8, metalness: 0.06 }));
  const bank = new THREE.Mesh(boxUnit, bankMat);
  bank.scale.set(0.028, 0.005, 2.8);
  bank.position.set(0.29, 0.002, -0.3);
  bank.rotation.y = 0.08;
  group.add(bank);

  // Distant sleek white waterfront bridge across the river
  const bridgeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9e3ec, roughness: 0.55, metalness: 0.25 }));
  const bridgeDeck = new THREE.Mesh(boxUnit, bridgeMat);
  bridgeDeck.scale.set(0.68, 0.0038, 0.022);
  bridgeDeck.position.set(0.56, 0.012, -0.62);
  group.add(bridgeDeck);
  for (const bx of [0.39, 0.61]) {
    const pylon = new THREE.Mesh(boxUnit, bridgeMat);
    pylon.scale.set(0.008, 0.042, 0.026);
    pylon.position.set(bx, 0.022, -0.62);
    group.add(pylon);
  }

  // Modern city facade materials (day/night emissive lights)
  const buildingMats = textures.cityFacades.map((cf, i) =>
    trackMat(new THREE.MeshStandardMaterial({
      map: cf.albedo,
      color: 0xffffff,
      roughness: i < 2 ? 0.24 : 0.68,
      metalness: i < 2 ? 0.58 : 0.10,
      emissive: new THREE.Color(i < 2 ? 0xffe4ad : 0xffcd85),
      emissiveMap: cf.nightEmissive,
      emissiveIntensity: 0.0,
    }))
  );
  const glassTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c89aa, roughness: 0.22, metalness: 0.72 }));
  const roofLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa5b0, roughness: 0.84, metalness: 0.08 }));
  const roofTerracottaMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8a5b3c, roughness: 0.84, metalness: 0.06 }));
  const redAccentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb8242e, roughness: 0.42, metalness: 0.25 }));

  // Placement layout inspired directly by the attached photo:
  // Hero glass tower at (0,0) completely unobstructed at its base, dramatic twin gabled glass towers behind-right,
  // warm terracotta mid-rises mid-right, white courtyard building right, rich distant skyline band!
  const defs: Array<[number, number, number, number, number, number, 'flat' | 'angled' | 'stepped']> = [
    // Iconic twin sleek blue-silver gabled glass towers behind-right (echoing reference!)
    [0.095, -0.21, 0.058, 0.054, 0.66, 1, 'angled'],
    [0.145, -0.23, 0.048, 0.048, 0.60, 0, 'angled'],
    // Warm terracotta / burnt-orange modern residential towers right-midground!
    [0.125, -0.09, 0.054, 0.048, 0.40, 2, 'stepped'],
    [0.175, -0.02, 0.050, 0.046, 0.30, 2, 'stepped'],
    [0.085, -0.14, 0.046, 0.044, 0.34, 0, 'flat'],
    // Modern low-rise glass commercial podium offset right so hero tower base is 100% visible!
    [0.145, 0.06, 0.072, 0.042, 0.13, 0, 'flat'],
    // White modern courtyard commercial complex near the waterfront right
    [0.245, 0.10, 0.078, 0.066, 0.15, 3, 'flat'],
    [0.255, -0.12, 0.052, 0.054, 0.25, 1, 'angled'],
    [0.240, -0.26, 0.058, 0.052, 0.33, 0, 'flat'],
    // Left flank modern residential + office towers
    [-0.135, -0.12, 0.062, 0.056, 0.38, 2, 'stepped'],
    [-0.165, 0.02, 0.060, 0.058, 0.27, 0, 'angled'],
    [-0.155, 0.14, 0.056, 0.052, 0.18, 3, 'flat'],
    [-0.255, -0.06, 0.062, 0.056, 0.33, 2, 'flat'],
    [-0.265, 0.11, 0.056, 0.054, 0.22, 0, 'angled'],
    // Rich back skyline horizon band receding into hazy blue sky
    [-0.06, -0.24, 0.064, 0.056, 0.44, 1, 'flat'],
    [-0.20, -0.26, 0.068, 0.060, 0.48, 0, 'angled'],
    [0.01, -0.34, 0.072, 0.062, 0.50, 0, 'angled'],
    [-0.14, -0.38, 0.076, 0.064, 0.39, 3, 'flat'],
    [0.20, -0.38, 0.072, 0.060, 0.46, 1, 'flat'],
    [-0.32, -0.25, 0.076, 0.068, 0.31, 1, 'flat'],
    [-0.38, -0.04, 0.070, 0.066, 0.26, 3, 'flat'],
    [-0.44, -0.24, 0.082, 0.066, 0.24, 0, 'flat'],
    [-0.28, -0.45, 0.088, 0.068, 0.34, 1, 'angled'],
    [-0.04, -0.49, 0.092, 0.072, 0.32, 2, 'flat'],
    [0.12, -0.52, 0.086, 0.068, 0.37, 0, 'angled'],
    // Distant skyline across the river
    [0.62, -0.45, 0.076, 0.064, 0.35, 1, 'flat'],
    [0.72, -0.32, 0.068, 0.058, 0.40, 0, 'angled'],
    [0.78, -0.52, 0.088, 0.068, 0.28, 3, 'flat'],
  ];

  for (const [x, z, w, d, hFrac, mIdx, style] of defs) {
    const bh = hFrac * H;
    const bMesh = new THREE.Mesh(boxUnit, buildingMats[mIdx]);
    bMesh.scale.set(w, bh, d);
    bMesh.position.set(x, bh / 2, z);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    group.add(bMesh);

    if (style === 'angled') {
      addAngledRoofCap(group, mats, geos, glassTrimMat, x, bh, z, w, d, bh * 0.11);
    } else if (style === 'stepped') {
      const cap = new THREE.Mesh(boxUnit, mIdx === 2 ? roofTerracottaMat : roofLightMat);
      cap.scale.set(w * 0.72, bh * 0.09, d * 0.74);
      cap.position.set(x, bh + bh * 0.045, z);
      group.add(cap);
    } else {
      const parapet = new THREE.Mesh(boxUnit, roofLightMat);
      parapet.scale.set(w * 1.03, 0.0028, d * 1.03);
      parapet.position.set(x, bh + 0.0014, z);
      parapet.receiveShadow = true;
      group.add(parapet);
    }
  }

  // Tall slim red plaza accent banners/sculptures right along the front approach (echoing the photo!)
  for (const [bx, bz] of [[-0.036, 0.092], [0.036, 0.092], [0.072, 0.088]]) {
    const banner = new THREE.Mesh(boxUnit, redAccentMat);
    banner.scale.set(0.0036, 0.022, 0.0036);
    banner.position.set(bx, 0.011, bz);
    group.add(banner);
  }

  // Instanced landscaped plaza & avenue trees (lush deep olive/emerald crowns + slim trunks!)
  const treeCoords: Array<[number, number, number]> = [
    [-0.088, 0.068, 1.05], [-0.072, 0.094, 0.9], [-0.096, 0.012, 1.15],
    [-0.092, -0.052, 1.0], [0.078, 0.092, 0.95], [0.088, 0.015, 1.1],
    [-0.028, 0.125, 0.85], [0.048, 0.125, 0.92], [0.155, 0.098, 1.0],
    [0.185, 0.115, 0.88], [0.205, 0.042, 0.95], [0.205, -0.048, 1.08],
    [0.242, 0.145, 1.02], [0.275, 0.025, 0.9], [0.272, -0.08, 1.05],
    [0.272, -0.18, 0.96], [-0.118, 0.105, 1.12], [-0.115, -0.09, 0.95],
    [-0.195, 0.085, 1.05], [-0.215, -0.16, 1.0], [0.155, 0.165, 0.92],
    [0.195, 0.185, 1.04], [-0.085, 0.175, 0.98], [-0.045, 0.195, 0.88],
    [0.265, 0.195, 0.96], [0.305, 0.195, 1.05], [0.308, 0.255, 0.92],
    [0.115, 0.215, 0.86], [-0.145, 0.215, 1.0],
  ];

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.0014, 0.0022, 0.011, 7));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b3b2e, roughness: 0.9, metalness: 0.02 }));
  const canopyGeo = trackGeo(new THREE.IcosahedronGeometry(0.0088, 1));
  const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02 }));

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCoords.length);
  trunks.frustumCulled = false;
  canopies.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const cRand = mulberry32(777);
  const tint = new THREE.Color();
  treeCoords.forEach(([tx, tz, sc], idx) => {
    const s = sc * (0.9 + cRand() * 0.25);
    dummy.position.set(tx, 0.0055 * s, tz);
    dummy.scale.set(s, s, s);
    dummy.rotation.set(0, cRand() * Math.PI * 2, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tx, 0.0138 * s, tz);
    dummy.scale.set(s * 1.15, s * 0.92, s * 1.05);
    dummy.updateMatrix();
    canopies.setMatrixAt(idx, dummy.matrix);

    tint.setHSL(0.25 + (cRand() - 0.5) * 0.05, 0.42 + cRand() * 0.14, 0.21 + cRand() * 0.08);
    canopies.setColorAt(idx, tint);
  });
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  group.add(trunks);
  group.add(canopies);

  return {
    group,
    riverTexture: textures.waterMap,
    setNight: (night: boolean) => {
      for (const m of buildingMats) {
        (m as THREE.MeshStandardMaterial).emissiveIntensity = night ? 0.26 : 0.0;
      }
      blockMat.color.setHex(night ? 0x1b2430 : 0xffffff);
      farGroundMat.color.setHex(night ? 0x0b121c : 0x73808c);
      riverMat.color.setHex(night ? 0x0d1b2e : 0x5c96be);
      riverMat.roughness = night ? 0.26 : 0.14;
      bankMat.color.setHex(night ? 0x1d2733 : 0xaab4be);
      canopyMat.color.setHex(night ? 0x1e2c20 : 0xffffff);
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Scaled desk fan model (kept for compatibility if needed).
 */
export function buildDeskFan(H: number) {
  const group = new THREE.Group();
  group.name = 'DeskFan';
  return { group, rotor: new THREE.Group(), dispose: () => {} };
}
