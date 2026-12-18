import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { buildTower, updateDamperKinematics, updateElevatorCars, computeTowerDimensions } from '../../shared/buildTower.mjs';
import {
  AxisState,
  DamperParams,
  QuakeType,
  SimMode,
  StaticResults,
  computeStaticStability,
  estimateAnalyticalSilhouette,
  sampleGroundAccel,
  stepAxisRK4,
} from '../physics/windPhysics';
import { buildCityBlock, createProceduralTextures, createSkyDome } from './textures';
import { buildCityLife, InteractiveMeta } from './cityLife';

export interface SimControlState {
  windSpeed: number;
  windAngleDeg: number;
  modelMassKg: number;
  ballastKg: number;
  cd: number;
  muFriction: number;
  slidingStop: boolean;
  heightCm: number;
  baseWidthCm: number; // 0 = auto
  widthScale: number;
  includeDamper: boolean;
  cutaway: boolean;
  includeMast: boolean;
  night: boolean;
  lampBoost?: boolean;
  crownLightColor: string;
  mode: SimMode;
  buildingFreqHz: number;
  muDamperPct: number;
  pendulumLengthCm: number;
  zetaP: number;
  exaggeration: number;
  quakeType: QuakeType;
  quakeFreqHz: number;
  quakeStrength: number; // m/s^2 peak
}

export interface LiveTelemetry {
  areaM2: number;
  hcpM: number;
  staticResults: StaticResults;
  swayTopOnMm: number;
  swayTopOffMm: number;
  pendulumAngleDeg: number;
  history: Array<{ t: number; onMm: number; offMm: number }>;
  quakeActive: boolean;
  failureAngleDeg: number;
}

export interface TowerViewportHandle {
  focusDamper: () => void;
  resetCamera: () => void;
  pushTower: () => void;
  triggerQuake: () => void;
  resetFailure: () => void;
}

interface Props {
  state: SimControlState;
  onTelemetry: (t: LiveTelemetry) => void;
  onInspect?: (info: InteractiveMeta | null) => void;
  onToggleLampBoost?: () => void;
}

