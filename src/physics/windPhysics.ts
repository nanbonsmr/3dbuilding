/**
 * Pure physics module for Empire State Building + Tuned Mass Damper simulation.
 * Decoupled from DOM, React, and Three.js so it can be unit-tested with node:test
 * and reused directly in charts and exports.
 *
 * Units: SI (meters, kilograms, seconds, Newtons, radians).
 */

export const G = 9.80665; // m/s^2
export const RHO_AIR = 1.225; // kg/m^3 at sea level, 15°C
export const STROUHAL_RECT = 0.13; // typical rectangular tower Strouhal number
export const CL_VORTEX = 0.3; // vortex shedding lift coefficient

export type SimMode = 'model' | 'real';
export type StabilityStatus = 'STABLE' | 'WARNING' | 'TIPPING' | 'SLIDING';
export type QuakeType = 'sine' | 'record';

export interface StaticInputs {
  windSpeed: number; // m/s (0..15)
  windAngleDeg: number; // deg (0 = hits front +Z face)
  modelMassKg: number; // structural mass (kg)
  ballastKg: number; // added base ballast (kg)
  cd: number; // drag coefficient (default 1.2)
  muFriction: number; // static friction coefficient (default 0.4)
  slidingStop: boolean; // physical lip/stop prevents sliding
  areaM2: number; // measured orthographic frontal area A (m^2)
  hcpM: number; // measured centre of pressure height h_cp (m)
  baseWM: number; // real base block width along X (m)
  baseDM: number; // real base block depth along Z (m)
  charWidthM: number; // projected cross-wind width D for vortex shedding (m)
  buildingFreqHz: number; // natural sway frequency f_b (Hz)
  rho?: number;
}

export interface StaticResults {
  totalMassKg: number;
  weightN: number;
  leverArmM: number;
  dragForceN: number;
  frictionForceN: number;
  overturningMomentNm: number;
  restoringMomentNm: number;
  vTip: number;
  vSlide: number;
  tipSafetyFactor: number;
  slideSafetyFactor: number;
  status: StabilityStatus;
  vortexFreqHz: number;
  vResonance: number;
  liftForceN: number;
  windDirX: number;
  windDirZ: number;
}

/**
 * Exact distance from center to the leeward edge of a centered rectangular footprint
 * (baseW along X, baseD along Z) along the wind travel vector.
 * Wind angle 0 deg hits the front (+Z face), so wind travels toward (0, -1).
 */
export function computeBaseLeverArm(baseW: number, baseD: number, windAngleDeg: number): number {
  const rad = (windAngleDeg * Math.PI) / 180;
  // Unit vector pointing FROM wind source TOWARD building (or reverse; symmetric!)
  const nx = Math.abs(Math.sin(rad));
  const nz = Math.abs(Math.cos(rad));
  // Support function of a rectangle centered at origin: (w/2)|nx| + (d/2)|nz|
  return 0.5 * baseW * nx + 0.5 * baseD * nz;
}

/**
 * Projected width D perpendicular to wind (for vortex shedding f_s = St * v / D).
 */
export function computeProjectedWidth(w: number, d: number, windAngleDeg: number): number {
  const rad = (windAngleDeg * Math.PI) / 180;
  return w * Math.abs(Math.cos(rad)) + d * Math.abs(Math.sin(rad));
}

export function computeDragForce(rho: number, cd: number, areaM2: number, speedMs: number): number {
  return 0.5 * rho * cd * areaM2 * speedMs * speedMs;
}

