import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  Lightbulb,
  Moon,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  RHO_AIR,
  SimMode,
  StabilityStatus,
  TrialRecord,
  checkPendulumFit,
  computeDecayTimeTo20Percent,
  computeDragCurve,
  computeFrequencyResponseCurve,
  computeStaticStability,
  computeTunedLength,
  estimateAnalyticalSilhouette,
  trialsToCsv,
} from './physics/windPhysics';
import { computeTowerDimensions } from '../shared/buildTower.mjs';
import {
  LiveTelemetry,
  SimControlState,
  TowerViewport,
  TowerViewportHandle,
} from './scene/TowerViewport';
import type { InteractiveMeta } from './scene/cityLife';
import { DragForceChart, FrequencyResponseChart, LiveSwayChart } from './components/Charts';
import { downloadTextFile, exportTowerGlbFromBrowser, exportTowerStlFromBrowser } from './utils/exporters';

type DockTab = 'wind' | 'damper' | 'charts' | 'export';

const INITIAL_STATE: SimControlState = {
  windSpeed: 5.5,
  windAngleDeg: 0,
  modelMassKg: 0.16,
  ballastKg: 0.12,
  cd: 1.2,
  muFriction: 0.4,
  slidingStop: false,
  heightCm: 21.5,
  baseWidthCm: 0, // 0 => auto from height & widthScale
  widthScale: 1.0,
  includeDamper: true,
  cutaway: false,
  includeMast: true,
  night: false,
  lampBoost: false,
  crownLightColor: '#8ad8ff',
  mode: 'model',
  buildingFreqHz: 5.0,
  muDamperPct: 8.0,
  pendulumLengthCm: Number((computeTunedLength(5.0) * 100).toFixed(2)),
  zetaP: 0.16,
  exaggeration: 4,
  quakeType: 'sine',
  quakeFreqHz: 5.0,
  quakeStrength: 3.5,
};

function statusStyle(status: StabilityStatus) {
  switch (status) {
    case 'STABLE':
      return {
        label: 'STABLE',
        cls: 'bg-emerald-950/95 border-emerald-500/60 text-emerald-300',
        Icon: ShieldCheck,
      };
    case 'WARNING':
      return {
        label: 'WARNING',
        cls: 'bg-amber-950/95 border-amber-500/60 text-amber-300',
        Icon: ShieldAlert,
      };
    case 'TIPPING':
      return {
        label: 'TIPPING',
        cls: 'bg-rose-950/95 border-rose-500/70 text-rose-200',
        Icon: ShieldAlert,
      };
    case 'SLIDING':
      return {
        label: 'SLIDING',
        cls: 'bg-orange-950/95 border-orange-500/70 text-orange-200',
        Icon: ShieldAlert,
      };
  }
}

