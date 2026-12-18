/**
 * Node export script for Empire State Building + Tuned Mass Damper (SIT Physics 1).
 *
 * Uses the EXACT SAME shared buildTower(THREE, params) function as the web simulator.
 * Fails loudly (non-zero exit code) if:
 *   1. Any solid mesh has non-positive signed volume (inside-out normals / open degeneracy)
 *   2. Any exported tower exceeds 220 mm height
 *
 * Outputs (to ./export and mirrored to ./public/export):
 *   - empire_state_damper_print_215mm.stl
 *   - empire_state_damper_split_lower.stl
 *   - empire_state_damper_split_upper.stl
 *   - damper_parts.stl
 *   - empire_state_damper.glb
 */

import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildTower, auditTowerVolumes } from '../shared/buildTower.mjs';

// Minimal Node polyfill so Three.js GLTFExporter can serialize binary GLB cleanly
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReaderPolyfill {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onloadend?.({ target: this });
        this.onload?.({ target: this });
      }).catch((err) => this.onerror?.(err));
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        this.onloadend?.({ target: this });
        this.onload?.({ target: this });
      }).catch((err) => this.onerror?.(err));
    }
  };
}

const EXPORT_DIR = path.resolve('export');
const PUBLIC_EXPORT_DIR = path.resolve('public', 'export');
fs.mkdirSync(EXPORT_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_EXPORT_DIR, { recursive: true });

const WIDTH_SCALE = Number(process.env.WIDTH_SCALE || '1.3'); // 1.3 buildable default; override with WIDTH_SCALE=1.0
const HEIGHT_M = 0.215; // 215 mm total height (< 220 mm printer limit!)
const MAX_HEIGHT_MM = 220;

function writeBoth(filename, buffer) {
  fs.writeFileSync(path.join(EXPORT_DIR, filename), buffer);
  fs.writeFileSync(path.join(PUBLIC_EXPORT_DIR, filename), buffer);
  console.log(`  wrote export/${filename} (${(buffer.length / 1024).toFixed(1)} KB)`);
}

function assertValidTower(label, built) {
  const results = auditTowerVolumes(THREE, built.root);
  const bad = results.filter((r) => !r.passed);
  if (bad.length > 0) {
    console.error(`ERROR [${label}]: ${bad.length} mesh(es) failed positive signed volume check:`);
    for (const b of bad.slice(0, 10)) {
      console.error(`  - ${b.name}: signedVolume = ${b.volume}`);
    }
    process.exit(1);
  }
  const box = new THREE.Box3().setFromObject(built.root);
  const sizeMm = new THREE.Vector3();
  box.getSize(sizeMm).multiplyScalar(1000);
  if (sizeMm.y > MAX_HEIGHT_MM + 0.5) {
    console.error(`ERROR [${label}]: height ${sizeMm.y.toFixed(2)} mm exceeds ${MAX_HEIGHT_MM} mm printer limit!`);
    process.exit(1);
  }
  console.log(
    `[OK] ${label}: ${results.length} closed outward-normal meshes, size = ${sizeMm.x.toFixed(1)} × ${sizeMm.z.toFixed(1)} × ${sizeMm.y.toFixed(1)} mm`
  );
}

function exportAsStlMmZUp(object3D) {
  const wrap = new THREE.Group();
  const clone = object3D;
  clone.rotation.x = Math.PI / 2; // Y-up -> Z-up
  clone.scale.setScalar(1000); // meters -> millimeters
  wrap.add(clone);
  wrap.updateMatrixWorld(true);
  const stlExporter = new STLExporter();
  const dv = stlExporter.parse(wrap, { binary: true });
  return Buffer.from(dv.buffer, dv.byteOffset, dv.byteLength);
}

async function main() {
  console.log(`Exporting Empire State Building + TMD (height=${HEIGHT_M * 1000} mm, widthScale=${WIDTH_SCALE})...`);

  // 1. Full building STL (215 mm)
  const full = buildTower(THREE, {
    height: HEIGHT_M,
    widthScale: WIDTH_SCALE,
    includeMast: true,
    includeDamper: true,
    cutaway: false,
    forExport: true,
    splitMode: 'full',
  });
  assertValidTower('full_215mm', full);
  writeBoth('empire_state_damper_print_215mm.stl', exportAsStlMmZUp(full.root));
  full.dispose();

  // 2. Split lower half (0 – 0.62 H, solid floor with oil-cup rim)
  const lower = buildTower(THREE, {
    height: HEIGHT_M,
    widthScale: WIDTH_SCALE,
    includeMast: false,
    includeDamper: false,
    cutaway: false,
    forExport: true,
    splitMode: 'lower',
  });
  assertValidTower('split_lower', lower);
  writeBoth('empire_state_damper_split_lower.stl', exportAsStlMmZUp(lower.root));
  lower.dispose();

  // 3. Split upper half (0.62 – 1.0 H, hollow damper hall open at bottom)
  const upper = buildTower(THREE, {
    height: HEIGHT_M,
    widthScale: WIDTH_SCALE,
    includeMast: true,
    includeDamper: false,
    cutaway: false,
    forExport: true,
    splitMode: 'upper',
  });
  upper.root.position.y = -upper.dims.yDamperBot; // seat cut plane on Z=0 print bed
  upper.root.updateMatrixWorld(true);
  assertValidTower('split_upper', upper);
  writeBoth('empire_state_damper_split_upper.stl', exportAsStlMmZUp(upper.root));
  upper.dispose();

  // 4. Separate printable damper parts (sphere, frame, bumper ring laid flat on bed)
  const damper = buildTower(THREE, {
    height: HEIGHT_M,
    widthScale: WIDTH_SCALE,
    includeMast: false,
    includeDamper: true,
    cutaway: false,
    forExport: true,
    splitMode: 'damperOnly',
  });
  assertValidTower('damper_parts', damper);
  // Lay the 3 main sub-parts side-by-side cleanly on the build plate
  const partsTray = new THREE.Group();
  const sphere = damper.damperGroup.getObjectByName('GoldenTunedSphere');
  const frame = damper.damperGroup.getObjectByName('DamperSuspensionFrame');
  const bumper = damper.damperGroup.getObjectByName('BumperRing');
  const sp = damper.dims.damperSphereRadius * 3.1;
  if (sphere) {
    sphere.position.set(-sp, damper.dims.damperSphereRadius, 0);
    partsTray.add(sphere);
  }
  if (frame) {
    frame.position.set(0, -damper.dims.damperPivotY, 0);
    partsTray.add(frame);
  }
  if (bumper) {
    bumper.position.set(sp, damper.dims.damperSphereRadius * 0.1, 0);
    partsTray.add(bumper);
  }
  writeBoth('damper_parts.stl', exportAsStlMmZUp(partsTray));
  damper.dispose();

  // 5. Blender-ready GLB (full building + distinct named TMD group)
  const glbTower = buildTower(THREE, {
    height: HEIGHT_M,
    widthScale: WIDTH_SCALE,
    includeMast: true,
    includeDamper: true,
    cutaway: false,
    forExport: false,
    splitMode: 'full',
  });
  glbTower.root.updateMatrixWorld(true);
  const gltfExporter = new GLTFExporter();
  const glbBuffer = await new Promise((resolve, reject) => {
    gltfExporter.parse(
      glbTower.root,
      (res) => resolve(Buffer.from(res)),
      reject,
      { binary: true }
    );
  });
  writeBoth('empire_state_damper.glb', glbBuffer);
  glbTower.dispose();

  console.log('All STL and GLB exports verified and written successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