export function computeStaticStability(inp: StaticInputs): StaticResults {
  const rho = inp.rho ?? RHO_AIR;
  const totalMassKg = Math.max(0.001, inp.modelMassKg + inp.ballastKg);
  const weightN = totalMassKg * G;
  const rad = (inp.windAngleDeg * Math.PI) / 180;
  // Wind originates at (+sin, +cos) and blows toward (-sin, -cos)
  const windDirX = -Math.sin(rad);
  const windDirZ = -Math.cos(rad);

  const area = Math.max(1e-7, inp.areaM2);
  const hcp = Math.max(1e-5, inp.hcpM);
  const leverArmM = computeBaseLeverArm(inp.baseWM, inp.baseDM, inp.windAngleDeg);

  const dragForceN = computeDragForce(rho, inp.cd, area, inp.windSpeed);
  const liftForceN = computeDragForce(rho, CL_VORTEX, area, inp.windSpeed);
  const frictionForceN = inp.muFriction * weightN;
  const overturningMomentNm = dragForceN * hcp;
  const restoringMomentNm = weightN * leverArmM;

  const denomArea = Math.max(1e-9, rho * inp.cd * area);
  const vTip = Math.sqrt(Math.max(0, (2 * weightN * leverArmM) / (denomArea * hcp)));
  const vSlide = inp.slidingStop
    ? Infinity
    : Math.sqrt(Math.max(0, (2 * inp.muFriction * weightN) / denomArea));

  const tipSafetyFactor = overturningMomentNm > 1e-12 ? restoringMomentNm / overturningMomentNm : Infinity;
  const slideSafetyFactor = inp.slidingStop
    ? Infinity
    : dragForceN > 1e-12
      ? frictionForceN / dragForceN
      : Infinity;

  let status: StabilityStatus = 'STABLE';
  const tipping = overturningMomentNm > restoringMomentNm;
  const sliding = !inp.slidingStop && dragForceN > frictionForceN;
  if (tipping && sliding) {
    status = tipSafetyFactor <= slideSafetyFactor ? 'TIPPING' : 'SLIDING';
  } else if (tipping) {
    status = 'TIPPING';
  } else if (sliding) {
    status = 'SLIDING';
  } else if (Math.min(tipSafetyFactor, slideSafetyFactor) < 1.35) {
    status = 'WARNING';
  }

  const D = Math.max(0.002, inp.charWidthM);
  const vortexFreqHz = (STROUHAL_RECT * inp.windSpeed) / D;
  const vResonance = (inp.buildingFreqHz * D) / STROUHAL_RECT;

  return {
    totalMassKg,
    weightN,
    leverArmM,
    dragForceN,
    frictionForceN,
    overturningMomentNm,
    restoringMomentNm,
    vTip,
    vSlide,
    tipSafetyFactor,
    slideSafetyFactor,
    status,
    vortexFreqHz,
    vResonance,
    liftForceN,
    windDirX,
    windDirZ,
  };
}

/**
 * Fallback analytical silhouette area & centre of pressure height (used in tests
 * and before WebGL orthographic silhouette pass finishes).
 */
export function estimateAnalyticalSilhouette(
  heightM: number,
  baseWM: number,
  baseDM: number,
  windAngleDeg: number,
  includeMast: boolean
): { areaM2: number; hcpM: number } {
  const shaftW = baseWM / 1.9;
  const shaftD = shaftW / 1.3;
  const midW = baseWM * 0.84;
  const midD = baseDM * 0.88;
  const upperW = shaftW * 0.78;
  const upperD = shaftD * 0.78;
  const crownW = shaftW * 0.58;
  const crownD = shaftD * 0.58;
  const mastD = Math.min(shaftW, shaftD) * 0.52;

  const tiers = [
    { y0: 0, y1: 0.05 * heightM, w: baseWM, d: baseDM },
    { y0: 0.05 * heightM, y1: 0.12 * heightM, w: midW, d: midD },
    { y0: 0.12 * heightM, y1: 0.72 * heightM, w: shaftW, d: shaftD },
    { y0: 0.72 * heightM, y1: 0.78 * heightM, w: upperW, d: upperD },
    { y0: 0.78 * heightM, y1: 0.84 * heightM, w: crownW, d: crownD },
  ];
  if (includeMast) {
    tiers.push({ y0: 0.84 * heightM, y1: 0.92 * heightM, w: mastD, d: mastD });
    tiers.push({ y0: 0.92 * heightM, y1: heightM, w: mastD * 0.2, d: mastD * 0.2 });
  }

  let totalArea = 0;
  let moment = 0;
  for (const t of tiers) {
    const pw = computeProjectedWidth(t.w, t.d, windAngleDeg);
    const a = pw * (t.y1 - t.y0);
    totalArea += a;
    moment += a * 0.5 * (t.y0 + t.y1);
  }
  return {
    areaM2: totalArea,
    hcpM: totalArea > 0 ? moment / totalArea : 0.45 * heightM,
  };
}

/**
 * Optimal tuned pendulum length for building frequency f_b:
 * L = g / (2 * pi * f_b)^2
 */
export function computeTunedLength(buildingFreqHz: number): number {
  const wb = 2 * Math.PI * Math.max(0.05, buildingFreqHz);
  return G / (wb * wb);
}

/**
 * Optimal Den Hartog damping ratio approximation for TMD mass ratio mu.
 */
export function computeOptimalDamping(muRatio: number): number {
  const m = Math.max(0.0005, muRatio);
  return Math.sqrt((3 * m) / (8 * (1 + m)));
}

/**
 * Check whether pendulum length L physically fits inside the damper hall (0.62–0.72 H).
 */
