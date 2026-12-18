import * as THREE from 'three';

export interface InteractiveMeta {
  interactive: true;
  kind: 'car' | 'person' | 'lamp' | 'ferry' | 'damper_visitor' | 'lobby_visitor' | 'office_worker';
  title: string;
  detail: string;
}

export interface CityLifeHandle {
  group: THREE.Group;
  stars: THREE.Points;
  interactiveObjects: THREE.Object3D[];
  update: (elapsedSec: number, dt: number, night: boolean, lampBoost: boolean) => void;
  setNight: (night: boolean, lampBoost: boolean) => void;
  dispose: () => void;
}

function makeLightPoolTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255, 214, 130, 0.85)');
  g.addColorStop(0.45, 'rgba(255, 190, 95, 0.28)');
  g.addColorStop(1, 'rgba(255, 180, 70, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHeadlightConeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 58, 1, 32, 30, 32);
  g.addColorStop(0, 'rgba(255, 244, 200, 0.85)');
  g.addColorStop(0.5, 'rgba(255, 232, 165, 0.22)');
  g.addColorStop(1, 'rgba(255, 220, 140, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(22, 62);
  ctx.lineTo(42, 62);
  ctx.lineTo(62, 4);
  ctx.lineTo(2, 4);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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

/**
 * Builds the living, interactive urban environment around the hero tower:
 * - Animated cars with warm headlights, light cones & red taillights
 * - Walking pedestrians on the plaza promenade, sidewalks & river boardwalk
 * - Streetlamps with glowing heads & warm ground light pools at night
 * - Traffic signals, park benches, blinking rooftop beacons, drifting river ferry
 * - Subtle twinkling starfield visible in dark mode
 */
export function buildCityLife(cityHScale: number): CityLifeHandle {
  const group = new THREE.Group();
  group.name = 'InteractiveCityLife';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const interactiveObjects: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };

  const rand = mulberry32(2099);
  const unitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const poolTex = makeLightPoolTexture();
  const coneTex = makeHeadlightConeTexture();
  texs.push(poolTex, coneTex);

  // Shared materials
  const wheelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.9, metalness: 0.1 }));
  const cabGlassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26445e, roughness: 0.15, metalness: 0.65 }));
  const headlightMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xfff7dc,
    emissive: 0xffe6a6,
    emissiveIntensity: 0.15,
    roughness: 0.2,
  }));
  const taillightMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd92626,
    emissive: 0xff2218,
    emissiveIntensity: 0.15,
    roughness: 0.25,
  }));
  const coneMat = trackMat(new THREE.MeshBasicMaterial({
    map: coneTex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const lampPoleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x242c36, roughness: 0.48, metalness: 0.72 }));
  const lampBulbMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xfff0c8,
    emissive: 0xffbe5c,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  }));
  const lampPoolMat = trackMat(new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const roofBeaconMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd62828,
    emissive: 0xff2a1f,
    emissiveIntensity: 0.0,
    roughness: 0.3,
  }));
  const benchWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.82, metalness: 0.08 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdcb89b, roughness: 0.75, metalness: 0.05 }));

  const carPalette = [0xc93b32, 0x2d6aa3, 0xd8dce0, 0x3b434d, 0xe0aa2b, 0x3f7862, 0x80503e];
  const carMats = carPalette.map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.32, metalness: 0.52 }))
  );

  // =========================================================================
  // 1. MOVING CARS (cross avenue, waterfront avenue, central plaza loop)
  // =========================================================================
  interface CarAgent {
    obj: THREE.Group;
    mode: 'line' | 'circle';
    axis?: 'x' | 'z';
    lanePos?: number;
    pos: number;
    minP?: number;
    maxP?: number;
    dir: number;
    radius?: number;
    angle: number;
    speed: number;
  }
  const cars: CarAgent[] = [];
  const coneGeo = trackGeo(new THREE.PlaneGeometry(0.017, 0.032));
  coneGeo.rotateX(-Math.PI / 2);

  const createCar = (colorIdx: number, label: string, detail: string) => {
    const car = new THREE.Group();
    const len = 0.0125;
    const wid = 0.0058;
    const bodyH = 0.0028;

    const body = new THREE.Mesh(unitBox, carMats[colorIdx % carMats.length]);
    body.scale.set(wid, bodyH, len);
    body.position.y = 0.0024;
    car.add(body);

    const cabin = new THREE.Mesh(unitBox, cabGlassMat);
    cabin.scale.set(wid * 0.84, bodyH * 0.82, len * 0.52);
    cabin.position.set(0, 0.0046, -len * 0.04);
    car.add(cabin);

    // 4 wheels
    for (const sx of [-0.46, 0.46]) {
      for (const sz of [-0.30, 0.30]) {
        const w = new THREE.Mesh(unitBox, wheelMat);
        w.scale.set(0.0012, 0.0018, 0.0022);
        w.position.set(sx * wid, 0.0010, sz * len);
        car.add(w);
      }
    }

    // Dual front headlights (+Z is forward)
    for (const sx of [-0.32, 0.32]) {
      const hl = new THREE.Mesh(unitBox, headlightMat);
      hl.scale.set(0.0013, 0.0009, 0.0006);
      hl.position.set(sx * wid, 0.0025, len * 0.51);
      car.add(hl);
    }
    // Dual rear taillights (-Z is rear)
    for (const sx of [-0.32, 0.32]) {
      const tl = new THREE.Mesh(unitBox, taillightMat);
      tl.scale.set(0.0013, 0.0008, 0.0006);
      tl.position.set(sx * wid, 0.0025, -len * 0.51);
      car.add(tl);
    }
    // Subtle ground headlight beam cone (fades in only at night)
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(0, 0.0008, len * 0.5 + 0.010);
    car.add(cone);

    car.userData = {
      interactive: true,
      kind: 'car',
      title: label,
      detail,
    } satisfies InteractiveMeta;
    // Also tag child meshes so raycaster hit on any part resolves cleanly
    car.traverse((ch) => {
      ch.userData = car.userData;
    });
    interactiveObjects.push(car);
    group.add(car);
    return car;
  };

  // Horizontal front avenue (z = +0.160 eastbound, +0.175 westbound)
  const crossNames = ['Commuter Sedan', 'City Taxi', 'Electric SUV', 'Night Cruiser', 'Compact EV'];
  for (let i = 0; i < 6; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const car = createCar(
      i,
      crossNames[i % crossNames.length],
      dir > 0 ? 'Heading east along Grand Avenue' : 'Heading west along Grand Avenue'
    );
    cars.push({
      obj: car,
      mode: 'line',
      axis: 'x',
      lanePos: dir > 0 ? 0.176 : 0.158,
      pos: -0.38 + i * 0.14,
      minP: -0.44,
      maxP: 0.42,
      dir,
      angle: 0,
      speed: 0.036 + (i % 3) * 0.009,
    });
  }

  // Waterfront vertical avenue (x = +0.214 northbound, +0.232 southbound)
  for (let i = 0; i < 6; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const car = createCar(
      i + 2,
      i % 3 === 0 ? 'Waterfront Taxi' : 'Harbor Coupe',
      dir > 0 ? 'Cruising south by the riverfront' : 'Cruising north by the riverfront'
    );
    cars.push({
      obj: car,
      mode: 'line',
      axis: 'z',
      lanePos: dir > 0 ? 0.216 : 0.234,
      pos: -0.36 + i * 0.13,
      minP: -0.42,
      maxP: 0.42,
      dir,
      angle: 0,
      speed: 0.032 + (i % 3) * 0.008,
    });
  }

  // Gentle circular drop-off loop right around the front tower plaza (r = 0.068)
  for (let i = 0; i < 3; i++) {
    const car = createCar(
      i === 0 ? 4 : i === 1 ? 2 : 3,
      i === 0 ? 'Lobby Taxi' : 'Plaza Drop-off Car',
      'Circling the main tower drop-off court'
    );
    cars.push({
      obj: car,
      mode: 'circle',
      radius: 0.068,
      pos: 0,
      dir: 1,
      angle: (i / 3) * Math.PI * 2,
      speed: 0.34,
    });
  }

  // =========================================================================
  // 2. WALKING PEDESTRIANS (humans on plaza, sidewalks & river promenade)
  // =========================================================================
  interface PersonAgent {
    obj: THREE.Group;
    mode: 'line' | 'circle';
    axis?: 'x' | 'z';
    lanePos?: number;
    pos: number;
    minP?: number;
    maxP?: number;
    dir: number;
    radius?: number;
    angle: number;
    speed: number;
    bobPhase: number;
  }
  const people: PersonAgent[] = [];
  const coatPalette = [0x3d5c78, 0xb84a3e, 0xd49c3d, 0x3b6e52, 0x62507d, 0xd6d9de, 0x2c323b, 0x995d3d];
  const coatMats = coatPalette.map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85, metalness: 0.04 }))
  );
  const headGeo = trackGeo(new THREE.SphereGeometry(0.00125, 8, 6));
  const torsoGeo = trackGeo(new THREE.CylinderGeometry(0.0010, 0.00135, 0.0042, 7));

  const createPedestrian = (idx: number, title: string, detail: string) => {
    const p = new THREE.Group();
    const torso = new THREE.Mesh(torsoGeo, coatMats[idx % coatMats.length]);
    torso.position.y = 0.0031;
    p.add(torso);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 0.0063;
    p.add(head);
    p.userData = { interactive: true, kind: 'person', title, detail } satisfies InteractiveMeta;
    p.traverse((ch) => { ch.userData = p.userData; });
    interactiveObjects.push(p);
    group.add(p);
    return p;
  };

  // Plaza promenade walkers (14 humans circling inside & outside the drop-off ring)
  for (let i = 0; i < 14; i++) {
    const inner = i % 2 === 0;
    const p = createPedestrian(
      i,
      inner ? 'Plaza Visitor' : 'Evening Stroller',
      inner ? 'Walking near the lobby entrance' : 'Strolling around the landscaped plaza'
    );
    people.push({
      obj: p,
      mode: 'circle',
      radius: inner ? 0.050 + (rand() - 0.5) * 0.006 : 0.082 + (rand() - 0.5) * 0.006,
      pos: 0,
      dir: i % 3 === 0 ? -1 : 1,
      angle: (i / 14) * Math.PI * 2 + rand() * 0.25,
      speed: 0.14 + rand() * 0.08,
      bobPhase: rand() * Math.PI * 2,
    });
  }

  // Front avenue sidewalk walkers (12 humans)
  for (let i = 0; i < 12; i++) {
    const south = i % 2 === 0;
    const p = createPedestrian(i + 3, 'Sidewalk Pedestrian', 'Walking along Grand Avenue sidewalk');
    people.push({
      obj: p,
      mode: 'line',
      axis: 'x',
      lanePos: south ? 0.194 : 0.138,
      pos: -0.34 + rand() * 0.68,
      minP: -0.38,
      maxP: 0.36,
      dir: i % 4 < 2 ? 1 : -1,
      angle: 0,
      speed: 0.009 + rand() * 0.007,
      bobPhase: rand() * Math.PI * 2,
    });
  }

  // Waterfront river boardwalk walkers (8 humans)
  for (let i = 0; i < 8; i++) {
    const p = createPedestrian(i + 1, 'Waterfront Walker', 'Enjoying the evening river promenade');
    people.push({
      obj: p,
      mode: 'line',
      axis: 'z',
      lanePos: 0.278 + (rand() - 0.5) * 0.008,
      pos: -0.34 + rand() * 0.62,
      minP: -0.38,
      maxP: 0.36,
      dir: i % 2 === 0 ? 1 : -1,
      angle: 0,
      speed: 0.008 + rand() * 0.006,
      bobPhase: rand() * Math.PI * 2,
    });
  }

  // =========================================================================
  // 3. STREETLAMPS + WARM GROUND LIGHT POOLS + PARK BENCHES
  // =========================================================================
  const lampPoolGeo = trackGeo(new THREE.PlaneGeometry(0.088, 0.088));
  lampPoolGeo.rotateX(-Math.PI / 2);
  const lampPoleGeo = trackGeo(new THREE.CylinderGeometry(0.0006, 0.00085, 0.018, 6));
  const lampBulbGeo = trackGeo(new THREE.SphereGeometry(0.0018, 8, 6));

  const lampCoords: Array<[number, number]> = [
    // Around the central plaza court
    [-0.055, 0.055], [0.055, 0.055], [-0.055, -0.055], [0.055, -0.055],
    [0.0, 0.088], [0.088, 0.0], [-0.088, 0.0],
    // Grand Avenue boulevard
    [-0.22, 0.140], [-0.11, 0.140], [0.08, 0.140], [0.18, 0.140],
    [-0.16, 0.196], [-0.02, 0.196], [0.12, 0.196],
    // Waterfront boardwalk
    [0.276, 0.08], [0.276, -0.04], [0.276, -0.18], [0.276, 0.22],
  ];

  const lampPools: THREE.Mesh[] = [];
  for (let i = 0; i < lampCoords.length; i++) {
    const [lx, lz] = lampCoords[i];
    const lamp = new THREE.Group();
    lamp.position.set(lx, 0, lz);
    const pole = new THREE.Mesh(lampPoleGeo, lampPoleMat);
    pole.position.y = 0.0085;
    lamp.add(pole);
    const bulb = new THREE.Mesh(lampBulbGeo, lampBulbMat);
    bulb.position.y = 0.0175;
    lamp.add(bulb);
    const pool = new THREE.Mesh(lampPoolGeo, lampPoolMat);
    pool.position.y = 0.0012;
    lamp.add(pool);
    lampPools.push(pool);

    lamp.userData = {
      interactive: true,
      kind: 'lamp',
      title: 'Plaza Streetlamps',
      detail: 'Click to boost or soften evening street lighting',
    } satisfies InteractiveMeta;
    lamp.traverse((ch) => { ch.userData = lamp.userData; });
    interactiveObjects.push(lamp);
    group.add(lamp);
  }

  // Park benches around the plaza
  const benchCoords: Array<[number, number, number]> = [
    [-0.046, 0.072, 0.6], [0.046, 0.072, -0.6],
    [-0.078, 0.032, Math.PI * 0.4], [0.078, 0.032, -Math.PI * 0.4],
    [0.268, 0.12, Math.PI / 2], [0.268, -0.09, Math.PI / 2],
  ];
  for (const [bx, bz, rot] of benchCoords) {
    const bench = new THREE.Mesh(unitBox, benchWoodMat);
    bench.scale.set(0.010, 0.0022, 0.0038);
    bench.position.set(bx, 0.0015, bz);
    bench.rotation.y = rot;
    group.add(bench);
  }

  // 4 Traffic Signals at main front-right intersection (x = 0.224, z = 0.167)
  const sigGreenMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x35e67f }));
  const sigRedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  const signalMeshes: THREE.Mesh[] = [];
  for (const [sx, sz] of [[0.200, 0.145], [0.248, 0.145], [0.200, 0.189], [0.248, 0.189]]) {
    const sp = new THREE.Mesh(unitBox, lampPoleMat);
    sp.scale.set(0.0013, 0.014, 0.0013);
    sp.position.set(sx, 0.007, sz);
    group.add(sp);
    const sig = new THREE.Mesh(unitBox, sigGreenMat);
    sig.scale.set(0.0022, 0.0022, 0.0022);
    sig.position.set(sx, 0.0138, sz);
    signalMeshes.push(sig);
    group.add(sig);
  }

  // =========================================================================
  // 4. DRIFTING WATERFRONT FERRY (with glowing cabin windows & nav lights)
  // =========================================================================
  const ferry = new THREE.Group();
  const hullMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9e3ec, roughness: 0.45, metalness: 0.22 }));
  const ferryGlowMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffe4aa,
    emissive: 0xffca6b,
    emissiveIntensity: 0.0,
    roughness: 0.3,
  }));
  const hull = new THREE.Mesh(unitBox, hullMat);
  hull.scale.set(0.016, 0.0055, 0.044);
  hull.position.y = 0.003;
  ferry.add(hull);
  const deck = new THREE.Mesh(unitBox, ferryGlowMat);
  deck.scale.set(0.012, 0.0052, 0.026);
  deck.position.set(0, 0.0072, -0.002);
  ferry.add(deck);
  const portLight = new THREE.Mesh(unitBox, sigRedMat);
  portLight.scale.set(0.0018, 0.0018, 0.0018);
  portLight.position.set(-0.008, 0.006, 0.016);
  ferry.add(portLight);
  const stbdLight = new THREE.Mesh(unitBox, sigGreenMat);
  stbdLight.scale.set(0.0018, 0.0018, 0.0018);
  stbdLight.position.set(0.008, 0.006, 0.016);
  ferry.add(stbdLight);

  ferry.position.set(0.42, 0.0008, -0.10);
  ferry.userData = {
    interactive: true,
    kind: 'ferry',
    title: 'Waterfront Ferry',
    detail: 'Gliding across the harbor river at night',
  } satisfies InteractiveMeta;
  ferry.traverse((ch) => { ch.userData = ferry.userData; });
  interactiveObjects.push(ferry);
  group.add(ferry);

  // =========================================================================
  // 5. BLINKING ROOFTOP AVIATION BEACONS ON TALLEST BACKGROUND SKYSCRAPERS
  // =========================================================================
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.0018, 8, 6));
  const beaconPositions: Array<[number, number, number]> = [
    [0.095, 0.66 * cityHScale * 1.11 + 0.002, -0.21],
    [0.145, 0.60 * cityHScale * 1.11 + 0.002, -0.23],
    [0.01, 0.50 * cityHScale * 1.11 + 0.002, -0.34],
    [-0.20, 0.48 * cityHScale * 1.11 + 0.002, -0.26],
    [0.20, 0.46 * cityHScale + 0.004, -0.38],
  ];
  for (const [bx, by, bz] of beaconPositions) {
    const b = new THREE.Mesh(beaconGeo, roofBeaconMat);
    b.position.set(bx, by, bz);
    group.add(b);
  }

  // =========================================================================
  // 6. SUBTLE TWINKLING NIGHT STARFIELD
  // =========================================================================
  const starCount = 340;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(0.14 + rand() * 0.85); // upper sky hemisphere only
    const r = 2.85;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = trackMat(new THREE.PointsMaterial({
    color: 0xe6f0ff,
    size: 0.022,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    fog: false,
  }));
  const stars = new THREE.Points(starGeo, starMat);
  stars.name = 'NightStars';

  const setNight = (night: boolean, lampBoost: boolean) => {
    const boost = lampBoost ? 1.55 : 1.0;
    headlightMat.emissiveIntensity = night ? 2.2 * boost : 0.1;
    taillightMat.emissiveIntensity = night ? 1.8 : 0.1;
    coneMat.opacity = night ? (lampBoost ? 0.68 : 0.46) : 0.0;
    lampBulbMat.emissiveIntensity = night ? 2.1 * boost : 0.0;
    lampPoolMat.opacity = night ? Math.min(0.78, 0.48 * boost) : 0.0;
    ferryGlowMat.emissiveIntensity = night ? 1.25 : 0.0;
    starMat.opacity = night ? 0.82 : 0.0;
    stars.visible = night;
    for (const p of lampPools) p.visible = night;
  };

  let lastSignalPhase = -1;

  const update = (elapsedSec: number, dt: number, night: boolean, lampBoost: boolean) => {
    setNight(night, lampBoost);

    // Update cars
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.mode === 'line') {
        c.pos += c.dir * c.speed * dt;
        if (c.dir > 0 && c.pos > c.maxP!) c.pos = c.minP!;
        if (c.dir < 0 && c.pos < c.minP!) c.pos = c.maxP!;
        if (c.axis === 'x') {
          c.obj.position.set(c.pos, 0, c.lanePos!);
          c.obj.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          c.obj.position.set(c.lanePos!, 0, c.pos);
          c.obj.rotation.y = c.dir > 0 ? 0 : Math.PI;
        }
      } else {
        c.angle = (c.angle + c.dir * c.speed * dt) % (Math.PI * 2);
        const r = c.radius!;
        c.obj.position.set(Math.cos(c.angle) * r, 0, Math.sin(c.angle) * r);
        c.obj.rotation.y = -c.angle + (c.dir > 0 ? 0 : Math.PI);
      }
    }

    // Update pedestrians (subtle natural walking bob!)
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      const bob = Math.abs(Math.sin(elapsedSec * 6.5 + p.bobPhase)) * 0.0007;
      if (p.mode === 'line') {
        p.pos += p.dir * p.speed * dt;
        if (p.dir > 0 && p.pos > p.maxP!) p.pos = p.minP!;
        if (p.dir < 0 && p.pos < p.minP!) p.pos = p.maxP!;
        if (p.axis === 'x') {
          p.obj.position.set(p.pos, bob, p.lanePos!);
          p.obj.rotation.y = p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          p.obj.position.set(p.lanePos!, bob, p.pos);
          p.obj.rotation.y = p.dir > 0 ? 0 : Math.PI;
        }
      } else {
        p.angle = (p.angle + p.dir * p.speed * dt) % (Math.PI * 2);
        const r = p.radius!;
        p.obj.position.set(Math.cos(p.angle) * r, bob, Math.sin(p.angle) * r);
        p.obj.rotation.y = -p.angle + (p.dir > 0 ? 0 : Math.PI);
      }
    }

    // Gently glide river ferry north-south along the waterfront
    const ferryT = 0.5 + 0.5 * Math.sin(elapsedSec * 0.14);
    const ferryZ = -0.32 + ferryT * 0.56;
    const ferryDir = Math.cos(elapsedSec * 0.14) >= 0 ? 0 : Math.PI;
    ferry.position.set(0.42, 0.0008, ferryZ);
    ferry.rotation.y = ferryDir + 0.08;

    // Blink skyscraper aviation beacons at night
    const blink = 0.5 + 0.5 * Math.sin(elapsedSec * 2.8);
    roofBeaconMat.emissiveIntensity = night ? 0.15 + blink * 1.15 : 0.0;

    // Cycle intersection traffic signals gently every 4 seconds
    const phase = Math.floor(elapsedSec * 0.25) % 2;
    if (phase !== lastSignalPhase) {
      lastSignalPhase = phase;
      signalMeshes.forEach((m, idx) => {
        m.material = (idx < 2 ? phase === 0 : phase === 1) ? sigGreenMat : sigRedMat;
      });
    }
  };

  return {
    group,
    stars,
    interactiveObjects,
    update,
    setNight,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
