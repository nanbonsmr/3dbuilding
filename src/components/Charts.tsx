import React, { useState } from 'react';
import { FreqResponsePoint } from '../physics/windPhysics';

/**
 * Live Top Sway vs Time (Damper ON vs OFF) SVG graph with legend & hover tooltip.
 */
export const LiveSwayChart: React.FC<{
  history: Array<{ t: number; onMm: number; offMm: number }>;
}> = ({ history }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 360;
  const h = 128;
  const pad = { l: 38, r: 10, t: 12, b: 22 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;

  if (history.length < 2) {
    return (
      <div className="h-[128px] flex items-center justify-center text-xs text-slate-400 border border-slate-700/60 rounded">
        Collecting live sway data…
      </div>
    );
  }

  const maxAbs = Math.max(
    0.5,
    ...history.map((p) => Math.max(Math.abs(p.onMm), Math.abs(p.offMm)))
  );
  const xFor = (i: number) => pad.l + (i / (history.length - 1)) * innerW;
  const yFor = (val: number) => pad.t + innerH * 0.5 - (val / maxAbs) * (innerH * 0.44);

  const pathOff = history.map((p, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(p.offMm).toFixed(1)}`).join(' ');
  const pathOn = history.map((p, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(p.onMm).toFixed(1)}`).join(' ');
  const hoverPt = hoverIdx !== null ? history[hoverIdx] : null;

  return (
    <div className="relative">
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="font-medium text-slate-200">Top Sway vs Time (mm)</span>
        <span className="flex items-center gap-3 text-slate-400">
          <span className="flex items-center gap-1"><span className="inline-block w-3 h-0.5 bg-amber-400" />Damper ON</span>
          <span className="flex items-center gap-1"><span className="inline-block w-3 h-0.5 bg-rose-400/90" />Locked</span>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-[128px] bg-slate-950/60 border border-slate-700/60 rounded cursor-crosshair"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = ((e.clientX - rect.left) / rect.width) * w;
          const idx = Math.round(((mx - pad.l) / innerW) * (history.length - 1));
          setHoverIdx(Math.max(0, Math.min(history.length - 1, idx)));
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <line x1={pad.l} y1={pad.t + innerH / 2} x2={w - pad.r} y2={pad.t + innerH / 2} stroke="#334155" strokeDasharray="3 3" />
        <text x={pad.l - 4} y={pad.t + 8} textAnchor="end" fontSize="9" fill="#94a3b8" className="font-mono-tab">+{maxAbs.toFixed(1)}</text>
        <text x={pad.l - 4} y={pad.t + innerH / 2 + 3} textAnchor="end" fontSize="9" fill="#64748b" className="font-mono-tab">0</text>
        <text x={pad.l - 4} y={h - pad.b} textAnchor="end" fontSize="9" fill="#94a3b8" className="font-mono-tab">-{maxAbs.toFixed(1)}</text>
        <path d={pathOff} fill="none" stroke="#fb7185" strokeWidth="1.5" strokeDasharray="3 2" opacity={0.85} />
        <path d={pathOn} fill="none" stroke="#facc15" strokeWidth="1.8" />
        {hoverPt && hoverIdx !== null && (
          <line x1={xFor(hoverIdx)} y1={pad.t} x2={xFor(hoverIdx)} y2={h - pad.b} stroke="#cbd5e1" strokeWidth="1" opacity={0.5} />
        )}
        <text x={w / 2} y={h - 5} textAnchor="middle" fontSize="9" fill="#64748b">Simulation time (recent window)</text>
      </svg>
      {hoverPt && (
        <div className="absolute top-6 right-2 bg-slate-900/95 border border-slate-700 rounded px-2 py-1 text-[10px] font-mono-tab text-slate-200 pointer-events-none">
          t={hoverPt.t.toFixed(2)}s · ON {hoverPt.onMm.toFixed(2)} mm · OFF {hoverPt.offMm.toFixed(2)} mm
        </div>
      )}
    </div>
  );
};

/**
 * Frequency Response Chart showing resonance peak flattening when damper is ON.
 */
export const FrequencyResponseChart: React.FC<{
  data: FreqResponsePoint[];
  fbHz: number;
  vortexFreqHz: number;
}> = ({ data, fbHz, vortexFreqHz }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 360;
  const h = 128;
  const pad = { l: 38, r: 10, t: 12, b: 22 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;

  const maxAmp = Math.max(8, ...data.map((d) => Math.max(d.ampLocked, d.ampOn)));
  const fMin = data[0]?.freqHz ?? 0;
  const fMax = data[data.length - 1]?.freqHz ?? 1;
  const xFor = (f: number) => pad.l + ((f - fMin) / Math.max(1e-5, fMax - fMin)) * innerW;
  const yFor = (a: number) => pad.t + innerH - (a / maxAmp) * innerH;

  const pathOff = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${xFor(d.freqHz).toFixed(1)},${yFor(d.ampLocked).toFixed(1)}`).join(' ');
  const pathOn = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${xFor(d.freqHz).toFixed(1)},${yFor(d.ampOn).toFixed(1)}`).join(' ');
  const hoverPt = hoverIdx !== null ? data[hoverIdx] : null;
  const vortexInRange = vortexFreqHz >= fMin && vortexFreqHz <= fMax;

  return (
    <div className="relative">
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="font-medium text-slate-200">Frequency Response |X/X_stat|</span>
        <span className="text-slate-400 font-mono-tab">f_b = {fbHz.toFixed(2)} Hz</span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-[128px] bg-slate-950/60 border border-slate-700/60 rounded cursor-crosshair"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = ((e.clientX - rect.left) / rect.width) * w;
          const idx = Math.round(((mx - pad.l) / innerW) * (data.length - 1));
          setHoverIdx(Math.max(0, Math.min(data.length - 1, idx)));
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Natural frequency vertical marker */}
        <line x1={xFor(fbHz)} y1={pad.t} x2={xFor(fbHz)} y2={h - pad.b} stroke="#64748b" strokeDasharray="2 3" />
        {/* Vortex shedding live frequency marker */}
        {vortexInRange && (
          <line x1={xFor(vortexFreqHz)} y1={pad.t} x2={xFor(vortexFreqHz)} y2={h - pad.b} stroke="#38bdf8" strokeWidth="1.2" />
        )}
        <text x={pad.l - 4} y={pad.t + 8} textAnchor="end" fontSize="9" fill="#94a3b8" className="font-mono-tab">{maxAmp.toFixed(0)}×</text>
        <text x={pad.l - 4} y={h - pad.b} textAnchor="end" fontSize="9" fill="#64748b" className="font-mono-tab">0</text>
        <path d={pathOff} fill="none" stroke="#fb7185" strokeWidth="1.5" strokeDasharray="3 2" />
        <path d={pathOn} fill="none" stroke="#facc15" strokeWidth="1.9" />
        {hoverPt && (
          <line x1={xFor(hoverPt.freqHz)} y1={pad.t} x2={xFor(hoverPt.freqHz)} y2={h - pad.b} stroke="#cbd5e1" opacity={0.5} />
        )}
        <text x={pad.l} y={h - 5} fontSize="9" fill="#64748b" className="font-mono-tab">{fMin.toFixed(2)} Hz</text>
        <text x={w - pad.r} y={h - 5} textAnchor="end" fontSize="9" fill="#64748b" className="font-mono-tab">{fMax.toFixed(2)} Hz</text>
      </svg>
      {hoverPt && (
        <div className="absolute top-6 right-2 bg-slate-900/95 border border-slate-700 rounded px-2 py-1 text-[10px] font-mono-tab text-slate-200 pointer-events-none">
          f={hoverPt.freqHz.toFixed(2)}Hz · ON {hoverPt.ampOn.toFixed(1)}× · OFF {hoverPt.ampLocked.toFixed(1)}×
        </div>
      )}
    </div>
  );
};

