# Build Guide — 21.5 cm Empire State Building with Added Tuned Mass Damper

> **Note:** The real Empire State Building has **no tuned mass damper**—it relies on its heavy riveted steel frame and masonry cladding for stiffness. The golden pendulum inside this model is **our team's SIT Physics 1 addition**, inspired by Taipei 101's 660-ton sphere.

---

## 1. Choosing Width Scale Before Printing

At true architectural proportions (`Width scale = 1.0`), a 21.5 cm Empire State Building model is extremely slender (shaft ≈ 32 × 24 mm, base ≈ 61 × 33 mm). It looks striking, but it is delicate to print and leaves very little room inside the upper hall for a real oil-damped pendulum.

- **Recommended for physical build:** `Width scale = 1.3 – 1.6` (re-export using `WIDTH_SCALE=1.4 node scripts/export-models.mjs` or the simulator's **View & Export** tab).
- Record the **exact `Width scale`** you printed so your simulator settings, frontal area `A`, and report calculations match your physical model.

---

## 2. Print Settings (FDM Printer, < 220 mm Build Height)

| Part | File | Recommended Orientation | Layer Height | Walls / Infill | Supports |
|---|---|---|---|---|---|
| Full display model | `export/empire_state_damper_print_215mm.stl` | Upright (base on bed) | 0.16 mm | 3 walls, 15% gyroid | None |
| Lower half (0–0.62 H) | `export/empire_state_damper_split_lower.stl` | Upright (base on bed) | 0.16 mm | 3 walls, 20% gyroid (heavier base!) | None |
| Upper half (0.62–1.0 H) | `export/empire_state_damper_split_upper.stl` | Upright (cut plane on bed) | 0.12–0.16 mm | 2 walls, 10% (lighter top!) | Minimal (only under `0.72 H` ceiling if bridging > 30 mm) |
| Damper sphere & frame | `export/damper_parts.stl` | Flat on bed | 0.12 mm | 3 walls, 40–100% (or print in gold PLA) | Minimal |

**Total assembled height:** `215.0 mm` (21.5 cm), antenna included — safely under the 220 mm printer limit.

> Tip: For stronger stability in wind tests, pause the lower half print around 5–8 mm height to insert steel washers/coins/fishing weights as **ballast**, or glue ballast under the hollow podium base.

---

## 3. Hanging a Real Tuned Mass Damper Inside

1. **Lower half (`0–0.62 H`):** The top face at `0.62 H` (`133.3 mm`) has a raised rectangular rim forming a **damper hall floor**. Place a small shallow plastic cap (e.g., bottle cap cut to 6–8 mm tall, diameter ≈ 18–25 mm depending on `Width scale`) inside the rim and fill halfway with:
   - Empty (no fluid, low damping `ζp ≈ 0.01–0.03`)
   - Cooking oil / mineral oil (medium damping `ζp ≈ 0.08–0.18`)
   - Sugar syrup / honey / glycerin (heavy damping `ζp ≈ 0.25–0.45`)
2. **Upper half (`0.62–1.0 H`):** The cavity between `0.62 H` and `0.72 H` is hollow and open from the bottom. Tie a **heavy steel bearing ball** (12–18 mm) or **stacked M6/M8 steel nuts** onto thin braided fishing line or sewing thread. Pass the thread up to the upper cross-frame/crossbar inside the `0.72 H` ceiling (or drill a 1 mm pinhole through the setback shoulder to lock it with a drop of superglue once tuned).
3. **Adjusting length `L`:** Set `L` from pivot point to the **centre of mass** of the steel bob. Lower the tip of a thin pin/toothpick bonded to the bottom of the bob so just 2–3 mm dips into the oil cup without touching the bottom or walls.
4. **Joining the halves:** Dry-test first! Once the pendulum swings freely in both axes without hitting the walls, lightly tack the upper half corners onto the lower half with removable **painter's tape or Blu-Tack** during experiments so you can reopen the hall to swap fluid viscosity and pendulum length `L`. Glue permanently with cyanoacrylate only after finishing all experiments.

---

## 4. How to Measure Your Model's Natural Sway Frequency (`f_b`)

1. Clamp or firmly tape the model's base to a rigid table (or test on the actual foam/flexible mounting pad you will use on the shake table).
2. Set a smartphone camera to **slow motion (120 or 240 fps)** aimed horizontally at the antenna tip against a ruler background.
3. Gently flick the top of the tower ~5 mm sideways and let go.
4. Count the time `T_10` (in seconds) for **10 complete back-and-forth sways** using frame timestamps:
   - Natural period: `T_b = T_10 / 10`
   - Natural frequency: `f_b = 10 / T_10`
5. Enter this measured `f_b` directly into the simulator's **Damper & Sway** tab (labelled *"measure it"*).

---

## 5. Pendulum Length Tuning Table (`L = g / (2π f_b)²`)

Using `g = 9.80665 m/s²`:

| Measured Model `f_b` (Hz) | Period `T_b` (s) | Tuned Pendulum `L` (mm) | Fits inside 21.5 cm damper hall (~21.5 mm tall)? |
|---|---|---|---|
| 1.0 Hz | 1.000 s | 248.4 mm | No — too long (requires external frame or stiffer tower) |
| 2.0 Hz | 0.500 s | 62.1 mm | No — exceeds 21.5 mm hall headroom |
| 3.0 Hz | 0.333 s | 27.6 mm | Tight — slightly taller than internal hall |
| 4.0 Hz | 0.250 s | 15.5 mm | **Yes — fits cleanly** |
| **5.0 Hz (default)** | **0.200 s** | **9.9 mm** | **Yes — ideal fit inside hall** |
| 6.0 Hz | 0.167 s | 6.9 mm | Yes — compact, use heavy small bob |
| 8.0 Hz | 0.125 s | 3.9 mm | Marginally short — hard to keep thread straight |
| 10.0 Hz | 0.100 s | 2.5 mm | Too short — buildability limit |
| Real ESB (~0.133 Hz) | ~7.5 s | **13.97 m** | Real skyscraper scale (compare Taipei 101 ≈ 11–13 m cables) |

> If your 3D-printed model sways slower than ~3.5 Hz, you can stiffen the base/mast or run an external pendulum test inside a taller hollow upper shaft before comparing against the simulator.