export function checkPendulumFit(lengthM: number, hallHeightM: number, mode: SimMode): {
  ok: boolean;
  reason: 'ok' | 'too_long' | 'too_short';
  message: string;
} {
  if (mode === 'real') {
    if (lengthM > 45) {
      return { ok: false, reason: 'too_long', message: `L = ${lengthM.toFixed(1)} m exceeds upper mechanical hall clearance.` };
    }
    if (lengthM < 1.5) {
      return { ok: false, reason: 'too_short', message: `L = ${lengthM.toFixed(2)} m is too short for a real tower period.` };
    }
    return { ok: true, reason: 'ok', message: `Tuned near ${(2 * Math.PI * Math.sqrt(lengthM / G)).toFixed(2)} s period.` };
  }
  const maxFit = hallHeightM * 0.78;
  const minFit = 0.004; // 4 mm minimum printable/buildable thread length
  if (lengthM > maxFit) {
    return {
      ok: false,
      reason: 'too_long',
      message: `Too long (${(lengthM * 1000).toFixed(1)} mm > ${(maxFit * 1000).toFixed(1)} mm hall headroom). Use a lower f_b or taller cavity.`,
    };
  }
  if (lengthM < minFit) {
    return {
      ok: false,
      reason: 'too_short',
      message: `Too short (${(lengthM * 1000).toFixed(1)} mm < 4 mm) to build reliably with thread and bob.`,
    };
  }
  return { ok: true, reason: 'ok', message: `Fits inside damper hall (${(lengthM * 1000).toFixed(1)} mm / ${(maxFit * 1000).toFixed(1)} mm max).` };
}

/**
 * 2-DOF Coupled Building + Pendulum ODE State (one axis).
 * x'' = -wb^2 * x - 2*zb*wb * x' + mu * (wp^2*(y - x) + 2*zp*wp*(y' - x')) + fExt
 * y'' = -(wp^2*(y - x) + 2*zp*wp*(y' - x')) - aGround
 */
export interface AxisState {
  x: number; // building top displacement (m)
  vx: number; // building top velocity (m/s)
  y: number; // pendulum absolute displacement (m)
  vy: number; // pendulum absolute velocity (m/s)
}

export interface DamperParams {
  fbHz: number; // building natural frequency f_b (Hz)
  zetaB: number; // structural damping ratio (e.g. 0.015–0.025)
  mu: number; // mass ratio m_p / m_b (e.g. 0.003 real, 0.08 model)
  lengthM: number; // pendulum length L (m)
  zetaP: number; // damper piston damping ratio (0..0.4)
  damperEnabled: boolean; // if false, pendulum is locked to building
}

function axisDerivatives(
  s: AxisState,
  p: DamperParams,
  fOverM: number,
  aGround: number
): AxisState {
  const wb = 2 * Math.PI * Math.max(0.05, p.fbHz);
  const wp = Math.sqrt(G / Math.max(0.0002, p.lengthM));

  if (!p.damperEnabled) {
    const ax = -wb * wb * s.x - 2 * p.zetaB * wb * s.vx + fOverM - aGround;
    return { x: s.vx, vx: ax, y: s.vx, vy: ax };
  }

  const rel = s.y - s.x;
  const vrel = s.vy - s.vx;
  const coupling = wp * wp * rel + 2 * p.zetaP * wp * vrel;

  const ax = -wb * wb * s.x - 2 * p.zetaB * wb * s.vx + p.mu * coupling + fOverM - aGround;
  const ay = -coupling - aGround;

  return { x: s.vx, vx: ax, y: s.vy, vy: ay };
}

/**
 * Fourth-order Runge-Kutta step for high numerical stability across 1–30 Hz.
 */
export function stepAxisRK4(
  s: AxisState,
  dt: number,
  p: DamperParams,
  fOverM: number,
  aGround: number
): AxisState {
  const k1 = axisDerivatives(s, p, fOverM, aGround);
  const s2: AxisState = {
    x: s.x + 0.5 * dt * k1.x,
    vx: s.vx + 0.5 * dt * k1.vx,
    y: s.y + 0.5 * dt * k1.y,
    vy: s.vy + 0.5 * dt * k1.vy,
  };
  const k2 = axisDerivatives(s2, p, fOverM, aGround);
  const s3: AxisState = {
    x: s.x + 0.5 * dt * k2.x,
    vx: s.vx + 0.5 * dt * k2.vx,
    y: s.y + 0.5 * dt * k2.y,
    vy: s.vy + 0.5 * dt * k2.vy,
  };
  const k3 = axisDerivatives(s3, p, fOverM, aGround);
  const s4: AxisState = {
    x: s.x + dt * k3.x,
    vx: s.vx + dt * k3.vx,
    y: s.y + dt * k3.y,
    vy: s.vy + dt * k3.vy,
  };
  const k4 = axisDerivatives(s4, p, fOverM, aGround);

  const next: AxisState = {
    x: s.x + (dt / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x),
    vx: s.vx + (dt / 6) * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx),
    y: p.damperEnabled ? s.y + (dt / 6) * (k1.y + 2 * k2.y + 2 * k3.y + k4.y) : 0,
    vy: p.damperEnabled ? s.vy + (dt / 6) * (k1.vy + 2 * k2.vy + 2 * k3.vy + k4.vy) : 0,
  };
  if (!p.damperEnabled) {
    next.y = next.x;
    next.vy = next.vx;
  }
  return next;
}

