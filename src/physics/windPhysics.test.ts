import test from 'node:test';
import assert from 'node:assert/strict';
import {
  G,
  computeBaseLeverArm,
  computeDragForce,
  computeStaticStability,
  computeTunedLength,
  computeFrequencyResponseCurve,
  computeDecayTimeTo20Percent,
  estimateAnalyticalSilhouette,
  stepAxisRK4,
  checkPendulumFit,
  trialsToCsv,
} from './windPhysics';

test('lever arm follows rectangular footprint geometry at 0, 45, and 90 degrees', () => {
  const w = 0.08;
  const d = 0.04;
  assert.ok(Math.abs(computeBaseLeverArm(w, d, 0) - 0.02) < 1e-9);
  assert.ok(Math.abs(computeBaseLeverArm(w, d, 90) - 0.04) < 1e-9);
  assert.ok(Math.abs(computeBaseLeverArm(w, d, 180) - 0.02) < 1e-9);
  const expected45 = (0.04 + 0.02) * Math.SQRT1_2;
  assert.ok(Math.abs(computeBaseLeverArm(w, d, 45) - expected45) < 1e-9);
});

test('drag force follows F_D = 1/2 * rho * C_D * A * v^2', () => {
  const fd = computeDragForce(1.225, 1.2, 0.01, 10);
  assert.ok(Math.abs(fd - 0.735) < 1e-9);
});

test('static stability classifies STABLE, TIPPING, and SLIDING properly', () => {
  const sil = estimateAnalyticalSilhouette(0.215, 0.061, 0.033, 0, true);
  assert.ok(sil.areaM2 > 0.004 && sil.areaM2 < 0.012);
  assert.ok(sil.hcpM > 0.06 && sil.hcpM < 0.12);

  const calm = computeStaticStability({
    windSpeed: 1,
    windAngleDeg: 0,
    modelMassKg: 0.18,
    ballastKg: 0.1,
    cd: 1.2,
    muFriction: 0.4,
    slidingStop: false,
    areaM2: sil.areaM2,
    hcpM: sil.hcpM,
    baseWM: 0.061,
    baseDM: 0.033,
    charWidthM: 0.032,
    buildingFreqHz: 5,
  });
  assert.equal(calm.status, 'STABLE');
  assert.ok(calm.vTip > 5, `Expected vTip > 5, got ${calm.vTip}`);
  assert.ok(calm.vSlide > 5, `Expected vSlide > 5, got ${calm.vSlide}`);

  const gale = computeStaticStability({
    windSpeed: 15,
    windAngleDeg: 0,
    modelMassKg: 0.06,
    ballastKg: 0,
    cd: 1.2,
    muFriction: 0.4,
    slidingStop: true,
    areaM2: sil.areaM2,
    hcpM: sil.hcpM,
    baseWM: 0.061,
    baseDM: 0.033,
    charWidthM: 0.032,
    buildingFreqHz: 5,
  });
  assert.equal(gale.status, 'TIPPING');
  assert.equal(Number.isFinite(gale.vSlide), false);

  const slick = computeStaticStability({
    windSpeed: 12,
    windAngleDeg: 90,
    modelMassKg: 0.06,
    ballastKg: 0,
    cd: 1.2,
    muFriction: 0.08,
    slidingStop: false,
    areaM2: sil.areaM2,
    hcpM: sil.hcpM,
    baseWM: 0.08,
    baseDM: 0.06,
    charWidthM: 0.025,
    buildingFreqHz: 5,
  });
  assert.equal(slick.status, 'SLIDING');
});

test('tuned pendulum length matches L = g / (2*pi*f_b)^2', () => {
  const L5 = computeTunedLength(5);
  assert.ok(Math.abs(L5 - G / (Math.PI * 10) ** 2) < 1e-9);
  assert.ok(L5 > 0.009 && L5 < 0.011); // ~9.9 mm for 5 Hz model!

  const Lreal = computeTunedLength(1 / 7.5);
  assert.ok(Lreal > 13 && Lreal < 15); // ~14 m for 7.5 s real skyscraper period!
});

test('pendulum fit check flags too short / too long lengths', () => {
  assert.equal(checkPendulumFit(0.01, 0.0215, 'model').ok, true);
  assert.equal(checkPendulumFit(0.03, 0.0215, 'model').reason, 'too_long');
  assert.equal(checkPendulumFit(0.001, 0.0215, 'model').reason, 'too_short');
});

test('tuned mass damper strongly flattens resonance peak and speeds 20% decay', () => {
  const p = {
    fbHz: 5,
    zetaB: 0.015,
    mu: 0.08,
    lengthM: computeTunedLength(5),
    zetaP: 0.16,
    damperEnabled: true,
  };
  const curve = computeFrequencyResponseCurve(p, 121);
  const peakLocked = Math.max(...curve.map((c) => c.ampLocked));
  const peakOn = Math.max(...curve.map((c) => c.ampOn));
  assert.ok(peakOn < peakLocked * 0.35, `Expected TMD peak (${peakOn}) << locked peak (${peakLocked})`);

  const decay = computeDecayTimeTo20Percent(p);
  assert.ok(decay.onSec < decay.lockedSec * 0.5, `Expected faster decay: on=${decay.onSec}, locked=${decay.lockedSec}`);
});

test('RK4 integrator decays cleanly with zero forcing', () => {
  const p = {
    fbHz: 5,
    zetaB: 0.02,
    mu: 0.08,
    lengthM: computeTunedLength(5),
    zetaP: 0.15,
    damperEnabled: true,
  };
  let s = { x: 0.01, vx: 0, y: 0.01, vy: 0 };
  for (let i = 0; i < 600; i++) {
    s = stepAxisRK4(s, 0.002, p, 0, 0);
  }
  assert.ok(Math.abs(s.x) < 0.003);
  assert.ok(Number.isFinite(s.y));
});

test('CSV export formats header and rows cleanly', () => {
  const csv = trialsToCsv([{
    id: 'T1',
    timestamp: '2026-12-18T12:00:00Z',
    mode: 'model',
    windSpeed: 5,
    windAngleDeg: 0,
    totalMassKg: 0.25,
    ballastKg: 0.1,
    cd: 1.2,
    muFriction: 0.4,
    widthScale: 1.3,
    damperEnabled: true,
    muDamperPct: 8,
    pendulumLengthCm: 0.99,
    zetaP: 0.15,
    status: 'STABLE',
    dragForceN: 0.09,
    vTip: 8.5,
    vSlide: 11.2,
    tipSF: 2.9,
    peakSwayMm: 1.4,
  }]);
  assert.match(csv, /^ID,Timestamp,Mode,/);
  assert.match(csv, /T1,2026-12-18T12:00:00Z,model,5\.00,0,/);
});