export default function App() {
  const viewportRef = useRef<TowerViewportHandle | null>(null);
  const [sim, setSim] = useState<SimControlState>(INITIAL_STATE);
  const [activeTab, setActiveTab] = useState<DockTab>('wind');
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [fitPrinter, setFitPrinter] = useState<boolean>(true);
  const [exportStatus, setExportStatus] = useState<string>('');
  const [inspected, setInspected] = useState<InteractiveMeta | null>(null);
  const [trials, setTrials] = useState<TrialRecord[]>([]);

  const dims = useMemo(
    () =>
      computeTowerDimensions({
        height: sim.heightCm / 100,
        widthScale: sim.widthScale,
        baseWidth: sim.baseWidthCm > 0 ? sim.baseWidthCm / 100 : 0,
      }),
    [sim.heightCm, sim.widthScale, sim.baseWidthCm]
  );

  // Analytical fallback so UI reads coherently on frame 0
  const fallbackStatic = useMemo(() => {
    const sil = estimateAnalyticalSilhouette(
      dims.H,
      dims.baseW,
      dims.baseD,
      sim.windAngleDeg,
      sim.includeMast
    );
    const windRad = (sim.windAngleDeg * Math.PI) / 180;
    const charW = dims.shaftW * Math.abs(Math.cos(windRad)) + dims.shaftD * Math.abs(Math.sin(windRad));
    return {
      areaM2: sil.areaM2,
      hcpM: sil.hcpM,
      res: computeStaticStability({
        windSpeed: sim.windSpeed,
        windAngleDeg: sim.windAngleDeg,
        modelMassKg: sim.modelMassKg,
        ballastKg: sim.ballastKg,
        cd: sim.cd,
        muFriction: sim.muFriction,
        slidingStop: sim.slidingStop,
        areaM2: sil.areaM2,
        hcpM: sil.hcpM,
        baseWM: dims.baseW,
        baseDM: dims.baseD,
        charWidthM: charW,
        buildingFreqHz: sim.mode === 'real' ? 1 / 7.5 : sim.buildingFreqHz,
      }),
    };
  }, [dims, sim]);

  const [telemetry, setTelemetry] = useState<LiveTelemetry>({
    areaM2: fallbackStatic.areaM2,
    hcpM: fallbackStatic.hcpM,
    staticResults: fallbackStatic.res,
    swayTopOnMm: 0,
    swayTopOffMm: 0,
    pendulumAngleDeg: 0,
    history: [],
    quakeActive: false,
    failureAngleDeg: 0,
  });

  const effectiveFb = sim.mode === 'real' ? 1 / 7.5 : sim.buildingFreqHz;
  const damperParams = useMemo(
    () => ({
      fbHz: effectiveFb,
      zetaB: sim.mode === 'real' ? 0.012 : 0.018,
      mu: sim.muDamperPct / 100,
      lengthM: sim.pendulumLengthCm / 100,
      zetaP: sim.zetaP,
      damperEnabled: sim.includeDamper,
    }),
    [effectiveFb, sim.mode, sim.muDamperPct, sim.pendulumLengthCm, sim.zetaP, sim.includeDamper]
  );

  const freqCurve = useMemo(() => computeFrequencyResponseCurve(damperParams, 90), [damperParams]);
  const decayTimes = useMemo(() => computeDecayTimeTo20Percent(damperParams), [damperParams]);
  const dragCurve = useMemo(
    () => computeDragCurve(RHO_AIR, sim.cd, telemetry.areaM2, 15, 31),
    [sim.cd, telemetry.areaM2]
  );
  const fitCheck = useMemo(
    () => checkPendulumFit(sim.pendulumLengthCm / 100, dims.yDamperTop - dims.yDamperBot, sim.mode),
    [sim.pendulumLengthCm, dims.yDamperTop, dims.yDamperBot, sim.mode]
  );

  const stRes = telemetry.staticResults;
  const tipForceN = stRes.restoringMomentNm / Math.max(1e-5, telemetry.hcpM);
  const badge = statusStyle(stRes.status);
  const BadgeIcon = badge.Icon;

  const update = <K extends keyof SimControlState>(key: K, val: SimControlState[K]) => {
    setSim((prev) => ({ ...prev, [key]: val }));
  };

  const switchMode = (newMode: SimMode) => {
    const fb = newMode === 'real' ? 1 / 7.5 : 5.0;
    const tunedCm = computeTunedLength(fb) * 100;
    setSim((prev) => ({
      ...prev,
      mode: newMode,
      buildingFreqHz: newMode === 'real' ? 0.133 : 5.0,
      muDamperPct: newMode === 'real' ? 0.3 : 8.0,
      pendulumLengthCm: Number(tunedCm.toFixed(newMode === 'real' ? 1 : 2)),
      zetaP: newMode === 'real' ? 0.08 : 0.16,
      quakeFreqHz: Number(fb.toFixed(2)),
    }));
    viewportRef.current?.resetFailure();
  };

  const tunePendulum = () => {
    const L = computeTunedLength(effectiveFb) * 100;
    update('pendulumLengthCm', Number(L.toFixed(sim.mode === 'real' ? 1 : 2)));
  };

  const recordTrial = () => {
    const rec: TrialRecord = {
      id: `T${trials.length + 1}`,
      timestamp: new Date().toISOString().slice(11, 19),
      mode: sim.mode,
      windSpeed: sim.windSpeed,
      windAngleDeg: sim.windAngleDeg,
      totalMassKg: stRes.totalMassKg,
      ballastKg: sim.ballastKg,
      cd: sim.cd,
      muFriction: sim.muFriction,
      widthScale: sim.widthScale,
      damperEnabled: sim.includeDamper,
      muDamperPct: sim.muDamperPct,
      pendulumLengthCm: sim.pendulumLengthCm,
      zetaP: sim.zetaP,
      status: stRes.status,
      dragForceN: stRes.dragForceN,
      vTip: stRes.vTip,
      vSlide: stRes.vSlide,
      tipSF: stRes.tipSafetyFactor,
      peakSwayMm: sim.includeDamper ? telemetry.swayTopOnMm : telemetry.swayTopOffMm,
    };
    setTrials((prev) => [rec, ...prev]);
  };

  const handleExportStl = (splitMode: 'full' | 'lower' | 'upper' | 'damperOnly') => {
    try {
      exportTowerStlFromBrowser({
        heightM: sim.heightCm / 100,
        widthScale: sim.widthScale,
        baseWidthM: sim.baseWidthCm / 100,
        includeMast: sim.includeMast,
        includeDamper: sim.includeDamper,
        fitPrinter215mm: fitPrinter,
        splitMode,
      });
      setExportStatus(`Exported ${splitMode} STL (mm, Z-up${fitPrinter ? ', 215 mm fit' : ''}).`);
    } catch (e) {
      setExportStatus(`STL export failed: ${(e as Error).message}`);
    }
  };

  const handleExportGlb = async () => {
    try {
      await exportTowerGlbFromBrowser({
        heightM: sim.heightCm / 100,
        widthScale: sim.widthScale,
        baseWidthM: sim.baseWidthCm / 100,
        includeMast: sim.includeMast,
        includeDamper: sim.includeDamper,
        fitPrinter215mm: fitPrinter,
      });
      setExportStatus('Exported empire_state_damper.glb for Blender.');
    } catch (e) {
      setExportStatus(`GLB export failed: ${(e as Error).message}`);
    }
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none">
      {/* Full-viewport 3D WebGL Scene */}
      <TowerViewport
        ref={viewportRef}
        state={sim}
        onTelemetry={setTelemetry}
        onInspect={setInspected}
        onToggleLampBoost={() => update('lampBoost', !sim.lampBoost)}
      />

      {/* Interactive 3D City Inspection Toast (shown when user clicks a car, person, lamp, ferry, or tower floor) */}
      {inspected && (
        <div
          role="status"
          className="fixed top-20 left-3 z-30 flex items-start gap-2.5 rounded-lg bg-[#0d1422]/94 border border-amber-400/50 px-3 py-2 shadow-xl max-w-[260px]"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-amber-300 leading-tight">{inspected.title}</div>
            <div className="text-[10px] text-slate-300 mt-0.5 leading-snug">{inspected.detail}</div>
          </div>
          <button
            type="button"
            aria-label="Dismiss info"
            onClick={() => setInspected(null)}
            className="text-slate-400 hover:text-white p-0.5 shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Top-Left Title & Team Addition Disclaimer (no pill clutter, no backdrop-blur) */}
      <header className="pointer-events-none fixed top-3 left-3 z-20 max-w-[330px] sm:max-w-[420px]">
        <div className="pointer-events-auto rounded-lg bg-[#0d1422]/90 border border-slate-700/80 px-3.5 py-2.5 shadow-lg">
          <h1 className="font-display text-[15px] sm:text-[17px] font-bold tracking-tight text-slate-100 leading-tight">
            Empire State Damper Lab
          </h1>
          <p className="text-[11px] text-slate-300/90 mt-0.5 leading-snug">
            {sim.heightCm.toFixed(1)} cm modern glass tower · Team addition: Taipei 101-style golden tuned mass damper
          </p>
        </div>
      </header>

      {/* Top-Right Compact Readout & Camera/Scene Quick Actions */}
      <div className="fixed top-3 right-3 z-20 flex flex-col items-end gap-2">
        <div className="flex flex-wrap items-center justify-end gap-1.5 rounded-lg bg-[#0d1422]/90 border border-slate-700/80 px-2.5 py-1.5 shadow-lg">
          <span
            data-testid="stability-badge"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold font-mono-tab border ${badge.cls}`}
          >
            <BadgeIcon className="w-3.5 h-3.5" aria-hidden="true" />
            {badge.label}
          </span>
          <div className="hidden md:flex items-center gap-3 px-2 text-[11px] font-mono-tab text-slate-300">
            <span>SF {Number.isFinite(stRes.tipSafetyFactor) ? stRes.tipSafetyFactor.toFixed(2) : '∞'}</span>
            <span className="text-slate-600">·</span>
            <span>Sway {(sim.includeDamper ? telemetry.swayTopOnMm : telemetry.swayTopOffMm).toFixed(2)} mm</span>
            <span className="text-slate-600">·</span>
            <span>Pend {telemetry.pendulumAngleDeg.toFixed(1)}°</span>
            <span className="text-slate-600">·</span>
            <span className="text-amber-300">{sim.exaggeration}× bend</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              update('cutaway', !sim.cutaway);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
              sim.cutaway
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-[#0d1422]/90 text-slate-200 border-slate-700 hover:bg-slate-800'
            }`}
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            Cutaway
          </button>
          <button
            type="button"
            onClick={() => {
              update('cutaway', true);
              viewportRef.current?.focusDamper();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium bg-[#0d1422]/90 text-amber-200 border border-slate-700 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            Focus on damper
          </button>
          <button
            type="button"
            aria-label="Toggle day or night lighting"
            onClick={() => update('night', !sim.night)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium bg-[#0d1422]/90 text-slate-200 border border-slate-700 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {sim.night ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5 text-sky-300" />}
            {sim.night ? 'Day' : 'Night'}
          </button>
          {sim.night && (
            <button
              type="button"
              aria-label="Toggle city streetlamp brightness"
              onClick={() => update('lampBoost', !sim.lampBoost)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                sim.lampBoost
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-[#0d1422]/90 text-amber-200 border-slate-700 hover:bg-slate-800'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
              Lamps
            </button>
          )}
          <button
            type="button"
            aria-label="Reset camera view"
            onClick={() => viewportRef.current?.resetCamera()}
            className="inline-flex items-center p-1.5 rounded-md bg-[#0d1422]/90 text-slate-300 border border-slate-700 hover:bg-slate-800 transition-colors"
            title="Reset camera"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible Bottom Control Dock (zero side-panel occlusion over the 3D tower!) */}
      <section
        aria-label="Simulator controls dock"
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(980px,calc(100vw-24px))]"
      >
        {/* Dock Tab Bar + Collapse Handle */}
        <div className="flex items-end justify-between gap-2 px-1">
          <div role="tablist" aria-label="Control categories" className="flex items-center gap-1 bg-[#0d1422]/92 border border-b-0 border-slate-700/80 rounded-t-lg p-1 overflow-x-auto max-w-[calc(100%-116px)]">
            {([
              { id: 'wind', label: 'Wind & Structure' },
              { id: 'damper', label: 'Damper & Sway' },
              { id: 'charts', label: 'Charts & Log' },
              { id: 'export', label: 'View & Export' },
            ] as const).map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={activeTab === t.id}
                onClick={() => {
                  setActiveTab(t.id);
                  setDockOpen(true);
                }}
                className={`px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === t.id && dockOpen
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDockOpen((o) => !o)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-t-lg bg-[#0d1422]/92 border border-b-0 border-slate-700/80 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
          >
            {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            {dockOpen ? 'Hide Controls' : 'Show Controls'}
          </button>
        </div>

        {/* Dock Body */}
        {dockOpen && (
          <div className="bg-[#0d1422]/94 border border-slate-700/80 rounded-b-lg rounded-tr-lg p-3.5 shadow-2xl max-h-[42vh] overflow-y-auto dock-scroll">
            {activeTab === 'wind' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Column 1: Wind Speed & Direction */}
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor="wind-speed" className="text-slate-300 flex items-center gap-1.5">
                        <Wind className="w-3.5 h-3.5 text-sky-400" /> Wind speed
                      </label>
                      <span className="font-mono-tab text-sky-300">{sim.windSpeed.toFixed(1)} m/s</span>
                    </div>
                    <input
                      id="wind-speed"
                      type="range"
                      min={0}
                      max={15}
                      step={0.1}
                      value={sim.windSpeed}
                      onChange={(e) => update('windSpeed', Number(e.target.value))}
                      className="lab-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor="wind-dir" className="text-slate-300">Wind direction</label>
                      <span className="font-mono-tab text-slate-200">{sim.windAngleDeg}°</span>
                    </div>
                    <input
                      id="wind-dir"
                      type="range"
                      min={0}
                      max={359}
                      step={1}
                      value={sim.windAngleDeg}
                      onChange={(e) => update('windAngleDeg', Number(e.target.value))}
                      className="lab-slider"
                    />
                    <div className="flex gap-1.5 mt-1.5">
                      {[0, 45, 90].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => update('windAngleDeg', deg)}
                          className={`flex-1 py-1 text-[11px] font-mono-tab rounded border transition-colors ${
                            sim.windAngleDeg === deg
                              ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                              : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => viewportRef.current?.resetFailure()}
                        className="px-2 py-1 text-[11px] rounded border border-slate-700 text-slate-300 hover:bg-slate-800"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sim.slidingStop}
                      onChange={(e) => update('slidingStop', e.target.checked)}
                      className="accent-amber-500"
                    />
                    Sliding stop (base lip)
                  </label>
                </div>

                {/* Column 2: Mass, Friction, Proportions */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <label htmlFor="model-mass" className="text-slate-300">Model mass</label>
                        <span className="font-mono-tab text-slate-200">{(sim.modelMassKg * 1000).toFixed(0)} g</span>
                      </div>
                      <input id="model-mass" type="range" min={0.04} max={0.6} step={0.01} value={sim.modelMassKg} onChange={(e) => update('modelMassKg', Number(e.target.value))} className="lab-slider" />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <label htmlFor="ballast" className="text-slate-300">Ballast</label>
                        <span className="font-mono-tab text-slate-200">{(sim.ballastKg * 1000).toFixed(0)} g</span>
                      </div>
                      <input id="ballast" type="range" min={0} max={0.8} step={0.01} value={sim.ballastKg} onChange={(e) => update('ballastKg', Number(e.target.value))} className="lab-slider" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <label htmlFor="cd-val" className="text-slate-300">Drag C_D</label>
                        <span className="font-mono-tab text-slate-200">{sim.cd.toFixed(2)}</span>
                      </div>
                      <input id="cd-val" type="range" min={0.6} max={2.0} step={0.05} value={sim.cd} onChange={(e) => update('cd', Number(e.target.value))} className="lab-slider" />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <label htmlFor="mu-fric" className="text-slate-300">Friction μ</label>
                        <span className="font-mono-tab text-slate-200">{sim.muFriction.toFixed(2)}</span>
                      </div>
                      <input id="mu-fric" type="range" min={0.05} max={1.0} step={0.05} value={sim.muFriction} onChange={(e) => update('muFriction', Number(e.target.value))} className="lab-slider" />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <div className="flex justify-between text-[10px] mb-1">
                        <label htmlFor="height-cm" className="text-slate-300">Height</label>
                        <span className="font-mono-tab text-slate-200">{sim.heightCm.toFixed(1)}cm</span>
                      </div>
                      <input id="height-cm" type="range" min={12} max={21.9} step={0.5} value={sim.heightCm} onChange={(e) => update('heightCm', Number(e.target.value))} className="lab-slider" />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-1">
                        <label htmlFor="width-scale" className="text-slate-300">Width scale</label>
                        <span className="font-mono-tab text-amber-300">{sim.widthScale.toFixed(2)}×</span>
                      </div>
                      <input id="width-scale" type="range" min={1.0} max={1.6} step={0.05} value={sim.widthScale} onChange={(e) => update('widthScale', Number(e.target.value))} className="lab-slider" />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-1">
                        <label htmlFor="base-w" className="text-slate-300">Base width</label>
                        <span className="font-mono-tab text-slate-200">{(dims.baseW * 100).toFixed(1)}cm</span>
                      </div>
                      <input
                        id="base-w"
                        type="range"
                        min={0}
                        max={12}
                        step={0.2}
                        value={sim.baseWidthCm}
                        onChange={(e) => update('baseWidthCm', Number(e.target.value))}
                        className="lab-slider"
                      />
                    </div>
                  </div>
                </div>

                {/* Column 3: Static Equilibrium Results Table */}
                <div className="bg-slate-950/60 border border-slate-700/70 rounded p-2.5 text-[11px] font-mono-tab">
                  <div className="text-slate-400 font-sans text-[11px] font-medium mb-1.5 flex justify-between">
                    <span>Static Wind Stability</span>
                    <span className="text-sky-300">A = {(telemetry.areaM2 * 1e4).toFixed(1)} cm²</span>
                  </div>
                  <div className="grid grid-cols-2 gap-y-1 gap-x-2">
                    <span className="text-slate-400">h_cp (measured)</span>
                    <span className="text-right text-slate-200">{(telemetry.hcpM * 100).toFixed(2)} cm</span>
                    <span className="text-slate-400">Lever arm L</span>
                    <span className="text-right text-slate-200">{(stRes.leverArmM * 100).toFixed(2)} cm</span>
                    <span className="text-slate-400">Drag F_D</span>
                    <span className="text-right text-rose-300">{stRes.dragForceN.toFixed(3)} N</span>
                    <span className="text-slate-400">v_tip / v_slide</span>
                    <span className="text-right text-amber-300">
                      {stRes.vTip.toFixed(1)} / {Number.isFinite(stRes.vSlide) ? stRes.vSlide.toFixed(1) : 'STOP'} m/s
                    </span>
                    <span className="text-slate-400">Safety factor</span>
                    <span className="text-right text-emerald-300">
                      {Number.isFinite(stRes.tipSafetyFactor) ? stRes.tipSafetyFactor.toFixed(2) : '∞'}× tip
                    </span>
                    <span className="text-slate-400">Vortex f_s / v_res</span>
                    <span className="text-right text-sky-300">
                      {stRes.vortexFreqHz.toFixed(1)} Hz / {stRes.vResonance.toFixed(1)} m/s
                    </span>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'damper' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Column 1: Mode + Building Frequency + Damper Toggle */}
                <div className="space-y-3">
                  <div className="flex gap-1 p-1 bg-slate-950/70 border border-slate-700/70 rounded">
                    <button
                      type="button"
                      onClick={() => switchMode('model')}
                      className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors ${
                        sim.mode === 'model' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Our model (Hz)
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('real')}
                      className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors ${
                        sim.mode === 'real' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Real building (~7.5 s)
                    </button>
                  </div>

                  {sim.mode === 'model' ? (
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <label htmlFor="fb-hz" className="text-slate-300">Sway f_b (measure it)</label>
                        <span className="font-mono-tab text-amber-300">{sim.buildingFreqHz.toFixed(1)} Hz</span>
                      </div>
                      <input id="fb-hz" type="range" min={1} max={30} step={0.5} value={sim.buildingFreqHz} onChange={(e) => update('buildingFreqHz', Number(e.target.value))} className="lab-slider" />
                    </div>
                  ) : (
                    <div className="text-xs text-slate-300 bg-slate-950/60 border border-slate-700/60 rounded px-2.5 py-2 font-mono-tab">
                      Period T_b ≈ 7.5 s (f_b ≈ 0.133 Hz) · Real TMD mass ratio ≈ 0.3% (Taipei 101 reference)
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sim.includeDamper}
                        onChange={(e) => update('includeDamper', e.target.checked)}
                        className="accent-amber-500"
                      />
                      Pendulum damper active
                    </label>
                    <button
                      type="button"
                      onClick={tunePendulum}
                      className="px-2.5 py-1 text-[11px] font-medium rounded border border-amber-500/60 text-amber-200 hover:bg-amber-500/15 whitespace-nowrap"
                    >
                      Tune to building
                    </button>
                  </div>
                </div>

                {/* Column 2: TMD Tuning Parameters */}
                <div className="space-y-2.5">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor="mu-damper" className="text-slate-300">Mass ratio μ</label>
                      <span className="font-mono-tab text-amber-300">{sim.muDamperPct.toFixed(1)}%</span>
                    </div>
                    <input id="mu-damper" type="range" min={0.1} max={10} step={0.1} value={sim.muDamperPct} onChange={(e) => update('muDamperPct', Number(e.target.value))} className="lab-slider" />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label htmlFor="pend-len" className="text-slate-300">Pendulum length L</label>
                      <span className="font-mono-tab text-slate-200">
                        {sim.mode === 'real' ? `${(sim.pendulumLengthCm / 100).toFixed(2)} m` : `${(sim.pendulumLengthCm * 10).toFixed(1)} mm`}
                      </span>
                    </div>
                    <input
                      id="pend-len"
                      type="range"
                      min={sim.mode === 'real' ? 100 : 0.1}
                      max={sim.mode === 'real' ? 4500 : 4.0}
                      step={sim.mode === 'real' ? 25 : 0.05}
                      value={sim.pendulumLengthCm}
                      onChange={(e) => update('pendulumLengthCm', Number(e.target.value))}
                      className="lab-slider"
                    />
                    <div className={`text-[10px] mt-1 ${fitCheck.ok ? 'text-emerald-300/90' : 'text-amber-300'}`}>
                      {fitCheck.message}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <label htmlFor="zeta-p" className="text-slate-300">Piston ζ_p</label>
                        <span className="font-mono-tab text-slate-200">{sim.zetaP.toFixed(2)}</span>
                      </div>
                      <input id="zeta-p" type="range" min={0} max={0.4} step={0.01} value={sim.zetaP} onChange={(e) => update('zetaP', Number(e.target.value))} className="lab-slider" />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <label htmlFor="exag" className="text-slate-300">Exaggeration</label>
                        <span className="font-mono-tab text-amber-300">{sim.exaggeration}×</span>
                      </div>
                      <input id="exag" type="range" min={1} max={12} step={1} value={sim.exaggeration} onChange={(e) => update('exaggeration', Number(e.target.value))} className="lab-slider" />
                    </div>
                  </div>
                </div>

                {/* Column 3: Earthquake Shake & Decay Time to 20% */}
                <div className="space-y-2.5">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => viewportRef.current?.pushTower()}
                      className="flex-1 py-1.5 text-xs font-medium rounded border border-slate-600 text-slate-100 hover:bg-slate-800 whitespace-nowrap"
                    >
                      Push tower
                    </button>
                    <button
                      type="button"
                      onClick={() => viewportRef.current?.triggerQuake()}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                        telemetry.quakeActive
                          ? 'bg-rose-500 text-white'
                          : 'bg-rose-600 hover:bg-rose-500 text-white'
                      }`}
                    >
                      <Waves className="w-3.5 h-3.5" aria-hidden="true" />
                      {telemetry.quakeActive ? 'Shaking…' : 'Shake'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <select
                      aria-label="Earthquake waveform type"
                      value={sim.quakeType}
                      onChange={(e) => update('quakeType', e.target.value as 'sine' | 'record')}
                      className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 flex-1"
                    >
                      <option value="sine">Sine burst</option>
                      <option value="record">Random quake record</option>
                    </select>
                    <input
                      aria-label="Earthquake frequency Hz"
                      type="number"
                      step={0.1}
                      min={0.05}
                      max={30}
                      value={sim.quakeFreqHz}
                      onChange={(e) => update('quakeFreqHz', Math.max(0.05, Number(e.target.value) || 0.1))}
                      className="w-16 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono-tab"
                    />
                    <span className="text-slate-400">Hz</span>
                  </div>
                  <div className="bg-slate-950/60 border border-slate-700/70 rounded p-2 text-[11px] font-mono-tab">
                    <div className="text-slate-400 font-sans mb-1">Decay time to 20% amplitude</div>
                    <div className="flex justify-between">
                      <span className="text-rose-300">Locked: {decayTimes.lockedSec.toFixed(2)} s</span>
                      <span className="text-emerald-300">ON: {decayTimes.onSec.toFixed(2)} s</span>
                    </div>
                    <div className="text-[10px] text-amber-300 mt-0.5">
                      {decayTimes.reductionPct >= 0
                        ? `${decayTimes.reductionPct.toFixed(0)}% faster settling with damper`
                        : 'Detuned damper adds beat oscillation'}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'charts' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <LiveSwayChart history={telemetry.history} />
                  <FrequencyResponseChart
                    data={freqCurve}
                    fbHz={effectiveFb}
                    vortexFreqHz={stRes.vortexFreqHz}
                  />
                  <DragForceChart
                    curve={dragCurve}
                    currentV={sim.windSpeed}
                    currentDragN={stRes.dragForceN}
                    tipForceN={tipForceN}
                    slideForceN={stRes.frictionForceN}
                    slidingStop={sim.slidingStop}
                  />
                </div>

                {/* Trial Log & CSV Export */}
                <div className="border-t border-slate-700/70 pt-2.5">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-medium text-slate-200">
                      Trial Log ({trials.length})
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={recordTrial}
                        className="px-2.5 py-1 text-[11px] font-medium rounded bg-amber-500 text-slate-950 hover:bg-amber-400"
                      >
                        Record trial
                      </button>
                      <button
                        type="button"
                        disabled={trials.length === 0}
                        onClick={() => downloadTextFile(trialsToCsv(trials), 'empire_state_trials.csv')}
                        className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-600 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                      >
                        Export CSV
                      </button>
                    </div>
                  </div>
                  {trials.length === 0 ? (
                    <div className="text-[11px] text-slate-400 py-1">
                      Adjust wind speed, angle, ballast, or damper settings and click “Record trial” to log measurements.
                    </div>
                  ) : (
                    <div className="max-h-24 overflow-y-auto dock-scroll border border-slate-700/60 rounded bg-slate-950/60">
                      <table className="w-full text-[11px] font-mono-tab">
                        <thead className="sticky top-0 bg-slate-900 text-slate-400">
                          <tr>
                            <th className="text-left px-2 py-1">ID</th>
                            <th className="text-right px-2 py-1">Wind</th>
                            <th className="text-right px-2 py-1">Dir</th>
                            <th className="text-right px-2 py-1">Mass</th>
                            <th className="text-center px-2 py-1">TMD</th>
                            <th className="text-right px-2 py-1">Result</th>
                            <th className="px-2 py-1" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                          {trials.map((t) => (
                            <tr key={t.id}>
                              <td className="px-2 py-0.5 text-slate-200">{t.id}</td>
                              <td className="px-2 py-0.5 text-right">{t.windSpeed.toFixed(1)} m/s</td>
                              <td className="px-2 py-0.5 text-right">{t.windAngleDeg}°</td>
                              <td className="px-2 py-0.5 text-right">{(t.totalMassKg * 1000).toFixed(0)} g</td>
                              <td className="px-2 py-0.5 text-center">{t.damperEnabled ? `${t.muDamperPct}%` : 'OFF'}</td>
                              <td className="px-2 py-0.5 text-right text-amber-300">{t.status}</td>
                              <td className="px-2 py-0.5 text-right">
                                <button
                                  type="button"
                                  aria-label={`Delete trial ${t.id}`}
                                  onClick={() => setTrials((prev) => prev.filter((x) => x.id !== t.id))}
                                  className="text-slate-500 hover:text-rose-400"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'export' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2.5 text-xs">
                  <div className="font-medium text-slate-200">Display &amp; Lighting</div>
                  <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={sim.cutaway} onChange={(e) => update('cutaway', e.target.checked)} className="accent-amber-500" />
                    Cutaway front facade (0.68–0.83 H)
                  </label>
                  <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={sim.includeMast} onChange={(e) => update('includeMast', e.target.checked)} className="accent-amber-500" />
                    Mooring mast &amp; antenna (0.84–1.0 H)
                  </label>
                  <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={sim.night} onChange={(e) => update('night', e.target.checked)} className="accent-amber-500" />
                    Night mode (lit windows &amp; blinking beacon)
                  </label>
                  <div className="flex items-center justify-between pt-1">
                    <label htmlFor="crown-col" className="text-slate-300">Crown floodlight colour</label>
                    <input
                      id="crown-col"
                      type="color"
                      value={sim.crownLightColor}
                      onChange={(e) => update('crownLightColor', e.target.value)}
                      className="w-8 h-6 bg-transparent border border-slate-600 rounded cursor-pointer"
                    />
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-200">3D Print STL (mm, Z-up) &amp; GLB</span>
                    <label className="flex items-center gap-1.5 text-[11px] text-amber-300 cursor-pointer">
                      <input type="checkbox" checked={fitPrinter} onChange={(e) => setFitPrinter(e.target.checked)} className="accent-amber-500" />
                      Fit printer (215 mm)
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" onClick={() => handleExportStl('full')} className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-amber-500 text-slate-950 font-semibold hover:bg-amber-400">
                      <Download className="w-3.5 h-3.5" /> Full STL
                    </button>
                    <button type="button" onClick={handleExportGlb} className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-600 text-slate-100 hover:bg-slate-800">
                      <Download className="w-3.5 h-3.5" /> Blender GLB
                    </button>
                    <button type="button" onClick={() => handleExportStl('lower')} className="px-2.5 py-1.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800">
                      Split Lower STL
                    </button>
                    <button type="button" onClick={() => handleExportStl('upper')} className="px-2.5 py-1.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800">
                      Split Upper STL
                    </button>
                    <button type="button" onClick={() => handleExportStl('damperOnly')} className="col-span-2 px-2.5 py-1.5 rounded border border-slate-700 text-amber-200 hover:bg-slate-800">
                      Damper Parts STL (sphere, frame &amp; bumper)
                    </button>
                  </div>
                  {exportStatus && <div className="text-[10px] text-emerald-300">{exportStatus}</div>}
                </div>

                <div className="space-y-2 text-xs">
                  <div className="font-medium text-slate-200">Project Files &amp; Lab Docs</div>
                  <div className="flex flex-col gap-1.5 text-[11px]">
                    <a href="/simulator.html" target="_blank" rel="noreferrer" className="text-sky-300 hover:text-sky-200 underline underline-offset-2">
                      Open standalone single-file HTML simulator (CDN r0.170)
                    </a>
                    <a href="/docs/build_guide.md" target="_blank" rel="noreferrer" className="text-slate-300 hover:text-white underline underline-offset-2">
                      Build guide (printing, oil-cup pendulum, L table)
                    </a>
                    <a href="/docs/experiment_plan.md" target="_blank" rel="noreferrer" className="text-slate-300 hover:text-white underline underline-offset-2">
                      Experiment plan (6 wind &amp; shake-table labs)
                    </a>
                    <a href="/docs/report_template.md" target="_blank" rel="noreferrer" className="text-slate-300 hover:text-white underline underline-offset-2">
                      Report template (scaling limits &amp; physics)
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