/**
 * Compute time (seconds) for an initial horizontal push to decay so its peak envelope
 * stays <= 20% of the initial displacement, for both damper locked and damper ON.
 */
export function computeDecayTimeTo20Percent(p: DamperParams): {
  lockedSec: number;
  onSec: number;
  reductionPct: number;
} {
  const simulate = (enabled: boolean): number => {
    const params = { ...p, damperEnabled: enabled };
    const period = 1 / Math.max(0.05, p.fbHz);
    const maxTime = period * 60;
    const dt = Math.min(0.002, period / 60);
    let state: AxisState = { x: 1.0, vx: 0, y: 1.0, vy: 0 };
    const energyThreshold = 0.20 * 0.20; // 20% amplitude threshold
    const wb = 2 * Math.PI * Math.max(0.05, p.fbHz);
    let lastAbove = 0;
    let t = 0;
    while (t < maxTime) {
      state = stepAxisRK4(state, dt, params, 0, 0);
      t += dt;
      // Instantaneous mechanical energy proxy normalized to initial potential energy (0.5 * wb^2 * 1^2)
      const normAmp = Math.sqrt(state.x * state.x + (state.vx / wb) * (state.vx / wb));
      if (normAmp > 0.20) {
        lastAbove = t;
      } else if (t - lastAbove > period * 1.5 && energyThreshold > 0) {
        break;
      }
    }
    return lastAbove > 0 ? lastAbove : maxTime;
  };

  const lockedSec = simulate(false);
  const onSec = simulate(true);
  const reductionPct = lockedSec > 0 ? ((lockedSec - onSec) / lockedSec) * 100 : 0;
  return { lockedSec, onSec, reductionPct };
}

/**
 * Complex arithmetic helper for exact steady-state harmonic frequency response.
 */
export interface FreqResponsePoint {
  freqHz: number;
  ratio: number; // f / f_b
  ampLocked: number; // dynamic magnification |X / X_static| without damper
  ampOn: number; // dynamic magnification |X / X_static| with TMD
}

export function computeFrequencyResponseCurve(p: DamperParams, samples = 96): FreqResponsePoint[] {
  const wb = 2 * Math.PI * Math.max(0.05, p.fbHz);
  const wp = Math.sqrt(G / Math.max(0.0002, p.lengthM));
  const fMin = p.fbHz * 0.45;
  const fMax = p.fbHz * 1.55;
  const out: FreqResponsePoint[] = [];

  for (let i = 0; i < samples; i++) {
    const f = fMin + (i / (samples - 1)) * (fMax - fMin);
    const w = 2 * Math.PI * f;

    // Without damper: H(w) = wb^2 / ((wb^2 - w^2) + i*(2*zb*wb*w))
    const re0 = wb * wb - w * w;
    const im0 = 2 * p.zetaB * wb * w;
    const ampLocked = (wb * wb) / Math.max(1e-9, Math.hypot(re0, im0));

    // With damper: 2x2 harmonic impedance matrix
    // [ (wb^2 - w^2 + mu*wp^2) + i*w*(2*zb*wb + 2*mu*zp*wp) ,  -mu*(wp^2 + i*2*zp*wp*w) ]
    // [ -(wp^2 + i*2*zp*wp*w)                              ,  (wp^2 - w^2) + i*2*zp*wp*w ]
    const aRe = wb * wb - w * w + p.mu * wp * wp;
    const aIm = w * (2 * p.zetaB * wb + 2 * p.mu * p.zetaP * wp);
    const cRe = wp * wp;
    const cIm = 2 * p.zetaP * wp * w;
    const dRe = wp * wp - w * w;
    const dIm = cIm;

    // det = A*D - mu*C^2
    const adRe = aRe * dRe - aIm * dIm;
    const adIm = aRe * dIm + aIm * dRe;
    const ccRe = cRe * cRe - cIm * cIm;
    const ccIm = 2 * cRe * cIm;
    const detRe = adRe - p.mu * ccRe;
    const detIm = adIm - p.mu * ccIm;

    // X = (D * wb^2) / det
    const numMag = wb * wb * Math.hypot(dRe, dIm);
    const denMag = Math.max(1e-12, Math.hypot(detRe, detIm));
    const ampOn = numMag / denMag;

    out.push({
      freqHz: f,
      ratio: f / p.fbHz,
      ampLocked: Math.min(ampLocked, 45),
      ampOn: Math.min(ampOn, 45),
    });
  }
  return out;
}

