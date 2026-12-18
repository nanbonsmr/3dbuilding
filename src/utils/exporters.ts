import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildTower } from '../../shared/buildTower.mjs';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ExportOptions {
  heightM: number;
  widthScale: number;
  baseWidthM: number;
  includeMast: boolean;
  includeDamper: boolean;
  fitPrinter215mm: boolean;
  splitMode?: 'full' | 'lower' | 'upper' | 'damperOnly';
}

/**
 * Exports a watertight Z-up millimeter STL directly from the shared buildTower() function.
 */
export function exportTowerStlFromBrowser(opts: ExportOptions) {
  const targetH = opts.fitPrinter215mm ? 0.215 : opts.heightM;
  const scaleFactor = opts.fitPrinter215mm ? (0.215 / opts.heightM) : 1;
  const built = buildTower(THREE, {
    height: targetH,
    widthScale: opts.widthScale,
    baseWidth: opts.baseWidthM > 0 ? opts.baseWidthM * scaleFactor : 0,
    includeMast: opts.includeMast,
    includeDamper: opts.includeDamper,
    cutaway: false,
    forExport: true,
    splitMode: opts.splitMode ?? 'full',
  });

  // Convert Y-up meters -> Z-up millimeters for 3D printing slicers
  const exportRoot = new THREE.Group();
  built.root.rotation.x = Math.PI / 2;
  built.root.scale.setScalar(1000); // m -> mm
  exportRoot.add(built.root);
  exportRoot.updateMatrixWorld(true);

  const exporter = new STLExporter();
  const dataView = exporter.parse(exportRoot, { binary: true });
  const blob = new Blob([dataView.buffer as ArrayBuffer], { type: 'application/octet-stream' });

  const suffix =
    opts.splitMode === 'lower'
      ? 'split_lower'
      : opts.splitMode === 'upper'
        ? 'split_upper'
        : opts.splitMode === 'damperOnly'
          ? 'damper_parts'
          : opts.fitPrinter215mm
            ? 'print_215mm'
            : `${Math.round(targetH * 1000)}mm`;

  triggerDownload(blob, `empire_state_damper_${suffix}.stl`);
  built.dispose();
}

/**
 * Exports the full tower + damper hierarchy as a Blender-ready GLB binary file.
 */
export function exportTowerGlbFromBrowser(opts: ExportOptions) {
  const targetH = opts.fitPrinter215mm ? 0.215 : opts.heightM;
  const scaleFactor = opts.fitPrinter215mm ? (0.215 / opts.heightM) : 1;
  const built = buildTower(THREE, {
    height: targetH,
    widthScale: opts.widthScale,
    baseWidth: opts.baseWidthM > 0 ? opts.baseWidthM * scaleFactor : 0,
    includeMast: opts.includeMast,
    includeDamper: opts.includeDamper,
    cutaway: false,
    forExport: false,
    splitMode: 'full',
  });
  built.root.updateMatrixWorld(true);

  const exporter = new GLTFExporter();
  return new Promise<void>((resolve, reject) => {
    exporter.parse(
      built.root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          triggerDownload(new Blob([result], { type: 'model/gltf-binary' }), 'empire_state_damper.glb');
        } else {
          triggerDownload(
            new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }),
            'empire_state_damper.gltf'
          );
        }
        built.dispose();
        resolve();
      },
      (err) => {
        built.dispose();
        reject(err);
      },
      { binary: true }
    );
  });
}

export function downloadTextFile(content: string, filename: string, mime = 'text/csv;charset=utf-8') {
  triggerDownload(new Blob([content], { type: mime }), filename);
}
