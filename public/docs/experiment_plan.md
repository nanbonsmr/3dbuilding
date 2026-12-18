# Experiment Plan — SIT Physics 1: Design a Model Building to Withstand Wind

Use this sheet alongside the interactive 3D simulator (`Empire State Damper Lab`) to compare theoretical predictions against physical measurements. Always record `Width scale`, total height `H`, model mass `m`, and room fan wind speed `v` (measured with a handheld anemometer).

---

## Experiment 1: Wind Tipping / Sliding vs Total Mass

- **Research question:** How does adding base ballast change the critical tipping speed `v_tip` and sliding speed `v_slide`?
- **Independent variable:** Added ballast mass (`0 g`, `50 g`, `100 g`, `200 g`, `300 g`).
- **Controlled variables:** Wind angle `0°` (broad front face), height `H`, `Width scale`, floor surface (`μ`), sliding stop OFF (then repeat ON).
- **Measurements:**
  - Total mass `m = m_model + m_ballast` (kg)
  - Critical fan speed at first visible slide (`v_slide`) and tip (`v_tip`)
  - Simulator prediction (`v_tip = √(2mgL / (ρ C_D A h_cp))`, `v_slide = √(2μmg / (ρ C_D A))`)
- **Prediction:** Both `v_tip` and `v_slide` scale proportionally with `√m`. Adding ballast low in the base increases `m g L` while leaving drag `F_D` unchanged.

| Trial | Ballast (g) | Total Mass `m` (kg) | Sim `v_slide` (m/s) | Meas `v_slide` (m/s) | Sim `v_tip` (m/s) | Meas `v_tip` (m/s) | Failure Mode |
|---|---|---|---|---|---|---|---|
| 1 | 0 | | | | | | |
| 2 | 50 | | | | | | |
| 3 | 100 | | | | | | |
| 4 | 200 | | | | | | |
| 5 | 300 | | | | | | |

---

## Experiment 2: Wind Angle 0°–90° (Rectangular Plan Asymmetry)

- **Research question:** Which orientation of the rectangular Empire State Building plan resists wind best?
- **Independent variable:** Wind angle (`0°`, `30°`, `45°`, `60°`, `90°`), where `0°` hits the wide front face.
- **Controlled variables:** Fixed mass `m`, `sliding stop` ON, same fan distance and height.
- **Measurements:** Frontal area `A` (from simulator silhouette readout), centre of pressure `h_cp`, lever arm `L`, measured `v_tip`.
- **Prediction:** At `90°` (wind hitting narrow side face), frontal area `A` is smallest **and** lever arm `L` along the wind is largest (`baseW / 2`), producing the highest `v_tip`. At `0°`, `A` is largest and `L` is smallest (`baseD / 2`), producing the lowest `v_tip`.

| Trial | Angle (°) | Area `A` (cm²) | `h_cp` (cm) | Lever `L` (cm) | Sim `v_tip` (m/s) | Meas `v_tip` (m/s) | % Diff |
|---|---|---|---|---|---|---|---|
| 1 | 0 | | | | | | |
| 2 | 30 | | | | | | |
| 3 | 45 | | | | | | |
| 4 | 60 | | | | | | |
| 5 | 90 | | | | | | |

---

## Experiment 3: Free Sway Decay — Pendulum Locked vs Free

- **Research question:** How much faster does a free-swinging tuned mass damper stop a building sway compared to a locked mass of equal weight?
- **Independent variable:** Damper state (**Locked** with tape/wedge vs **Free** swinging pendulum tuned to `f_b`).
- **Controlled variables:** Total mass identical in both cases, initial tip displacement (`10 mm`), fluid cup filled with oil.
- **Measurements:** Time `t_20%` for sway amplitude to decay from `10 mm` down to `2 mm` (20%) across 3 repeats, filmed in slow motion (120–240 fps).
- **Prediction:** With `μ ≈ 5–10%` and tuned `L`, `t_20%` drops dramatically (often 50–80% reduction) as building kinetic energy transfers into the pendulum and dissipates in the oil.