/**
 * Deterministic earthquake ground acceleration waveform (m/s^2).
 */
export function sampleGroundAccel(
  quakeElapsedSec: number,
  quakeType: QuakeType,
  quakeFreqHz: number,
  peakAccelMs2: number,
  durationSec: number
): number {
  if (quakeElapsedSec < 0 || quakeElapsedSec > durationSec) return 0;
  const env = Math.sin((Math.PI * quakeElapsedSec) / durationSec);
  const smoothEnv = env * env;

  if (quakeType === 'sine') {
    return peakAccelMs2 * smoothEnv * Math.sin(2 * Math.PI * quakeFreqHz * quakeElapsedSec);
  }
  // Multi-harmonic pseudo-random earthquake ground motion record (deterministic!)
  const t = quakeElapsedSec;
  const f1 = quakeFreqHz;
  const s =
    0.55 * Math.sin(2 * Math.PI * f1 * t + 0.3) +
    0.35 * Math.sin(2 * Math.PI * (f1 * 1.618) * t + 1.1) +
    0.28 * Math.sin(2 * Math.PI * (f1 * 0.67) * t + 2.4) +
    0.20 * Math.sin(2 * Math.PI * (f1 * 2.31) * t + 0.7) +
    0.15 * Math.cos(2 * Math.PI * (f1 * 3.17) * t + 1.9);
  return peakAccelMs2 * smoothEnv * s;
}

/**
 * Drag force vs wind speed series (0..15 m/s) for the engineering curve chart.
 */
export function computeDragCurve(
  rho: number,
  cd: number,
  areaM2: number,
  maxSpeed = 15,
  steps = 31
): Array<{ v: number; dragN: number }> {
  const pts: Array<{ v: number; dragN: number }> = [];
  for (let i = 0; i < steps; i++) {
    const v = (i / (steps - 1)) * maxSpeed;
    pts.push({ v, dragN: computeDragForce(rho, cd, areaM2, v) });
  }
  return pts;
}

export interface TrialRecord {
  id: string;
  timestamp: string;
  mode: SimMode;
  windSpeed: number;
  windAngleDeg: number;
  totalMassKg: number;
  ballastKg: number;
  cd: number;
  muFriction: number;
  widthScale: number;
  damperEnabled: boolean;
  muDamperPct: number;
  pendulumLengthCm: number;
  zetaP: number;
  status: StabilityStatus;
  dragForceN: number;
  vTip: number;
  vSlide: number;
  tipSF: number;
  peakSwayMm: number;
}

export function trialsToCsv(trials: TrialRecord[]): string {
  const header = [
    'ID', 'Timestamp', 'Mode', 'Wind_m_s', 'Direction_deg', 'TotalMass_kg',
    'Ballast_kg', 'Cd', 'Friction_mu', 'WidthScale', 'DamperOn', 'MassRatio_pct',
    'PendulumL_cm', 'ZetaP', 'Status', 'DragForce_N', 'vTip_m_s', 'vSlide_m_s',
    'TipSafetyFactor', 'PeakSway_mm',
  ];
  const rows = trials.map((t) => [
    t.id, t.timestamp, t.mode, t.windSpeed.toFixed(2), t.windAngleDeg.toFixed(0),
    t.totalMassKg.toFixed(3), t.ballastKg.toFixed(3), t.cd.toFixed(2), t.muFriction.toFixed(2),
    t.widthScale.toFixed(2), t.damperEnabled ? 'ON' : 'LOCKED', t.muDamperPct.toFixed(2),
    t.pendulumLengthCm.toFixed(2), t.zetaP.toFixed(3), t.status, t.dragForceN.toFixed(4),
    t.vTip.toFixed(2), Number.isFinite(t.vSlide) ? t.vSlide.toFixed(2) : 'STOP',
    Number.isFinite(t.tipSF) ? t.tipSF.toFixed(2) : 'INF', t.peakSwayMm.toFixed(2),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