/**
 * Drag Force vs Wind Speed chart with dashed horizontal lines at slide & tip forces,
 * hover tooltip, and table toggle.
 */
export const DragForceChart: React.FC<{
  curve: Array<{ v: number; dragN: number }>;
  currentV: number;
  currentDragN: number;
  tipForceN: number;
  slideForceN: number;
  slidingStop: boolean;
}> = ({ curve, currentV, currentDragN, tipForceN, slideForceN, slidingStop }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [tableView, setTableView] = useState(false);

  const w = 360;
  const h = 128;
  const pad = { l: 42, r: 10, t: 12, b: 22 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;

  const yMax = Math.max(
    0.5,
    ...curve.map((c) => c.dragN),
    tipForceN * 1.15,
    slidingStop ? 0 : slideForceN * 1.15
  );
  const xFor = (v: number) => pad.l + (v / 15) * innerW;
  const yFor = (f: number) => pad.t + innerH - (Math.min(f, yMax) / yMax) * innerH;
  const path = curve.map((p, i) => `${i === 0 ? 'M' : 'L'}${xFor(p.v).toFixed(1)},${yFor(p.dragN).toFixed(1)}`).join(' ');
  const hoverPt = hoverIdx !== null ? curve[hoverIdx] : null;

  return (
    <div className="relative">
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="font-medium text-slate-200">Drag Force F_D vs Wind Speed</span>
        <button
          type="button"
          onClick={() => setTableView((v) => !v)}
          className="text-[10px] px-2 py-0.5 rounded border border-slate-600 text-slate-300 hover:bg-slate-800 whitespace-nowrap"
        >
          {tableView ? 'Chart view' : 'Table view'}
        </button>
      </div>
      {tableView ? (
        <div className="h-[128px] overflow-y-auto dock-scroll border border-slate-700/60 rounded bg-slate-950/60">
          <table className="w-full text-[11px] font-mono-tab">
            <thead className="sticky top-0 bg-slate-900 text-slate-400">
              <tr>
                <th className="text-left px-2 py-1">v (m/s)</th>
                <th className="text-right px-2 py-1">F_D (N)</th>
                <th className="text-right px-2 py-1">vs Tip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {curve.filter((_, i) => i % 2 === 0).map((r) => (
                <tr key={r.v}>
                  <td className="px-2 py-0.5 text-slate-300">{r.v.toFixed(1)}</td>
                  <td className="px-2 py-0.5 text-right text-sky-300">{r.dragN.toFixed(3)}</td>
                  <td className={`px-2 py-0.5 text-right ${r.dragN > tipForceN ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {r.dragN > tipForceN ? 'TIPS' : `${((tipForceN / Math.max(1e-5, r.dragN))).toFixed(1)}×`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${w} ${h}`}
            className="w-full h-[128px] bg-slate-950/60 border border-slate-700/60 rounded cursor-crosshair"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const mx = ((e.clientX - rect.left) / rect.width) * w;
              const idx = Math.round(((mx - pad.l) / innerW) * (curve.length - 1));
              setHoverIdx(Math.max(0, Math.min(curve.length - 1, idx)));
            }}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {/* Dashed Tip threshold */}
            <line x1={pad.l} y1={yFor(tipForceN)} x2={w - pad.r} y2={yFor(tipForceN)} stroke="#f43f5e" strokeDasharray="4 3" />
            <text x={w - pad.r - 2} y={Math.max(pad.t + 9, yFor(tipForceN) - 3)} textAnchor="end" fontSize="8.5" fill="#fb7185">
              Tip ({tipForceN.toFixed(2)} N)
            </text>
            {/* Dashed Slide threshold */}
            {!slidingStop && (
              <>
                <line x1={pad.l} y1={yFor(slideForceN)} x2={w - pad.r} y2={yFor(slideForceN)} stroke="#f59e0b" strokeDasharray="2 3" />
                <text x={pad.l + 3} y={Math.max(pad.t + 9, yFor(slideForceN) - 3)} fontSize="8.5" fill="#fbbf24">
                  Slide ({slideForceN.toFixed(2)} N)
                </text>
              </>
            )}
            <text x={pad.l - 4} y={pad.t + 8} textAnchor="end" fontSize="9" fill="#94a3b8" className="font-mono-tab">{yMax.toFixed(2)}</text>
            <text x={pad.l - 4} y={h - pad.b} textAnchor="end" fontSize="9" fill="#64748b" className="font-mono-tab">0</text>
            <path d={path} fill="none" stroke="#38bdf8" strokeWidth="1.9" />
            {/* Current operating point */}
            <circle cx={xFor(currentV)} cy={yFor(currentDragN)} r="3.5" fill="#facc15" stroke="#0f172a" strokeWidth="1" />
            <text x={pad.l} y={h - 5} fontSize="9" fill="#64748b" className="font-mono-tab">0 m/s</text>
            <text x={w - pad.r} y={h - 5} textAnchor="end" fontSize="9" fill="#64748b" className="font-mono-tab">15 m/s</text>
          </svg>
          {hoverPt && (
            <div className="absolute top-6 right-2 bg-slate-900/95 border border-slate-700 rounded px-2 py-1 text-[10px] font-mono-tab text-slate-200 pointer-events-none">
              v={hoverPt.v.toFixed(1)} m/s · F_D={hoverPt.dragN.toFixed(3)} N
            </div>
          )}
        </>
      )}
    </div>
  );
};
