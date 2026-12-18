# Empire State Damper Lab — SIT Physics 1 Project

Interactive 3D wind-and-earthquake simulator plus watertight 3D-printable STL/GLB models of the **Empire State Building (21.5 cm tall)** with an **added Taipei 101-style tuned mass damper** (a golden stacked-ring pendulum sphere) inside its upper floors.

> **Important engineering note:** The real Empire State Building has **no tuned mass damper**. The golden pendulum inside this project is our team's educational addition inspired by Taipei 101's 660-ton sphere.

---

## Project Layout

- `shared/buildTower.mjs` — **Single shared geometry builder** `buildTower(THREE, params)` used identically by the interactive web simulator, the standalone GitHub Pages HTML file, and the Node STL/GLB export script.
- `src/` — React + Vite + Three.js interactive web application (`http://localhost:3000`).
- `public/simulator.html` — **Standalone single-file HTML simulator** using Three.js r0.170 from jsDelivr CDN (no build step; works on GitHub Pages and mobile phones).
- `public/gh-pages-index.html` — Root redirect template for publishing directly to GitHub Pages (`<meta http-equiv="refresh" content="0; url=./simulator.html">`).
- `scripts/export-models.mjs` — Node export & geometry audit script (verifies closed outward-normal positive signed volume and height ≤ 220 mm).
- `export/` — Generated STL & GLB files ready for slicing and Blender.
- `docs/` — `build_guide.md`, `experiment_plan.md`, and `report_template.md`.

---

## 1. Run the Interactive Simulator

### Development (Vite + React)
```bash
npm install
npm run dev
```

### Unit Tests (Pure Physics Engine)
```bash
npx --yes tsx --test src/physics/windPhysics.test.ts
```

### Zero-Build Standalone File (GitHub Pages / Mobile)
Open `public/simulator.html` via any local static server (or deploy `public/` to GitHub Pages):
```bash
npx serve public
```
To publish as a GitHub Pages site with a root redirect to the simulator, copy `public/simulator.html` to `gh-pages/simulator.html` and `public/gh-pages-index.html` to `gh-pages/index.html` (which immediately redirects to `./simulator.html`).

---

## 2. Export & 3D Print the Models

Generate all STL (millimeters, Z-up, 215 mm tall) and GLB files:
```bash
node scripts/export-models.mjs
```
To export true slender proportions (`1.0`) or extra-sturdy proportions (`1.5`):
```bash
WIDTH_SCALE=1.4 node scripts/export-models.mjs
```

Generated files:
- `export/empire_state_damper_print_215mm.stl` — full building, antenna included (215 mm tall).
- `export/empire_state_damper_split_lower.stl` — lower half (`0–0.62 H`) with flat floor & oil-cup rim.
- `export/empire_state_damper_split_upper.stl` — upper half (`0.62–1.0 H`) with hollow damper hall open at bottom so a real pendulum can be hung inside.
- `export/damper_parts.stl` — stacked-ring sphere, steel suspension frame, and bumper ring laid out flat for printing.
- `export/empire_state_damper.glb` — full textured hierarchy for Blender.

See `docs/build_guide.md` for full slicer settings, oil-cup pendulum assembly, and frequency measurement instructions.

---

## 3. Open in Blender

1. Open Blender → **File → Import → glTF 2.0 (`.glb/.gltf`)**.
2. Select `export/empire_state_damper.glb`.
3. In the Outliner, expand `EmpireStateWithDamper`:
   - `TowerStructure` contains the Art Deco base, setbacks, piers, crown, mooring mast, and antenna.
   - `TeamAddedTunedMassDamper` is its own independent group (frame, 8 cables, stacked-ring golden sphere, 8 telescoping pistons, and bumper ring) ready to animate or hide independently.
   - Toggle visibility on `CutawayFrontFacade` to inspect the interior damper hall.