export const TowerViewport = forwardRef<TowerViewportHandle, Props>(({ state, onTelemetry, onInspect, onToggleLampBoost }, ref) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<SimControlState>(state);
  const onTelemetryRef = useRef(onTelemetry);
  const onInspectRef = useRef(onInspect);
  const onToggleLampRef = useRef(onToggleLampBoost);
  stateRef.current = state;
  onTelemetryRef.current = onTelemetry;
  onInspectRef.current = onInspect;
  onToggleLampRef.current = onToggleLampBoost;

  // Imperative bridge into the mount-once Three.js loop
  const actionsRef = useRef<TowerViewportHandle>({
    focusDamper: () => {},
    resetCamera: () => {},
    pushTower: () => {},
    triggerQuake: () => {},
    resetFailure: () => {},
  });

  useImperativeHandle(ref, () => ({
    focusDamper: () => actionsRef.current.focusDamper(),
    resetCamera: () => actionsRef.current.resetCamera(),
    pushTower: () => actionsRef.current.pushTower(),
    triggerQuake: () => actionsRef.current.triggerQuake(),
    resetFailure: () => actionsRef.current.resetFailure(),
  }));

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL strictly by GPU renderer string (never UA)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param) || '');
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // WebGL context loss safety
    const onLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', onLost, false);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xafd3ee, 0.85, 2.55);

    const camera = new THREE.PerspectiveCamera(39, width / height, 0.01, 10.0);
    // Heroic architectural perspective matching the reference: taller slender tower soaring above the skyline!
    const defaultCamPos = new THREE.Vector3(0.245, 0.175, 0.475);
    const defaultCamTarget = new THREE.Vector3(0.028, 0.082, -0.02);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultCamTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 0.045;
    controls.maxDistance = 1.4;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.update();

    // Smooth camera transition target (cancelled when user drags)
    let camGoalPos: THREE.Vector3 | null = null;
    let camGoalTarget: THREE.Vector3 | null = null;
    const cancelCamGoal = () => {
      camGoalPos = null;
      camGoalTarget = null;
    };
    controls.addEventListener('start', cancelCamGoal);

    // Zero-dependency PBR studio environment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Post-processing bloom for night mode (GPU only; skipped on software WebGL)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.16, 0.35, 0.88);
      bloomPass.enabled = false;
      composer.addPass(bloomPass);
    }

    // Bright cerulean sky gradient dome with subtle solar halo
    const sky = createSkyDome(3.4);
    scene.add(sky.mesh);

    // Balanced sunny daylight lighting rig (warm sun key + cool sky hemisphere + crisp rim)
    const hemi = new THREE.HemisphereLight(0x9acff8, 0x525d56, 0.68);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1d8, 1.65);
    keyLight.position.set(0.55, 0.72, 0.42);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.05;
    keyLight.shadow.camera.far = 2.4;
    const sd = 0.34;
    keyLight.shadow.camera.left = -sd;
    keyLight.shadow.camera.right = sd;
    keyLight.shadow.camera.top = sd;
    keyLight.shadow.camera.bottom = -sd;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.015;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x70afe6, 0.58);
    rimLight.position.set(-0.42, 0.34, -0.45);
    scene.add(rimLight);

    // Procedural textures
    const textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());

    // Ground shake group (contains Manhattan block + tower base rail)
    const groundShakeGroup = new THREE.Group();
    scene.add(groundShakeGroup);

    const city = buildCityBlock(textures, 0.158);
    groundShakeGroup.add(city.group);

    // Living interactive city: moving cars, pedestrians, streetlamps, traffic signals, ferry, stars
    const cityLife = buildCityLife(0.158);
    groundShakeGroup.add(cityLife.group);
    scene.add(cityLife.stars);

    // Soft radial contact shadow under tower
    const shadowDiscGeo = new THREE.CircleGeometry(0.085, 32);
    shadowDiscGeo.rotateX(-Math.PI / 2);
    const shadowDiscMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
    contactShadow.position.y = 0.0008;
    groundShakeGroup.add(contactShadow);

    // Tower hierarchy:
    // groundShakeGroup -> slideGroup -> tipPivotGroup -> towerOffsetGroup -> built.root
    const slideGroup = new THREE.Group();
    groundShakeGroup.add(slideGroup);
    const tipPivotGroup = new THREE.Group();
    slideGroup.add(tipPivotGroup);
    const towerOffsetGroup = new THREE.Group();
    tipPivotGroup.add(towerOffsetGroup);

    // Force Arrows (Red Drag Arrow at h_cp, Green Weight Arrow from CoM)
    const dragArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, 0.09, 0.02),
      0.08,
      0xef4444,
      0.014,
      0.009
    );
    const weightArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 0.09, 0),
      0.06,
      0x22c55e,
      0.013,
      0.0085
    );
    const leewardLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.04, 0.0018, 0),
      new THREE.Vector3(0.04, 0.0018, 0),
    ]);
    const leewardLine = new THREE.Line(
      leewardLineGeo,
      new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.9 })
    );
    scene.add(dragArrow);
    scene.add(weightArrow);
    groundShakeGroup.add(leewardLine);

    // Wind-particle streamlines (sleek horizontal air dashes curving around tower silhouette)
    const particleCount = 150;
    const pPos = new Float32Array(particleCount * 6); // 2 vertices per streak line segment
    const pBase = new Float32Array(particleCount * 3); // [along, across, y]
    const pSpeed = new Float32Array(particleCount);
    const pLen = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      pBase[i * 3] = (Math.random() - 0.5) * 0.44;
      pBase[i * 3 + 1] = (Math.random() - 0.5) * 0.24;
      pBase[i * 3 + 2] = 0.012 + Math.random() * 0.215;
      pSpeed[i] = 0.7 + Math.random() * 0.6;
      pLen[i] = 0.016 + Math.random() * 0.022;
    }
    const windGeo = new THREE.BufferGeometry();
    windGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const windMat = new THREE.LineBasicMaterial({
      color: 0xe6f4ff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const windPoints = new THREE.LineSegments(windGeo, windMat);
    windPoints.frustumCulled = false;
    scene.add(windPoints);

    // Tower builder state
    let builtTower: ReturnType<typeof buildTower> | null = null;
    let builtKey = '';
    let measuredAreaM2 = 0.0068;
    let measuredHcpM = 0.085;
    let lastSilhouetteKey = '';

    // Offscreen orthographic silhouette measurement setup (64x64 for fast readback)
    const silSize = 64;
    const silTarget = new THREE.WebGLRenderTarget(silSize, silSize);
    const silOrtho = new THREE.OrthographicCamera(-0.15, 0.15, 0.25, 0, 0.01, 1.0);
    const silMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const silBuffer = new Uint8Array(silSize * silSize * 4);

    const measureSilhouette = (st: SimControlState) => {
      if (!builtTower) return;
      const dims = builtTower.dims;
      const anal = estimateAnalyticalSilhouette(
        dims.H, dims.baseW, dims.baseD, st.windAngleDeg, st.includeMast
      );
      if (isSoftwareGl) {
        // On CPU software WebGL use high-accuracy analytical silhouette to avoid stalling readPixels
        measuredAreaM2 = anal.areaM2;
        measuredHcpM = anal.hcpM;
        return;
      }
      try {
        const spanX = Math.max(dims.baseW, dims.baseD) * 1.45;
        const spanY = dims.H * 1.08;
        silOrtho.left = -spanX / 2;
        silOrtho.right = spanX / 2;
        silOrtho.top = spanY;
        silOrtho.bottom = 0;
        silOrtho.updateProjectionMatrix();

        const rad = (st.windAngleDeg * Math.PI) / 180;
        silOrtho.position.set(Math.sin(rad) * 0.45, spanY * 0.5, Math.cos(rad) * 0.45);
        silOrtho.lookAt(0, spanY * 0.5, 0);

        const prevOverride = scene.overrideMaterial;
        const prevBg = scene.background;
        const prevFog = scene.fog;
        const prevVis = [
          city.group.visible,
          windPoints.visible,
          dragArrow.visible,
          weightArrow.visible,
          leewardLine.visible,
          contactShadow.visible,
          sky.mesh.visible,
          builtTower.cutawayEdgeGroup.visible,
        ];
        city.group.visible = false;
        windPoints.visible = false;
        dragArrow.visible = false;
        weightArrow.visible = false;
        leewardLine.visible = false;
        contactShadow.visible = false;
        sky.mesh.visible = false;
        builtTower.cutawayEdgeGroup.visible = false;

        scene.overrideMaterial = silMat;
        scene.background = new THREE.Color(0x000000);
        scene.fog = null;

        renderer.setRenderTarget(silTarget);
        renderer.clear();
        renderer.render(scene, silOrtho);
        renderer.readRenderTargetPixels(silTarget, 0, 0, silSize, silSize, silBuffer);
        renderer.setRenderTarget(null);

        scene.overrideMaterial = prevOverride;
        scene.background = prevBg;
        scene.fog = prevFog;
        [
          city.group.visible,
          windPoints.visible,
          dragArrow.visible,
          weightArrow.visible,
          leewardLine.visible,
          contactShadow.visible,
          sky.mesh.visible,
          builtTower.cutawayEdgeGroup.visible,
        ] = prevVis;

        let count = 0;
        let ySum = 0;
        for (let py = 0; py < silSize; py++) {
          for (let px = 0; px < silSize; px++) {
            const idx = (py * silSize + px) * 4;
            if (silBuffer[idx] > 128) {
              count++;
              ySum += ((py + 0.5) / silSize) * spanY;
            }
          }
        }
        if (count > 20) {
          const pixelArea = (spanX / silSize) * (spanY / silSize);
          measuredAreaM2 = count * pixelArea;
          measuredHcpM = ySum / count;
        } else {
          measuredAreaM2 = anal.areaM2;
          measuredHcpM = anal.hcpM;
        }
      } catch {
        measuredAreaM2 = anal.areaM2;
        measuredHcpM = anal.hcpM;
      }
    };

    const rebuildTowerIfNeeded = (st: SimControlState) => {
      const key = `${st.heightCm.toFixed(2)}_${st.widthScale.toFixed(2)}_${st.baseWidthCm.toFixed(2)}`;
      if (key === builtKey && builtTower) return;
      builtKey = key;

      if (builtTower) {
        towerOffsetGroup.remove(builtTower.root);
        builtTower.dispose();
      }
      builtTower = buildTower(THREE, {
        height: st.heightCm / 100,
        widthScale: st.widthScale,
        baseWidth: st.baseWidthCm > 0 ? st.baseWidthCm / 100 : 0,
        includeMast: st.includeMast,
        includeDamper: st.includeDamper,
        cutaway: st.cutaway,
        night: st.night,
        crownLightColor: st.crownLightColor,
        forExport: false,
      });
      // Apply crisp dark granite panel texture to podium & blue-teal reflective curtain-wall glass to shaft
      builtTower.materials.limestone.map = textures.limestoneAlbedo;
      builtTower.materials.limestone.bumpMap = textures.limestoneBump;
      builtTower.materials.limestone.bumpScale = 0.00035;
      builtTower.materials.limestone.color.setHex(0xffffff);
      builtTower.materials.limestone.needsUpdate = true;

      builtTower.materials.spandrel.map = textures.windowDay;
      builtTower.materials.spandrel.emissiveMap = textures.windowNight;
      builtTower.materials.spandrel.color.setHex(0xffffff);
      builtTower.materials.spandrel.needsUpdate = true;

      towerOffsetGroup.add(builtTower.root);
      lastSilhouetteKey = '';
      if (!isSoftwareGl) renderer.compile(scene, camera);
    };

    // Dynamic physics states (ON vs OFF simultaneously for comparison graph!)
    let stateOnX: AxisState = { x: 0, vx: 0, y: 0, vy: 0 };
    let stateOnZ: AxisState = { x: 0, vx: 0, y: 0, vy: 0 };
    let stateOffX: AxisState = { x: 0, vx: 0, y: 0, vy: 0 };
    let stateOffZ: AxisState = { x: 0, vx: 0, y: 0, vy: 0 };

    let simTime = 0;
    let quakeStart = -999;
    let failAngleRad = 0;
    let failVelRad = 0;
    let slideDist = 0;
    let lastHudPush = 0;
    const history: Array<{ t: number; onMm: number; offMm: number }> = [];

    // Pre-allocated scratch vectors for animation loop
    const _vDir = new THREE.Vector3();
    const _vPos = new THREE.Vector3();
    const _axis = new THREE.Vector3();
    const _q = new THREE.Quaternion();

    // Wire imperative controls
    actionsRef.current = {
      focusDamper: () => {
        if (!builtTower) return;
        const dims = builtTower.dims;
        camGoalTarget = new THREE.Vector3(0, dims.damperCenterY, 0);
        camGoalPos = new THREE.Vector3(dims.shaftW * 1.4, dims.damperCenterY + dims.H * 0.015, dims.shaftW * 2.15);
      },
      resetCamera: () => {
        camGoalPos = defaultCamPos.clone();
        camGoalTarget = defaultCamTarget.clone();
      },
      pushTower: () => {
        const impulse = stateRef.current.mode === 'real' ? 0.45 : 0.085;
        stateOnX.vx += impulse;
        stateOffX.vx += impulse;
        stateOnZ.vx += impulse * 0.42;
        stateOffZ.vx += impulse * 0.42;
      },
      triggerQuake: () => {
        quakeStart = simTime;
      },
      resetFailure: () => {
        failAngleRad = 0;
        failVelRad = 0;
        slideDist = 0;
        stateOnX = { x: 0, vx: 0, y: 0, vy: 0 };
        stateOnZ = { x: 0, vx: 0, y: 0, vy: 0 };
        stateOffX = { x: 0, vx: 0, y: 0, vy: 0 };
        stateOffZ = { x: 0, vx: 0, y: 0, vy: 0 };
        history.length = 0;
      },
    };

    // Initial subtle welcome impulse so the golden sphere is gently alive
    stateOnX.x = 0.002;
    stateOffX.x = 0.002;

    let frameId = 0;
    let disposed = false;
    let lastClock = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastClock) / 1000));
      lastClock = now;
      const st = stateRef.current;

      rebuildTowerIfNeeded(st);
      if (!builtTower) return;
      const dims = builtTower.dims;

      // Sync toggles & Day/Night aesthetics
      builtTower.cutawayFrontGroup.visible = !st.cutaway;
      builtTower.cutawayEdgeGroup.visible = st.cutaway;
      builtTower.mastGroup.visible = st.includeMast;
      builtTower.damperGroup.visible = st.includeDamper;

      sky.setNight(st.night);
      city.setNight(st.night);
      cityLife.update(now * 0.001, rawDt, st.night, !!st.lampBoost);
      // Gentle shimmering drift on the waterfront river texture
      city.riverTexture.offset.y = (city.riverTexture.offset.y + rawDt * 0.025) % 1;

      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.setHex(st.night ? 0x0a1526 : 0xafd3ee);
      }
      // Drop studio IBL reflection strength dramatically at night so glass/metal don't glow white!
      scene.environmentIntensity = st.night ? 0.14 : 0.95;
      hemi.intensity = st.night ? 0.12 : 0.68;
      hemi.color.setHex(st.night ? 0x3b5882 : 0x9acff8);
      keyLight.intensity = st.night ? 0.16 : 1.65;
      keyLight.color.setHex(st.night ? 0x6b90c4 : 0xfff1d8);
      rimLight.intensity = st.night ? 0.12 : 0.58;
      renderer.toneMappingExposure = st.night ? 0.56 : 0.96;
      if (bloomPass) bloomPass.enabled = st.night;

      // Tower glass curtain-wall glow, interior office slabs, elevators & crown lighting
      builtTower.materials.spandrel.emissive.setHex(st.night ? 0xffd592 : 0x0a2e46);
      builtTower.materials.spandrel.emissiveIntensity = st.night ? 0.26 : 0.05;
      if (builtTower.materials.interiorSlab) {
        builtTower.materials.interiorSlab.emissiveIntensity = st.night ? 0.22 : 0.04;
      }
      if (builtTower.materials.entranceGlass) {
        builtTower.materials.entranceGlass.emissiveIntensity = st.night ? 0.36 : 0.28;
      }
      if (builtTower.materials.observatoryGlass) {
        builtTower.materials.observatoryGlass.emissiveIntensity = st.night ? 0.24 : 0.05;
      }
      if (builtTower.materials.elevatorCabGlow) {
        builtTower.materials.elevatorCabGlow.emissiveIntensity = st.night ? 0.68 : 0.32;
      }
      if (builtTower.materials.ceilingStrip) {
        builtTower.materials.ceilingStrip.emissiveIntensity = st.night ? 0.28 : 0.08;
      }
      const cCol = new THREE.Color(st.crownLightColor || '#68c8ff');
      builtTower.materials.crownMetal.emissive.copy(cCol);
      builtTower.materials.crownMetal.emissiveIntensity = st.night ? 0.22 : 0.04;
      for (const cl of builtTower.lights.crownLights) {
        cl.color.copy(cCol);
        cl.intensity = st.night ? 0.10 : 0.0;
      }
      // Damper hall gallery warm golden glow (controlled spotlight so night stays calm & moody)
      const dLight = builtTower.lights.damperLight as THREE.PointLight | null;
      if (dLight) {
        dLight.intensity = st.cutaway
          ? st.night ? 0.42 : 0.68
          : st.night ? 0.32 : 0.56;
      }
      // Blinking red aviation beacon at tip
      const blink = 0.5 + 0.5 * Math.sin(now * 0.0045);
      builtTower.materials.beaconRed.emissiveIntensity = st.night ? 0.4 + blink * 1.15 : 0.25 + blink * 0.4;
      const bLight = builtTower.lights.beaconLight as THREE.PointLight | null;
      if (bLight) {
        bLight.intensity = st.night ? 0.04 + blink * 0.09 : 0;
      }

      // Measure orthographic silhouette when orientation/shape changes
      const silKey = `${st.windAngleDeg.toFixed(0)}_${st.heightCm.toFixed(2)}_${st.widthScale.toFixed(2)}_${st.baseWidthCm.toFixed(2)}_${st.includeMast}`;
      if (silKey !== lastSilhouetteKey) {
        lastSilhouetteKey = silKey;
        measureSilhouette(st);
      }

      const staticDims = computeTowerDimensions({
        height: st.heightCm / 100,
        widthScale: st.widthScale,
        baseWidth: st.baseWidthCm > 0 ? st.baseWidthCm / 100 : 0,
      });
      const windRad = (st.windAngleDeg * Math.PI) / 180;
      const charWidth =
        staticDims.shaftW * Math.abs(Math.cos(windRad)) +
        staticDims.shaftD * Math.abs(Math.sin(windRad));

      const staticRes = computeStaticStability({
        windSpeed: st.windSpeed,
        windAngleDeg: st.windAngleDeg,
        modelMassKg: st.modelMassKg,
        ballastKg: st.ballastKg,
        cd: st.cd,
        muFriction: st.muFriction,
        slidingStop: st.slidingStop,
        areaM2: measuredAreaM2,
        hcpM: measuredHcpM,
        baseWM: staticDims.baseW,
        baseDM: staticDims.baseD,
        charWidthM: charWidth,
        buildingFreqHz: st.mode === 'real' ? 1 / 7.5 : st.buildingFreqHz,
      });

      // Sleek horizontal wind streamlines (deflect smoothly around rectangular shaft)
      const posAttr = windGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const dirX = staticRes.windDirX;
      const dirZ = staticRes.windDirZ;
      const latX = -dirZ;
      const latZ = dirX;
      const halfSpan = Math.max(staticDims.shaftW, staticDims.shaftD) * 0.72;
      const vScale = 0.06 + st.windSpeed * 0.028;
      for (let i = 0; i < particleCount; i++) {
        let along = pBase[i * 3];
        const acrossBase = pBase[i * 3 + 1];
        const py = pBase[i * 3 + 2];
        along += vScale * rawDt * pSpeed[i];
        if (along > 0.24) {
          along = -0.24;
        }
        pBase[i * 3] = along;

        const streak = pLen[i] * (0.45 + st.windSpeed * 0.09);
        const calcPt = (s: number) => {
          let def = 0;
          if (Math.abs(s) < halfSpan * 3.0 && Math.abs(acrossBase) < halfSpan * 2.5 && py < dims.H * 0.96) {
            const bell = Math.exp(-(s * s) / (halfSpan * halfSpan * 2.2));
            const sideFall = Math.max(0, 1 - Math.abs(acrossBase) / (halfSpan * 2.5));
            def = Math.sign(acrossBase || 1) * bell * sideFall * halfSpan * 0.85;
          }
          const ac = acrossBase + def;
          return [dirX * s + latX * ac, py, dirZ * s + latZ * ac];
        };
        const [x0, y0, z0] = calcPt(along - streak);
        const [x1, y1, z1] = calcPt(along);
        arr[i * 6] = x0;
        arr[i * 6 + 1] = y0;
        arr[i * 6 + 2] = z0;
        arr[i * 6 + 3] = x1;
        arr[i * 6 + 4] = y1;
        arr[i * 6 + 5] = z1;
      }
      posAttr.needsUpdate = true;
      windMat.opacity = st.windSpeed > 0.2 ? Math.min(0.62, 0.14 + st.windSpeed * 0.032) : 0.0;

      // Earthquake & Wind Forcing -> coupled 2-DOF RK4 solvers (ON vs OFF)
      const quakeDuration = st.mode === 'real' ? 8.0 : 3.2;
      const quakeElapsed = simTime - quakeStart;
      const quakeActive = quakeElapsed >= 0 && quakeElapsed <= quakeDuration;
      const aGround = quakeActive
        ? sampleGroundAccel(quakeElapsed, st.quakeType, st.quakeFreqHz, st.quakeStrength, quakeDuration)
        : 0;

      // Ground visual shake during earthquake
      const shakeVis = quakeActive ? aGround * (st.mode === 'real' ? 0.004 : 0.0028) : 0;
      groundShakeGroup.position.set(shakeVis * dirX + shakeVis * 0.85, 0, shakeVis * 0.35);

      const effectiveFb = st.mode === 'real' ? 1 / 7.5 : st.buildingFreqHz;
      const damperParamsOn: DamperParams = {
        fbHz: effectiveFb,
        zetaB: st.mode === 'real' ? 0.012 : 0.018,
        mu: st.muDamperPct / 100,
        lengthM: st.pendulumLengthCm / 100,
        zetaP: st.zetaP,
        damperEnabled: st.includeDamper,
      };
      const damperParamsOff: DamperParams = {
        ...damperParamsOn,
        damperEnabled: false,
      };

      // Along-wind gust + across-wind vortex shedding forcing
      const gust =
        st.windSpeed > 0.1
          ? 0.28 * Math.sin(simTime * 1.9) + 0.18 * Math.sin(simTime * 4.3 + 1.1) + 0.1 * Math.cos(simTime * 7.7)
          : 0;
      const totalMass = Math.max(0.01, staticRes.totalMassKg);
      const alongAccel =
        st.mode === 'real'
          ? (staticRes.dragForceN * (1 + gust)) * 0.08
          : (staticRes.dragForceN * (1 + gust)) / (totalMass * 0.45);
      const vortexOmega = 2 * Math.PI * staticRes.vortexFreqHz;
      const crossAccel =
        st.mode === 'real'
          ? staticRes.liftForceN * Math.sin(vortexOmega * simTime * 0.12) * 0.16
          : (staticRes.liftForceN / (totalMass * 0.45)) * Math.sin(vortexOmega * simTime);

      const fX = alongAccel * dirX + crossAccel * latX;
      const fZ = alongAccel * dirZ + crossAccel * latZ;

      const subSteps = st.mode === 'real' ? 4 : Math.max(6, Math.ceil(effectiveFb * 0.7));
      const dtSim = st.mode === 'real' ? rawDt * 1.0 : rawDt * 0.28; // slightly slowed in model mode so 5Hz sway is clearly visible!
      const h = dtSim / subSteps;
      for (let i = 0; i < subSteps; i++) {
        stateOnX = stepAxisRK4(stateOnX, h, damperParamsOn, fX, aGround * 0.9);
        stateOnZ = stepAxisRK4(stateOnZ, h, damperParamsOn, fZ, aGround * 0.35);
        stateOffX = stepAxisRK4(stateOffX, h, damperParamsOff, fX, aGround * 0.9);
        stateOffZ = stepAxisRK4(stateOffZ, h, damperParamsOff, fZ, aGround * 0.35);
      }
      simTime += dtSim;

      // Rigid-body failure animation (Tipping around exact leeward edge / Sliding)
      const lever = staticRes.leverArmM;
      const pivotX = dirX * lever;
      const pivotZ = dirZ * lever;

      if (staticRes.status === 'TIPPING') {
        failVelRad += rawDt * 4.2;
        failAngleRad = Math.min(Math.PI * 0.39, failAngleRad + failVelRad * rawDt);
      } else {
        failVelRad = 0;
        failAngleRad = THREE.MathUtils.damp(failAngleRad, 0, 5.0, rawDt);
      }

      if (staticRes.status === 'SLIDING') {
        slideDist = Math.min(0.14, slideDist + rawDt * (0.04 + st.windSpeed * 0.008));
      } else {
        slideDist = THREE.MathUtils.damp(slideDist, 0, 4.0, rawDt);
      }

      slideGroup.position.set(dirX * slideDist, 0, dirZ * slideDist);
      tipPivotGroup.position.set(pivotX, 0, pivotZ);
      towerOffsetGroup.position.set(-pivotX, 0, -pivotZ);
      _axis.set(-dirZ, 0, dirX).normalize();
      _q.setFromAxisAngle(_axis, failAngleRad);
      tipPivotGroup.quaternion.copy(_q);

      // Update leeward tipping edge indicator line
      leewardLine.position.set(pivotX, 0.002, pivotZ);
      leewardLine.rotation.y = windRad;
      leewardLine.visible = st.windSpeed > 0.2;

      // Seamless cantilever bending sway (top moves further than base, ZERO seam notch!)
      const activeX = st.includeDamper ? stateOnX.x : stateOffX.x;
      const activeZ = st.includeDamper ? stateOnZ.x : stateOffZ.x;
      const ex = st.exaggeration;
      const maxVisualTop = dims.H * 0.11;
      const dispX = THREE.MathUtils.clamp(activeX * ex, -maxVisualTop, maxVisualTop);
      const dispZ = THREE.MathUtils.clamp(activeZ * ex, -maxVisualTop, maxVisualTop);

      // Rotate the entire tower smoothly around its base center like a flexible cantilever!
      const leanZ = -dispX / dims.H;
      const leanX = dispZ / dims.H;
      builtTower.lowerGroup.rotation.set(leanX, 0, leanZ);
      builtTower.upperBodyGroup.position.set(0, 0, 0);
      builtTower.upperBodyGroup.rotation.set(leanX, 0, leanZ);
      builtTower.damperGroup.position.set(0, 0, 0);
      builtTower.damperGroup.rotation.set(leanX, 0, leanZ);

      // Golden sphere swings visibly opposite to the building sway inside the damper hall
      const relX = st.includeDamper ? (stateOnX.y - stateOnX.x) * ex : 0;
      const relZ = st.includeDamper ? (stateOnZ.y - stateOnZ.x) * ex : 0;
      updateDamperKinematics(
        builtTower.damperRefs,
        THREE,
        relX,
        relZ,
        dims.maxSwingRadius * 0.95
      );
      // Animate panoramic illuminated elevator cars gliding smoothly inside the glass core
      updateElevatorCars(builtTower.elevatorRefs, now * 0.001);

      // Update Red Drag Arrow at measured h_cp & Green Weight Arrow at centre of mass
      _vDir.set(dirX, 0, dirZ).normalize();
      const dragLen = THREE.MathUtils.clamp(0.025 + staticRes.dragForceN * 0.12, 0.025, 0.16);
      const arrowStandOff = Math.max(dims.shaftW, dims.shaftD) * 0.65;
      _vPos.set(-dirX * (arrowStandOff + dragLen), measuredHcpM, -dirZ * (arrowStandOff + dragLen));
      dragArrow.position.copy(_vPos);
      dragArrow.setDirection(_vDir);
      dragArrow.setLength(dragLen, Math.min(0.018, dragLen * 0.28), Math.min(0.011, dragLen * 0.18));
      dragArrow.visible = st.windSpeed > 0.05;

      const weightLen = THREE.MathUtils.clamp(0.035 + staticRes.totalMassKg * 0.09, 0.035, 0.12);
      weightArrow.position.set(0, dims.H * 0.42, 0);
      weightArrow.setLength(weightLen, 0.014, 0.009);

      // Smooth damped camera transition if preset button clicked
      if (camGoalPos && camGoalTarget) {
        camera.position.lerp(camGoalPos, 1 - Math.exp(-6 * rawDt));
        controls.target.lerp(camGoalTarget, 1 - Math.exp(-6 * rawDt));
        if (camera.position.distanceTo(camGoalPos) < 0.002) {
          camGoalPos = null;
          camGoalTarget = null;
        }
      }
      controls.update();

      // Render (direct on software WebGL, composer with bloom on GPU at night)
      if (composer && bloomPass && bloomPass.enabled && !isSoftwareGl) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // Throttled live telemetry push (~10 Hz)
      if (now - lastHudPush > 100) {
        lastHudPush = now;
        const onMm = Math.hypot(stateOnX.x, stateOnZ.x) * 1000;
        const offMm = Math.hypot(stateOffX.x, stateOffZ.x) * 1000;
        const pendRel = Math.hypot(stateOnX.y - stateOnX.x, stateOnZ.y - stateOnZ.x);
        const pendDeg = (Math.atan2(pendRel, Math.max(0.003, st.pendulumLengthCm / 100)) * 180) / Math.PI;

        history.push({ t: simTime, onMm: stateOnX.x * 1000, offMm: stateOffX.x * 1000 });
        if (history.length > 90) history.shift();

        onTelemetryRef.current({
          areaM2: measuredAreaM2,
          hcpM: measuredHcpM,
          staticResults: staticRes,
          swayTopOnMm: onMm,
          swayTopOffMm: offMm,
          pendulumAngleDeg: pendDeg,
          history: history.slice(),
          quakeActive,
          failureAngleDeg: (failAngleRad * 180) / Math.PI,
        });
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.resolution.set(w, h);
    };
    window.addEventListener('resize', onResize);

    // Interactive 3D click raycaster (cars, pedestrians, streetlamps, ferry, damper visitors, lobby)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // ignore orbit drags
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const targets: THREE.Object3D[] = [...cityLife.interactiveObjects];
      if (builtTower) targets.push(builtTower.root);
      const hits = raycaster.intersectObjects(targets, true);
      for (const hit of hits) {
        const meta = hit.object.userData as Partial<InteractiveMeta>;
        if (meta && meta.interactive && meta.title && meta.detail) {
          if (meta.kind === 'lamp') {
            onToggleLampRef.current?.();
            onInspectRef.current?.({
              interactive: true,
              kind: 'lamp',
              title: 'Plaza Streetlamps',
              detail: !stateRef.current.lampBoost
                ? 'Boosted warm evening lighting'
                : 'Softened evening lighting',
            });
          } else if (meta.kind === 'damper_visitor') {
            actionsRef.current.focusDamper();
            onInspectRef.current?.(meta as InteractiveMeta);
          } else {
            onInspectRef.current?.(meta as InteractiveMeta);
          }
          return;
        }
      }
      onInspectRef.current?.(null);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Start animation loop
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('start', cancelCamGoal);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      if (builtTower) builtTower.dispose();
      city.dispose();
      cityLife.dispose();
      sky.dispose();
      textures.dispose();
      windGeo.dispose();
      windMat.dispose();
      shadowDiscGeo.dispose();
      shadowDiscMat.dispose();
      leewardLineGeo.dispose();
      silTarget.dispose();
      silMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="tower-webgl-mount"
      className="fixed inset-0 w-full h-full"
      aria-label="Interactive 3D Empire State Building wind and earthquake simulator canvas"
    />
  );
});

TowerViewport.displayName = 'TowerViewport';