| Trial | State | Repeat 1 `t_20%` (s) | Repeat 2 `t_20%` (s) | Repeat 3 `t_20%` (s) | Mean `t_20%` (s) | Sim `t_20%` (s) |
|---|---|---|---|---|---|---|
| 1 | Locked | | | | | |
| 2 | Free (tuned) | | | | | |

---

## Experiment 4: Pendulum Length Tuning (Detuned Short, Tuned, Detuned Long)

- **Research question:** Why does tuning `ω_p = √(g / L)` to match `ω_b = 2π f_b` matter?
- **Independent variable:** Pendulum length `L` (`0.5 × L_tuned`, `L_tuned`, `1.5 × L_tuned`, `2.0 × L_tuned`).
- **Controlled variables:** Bob mass `m_p`, oil viscosity, initial displacement `10 mm`.
- **Measurements:** Settling time `t_20%`, visible beat pattern (energy sloshing back into tower), phase difference between tower and sphere.
- **Prediction:** Detuned pendulums (too short or too long) drift out of optimal `90°` phase lag, allowing prolonged beating and longer `t_20%`.

| Trial | Condition | Length `L` (mm) | `f_p = √(g/L)/(2π)` (Hz) | `t_20%` (s) | Beat Observed? |
|---|---|---|---|---|---|
| 1 | Short (0.5×) | | | | |
| 2 | Tuned (1.0×) | | | | |
| 3 | Long (1.5×) | | | | |
| 4 | Very Long (2.0×) | | | | |

---

## Experiment 5: Damping Fluid Amount (No Oil, Oil, Syrup)

- **Research question:** Is more viscous damping always better in a tuned mass damper?
- **Independent variable:** Fluid inside damper cup: **None (air)**, **Cooking/mineral oil**, **Thick syrup/honey**.
- **Controlled variables:** Tuned length `L_tuned`, bob mass `m_p`, immersion depth (3 mm).
- **Measurements:** Settling time `t_20%`, max pendulum swing angle `θ_max`, number of cycles until `< 20%`.
- **Prediction:** An **intermediate** damping ratio (oil, near Den Hartog optimal `ζ_p ≈ √(3μ / 8(1+μ))`) minimizes `t_20%`. Zero damping causes endless energy beating; overly thick syrup locks the bob to the wall so it stops acting as a pendulum!

| Trial | Fluid | Est. `ζ_p` | `t_20%` (s) | Cycles to 20% | Pendulum Max Swing (°) |
|---|---|---|---|---|---|
| 1 | None (air) | ~0.01 | | | |
| 2 | Oil | ~0.15 | | | |
| 3 | Syrup / Honey | ~0.38 | | | |

---

## Experiment 6: Shake Table (Tray on Rollers), Damper ON vs OFF

- **Research question:** How effectively does the tuned mass damper reduce steady-state resonance sway during simulated ground motion?
- **Setup:** Place the tower base on a rigid wooden/acrylic tray riding on cylindrical rollers (markers or PVC pipes) on a table. Shake smoothly back and forth at frequencies spanning `0.7 f_b` to `1.3 f_b` (or use a metronome app).
- **Independent variable:** Forcing frequency and damper state (Locked vs ON).
- **Measurements:** Peak horizontal tip sway `X_max` (mm) filmed against graph paper behind the antenna.
- **Prediction:** With the damper locked, peak amplitude spikes sharply at `f ≈ f_b` (resonance). With the damper ON, the single sharp peak flattens and splits into two much smaller peaks.

| Trial | Shaking Freq (Hz) | Locked `X_max` (mm) | Damper ON `X_max` (mm) | Reduction (%) |
|---|---|---|---|---|
| 1 | `0.7 f_b` | | | |
| 2 | `0.85 f_b` | | | |
| 3 | **`1.0 f_b` (resonance)** | | | |
| 4 | `1.15 f_b` | | | |
| 5 | `1.3 f_b` | | | |
