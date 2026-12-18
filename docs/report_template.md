# Report Template — Design a Model Building to Withstand Wind (SIT Physics 1)

## 1. Abstract
Summarize your final 21.5 cm Empire State Building model (`Width scale = ____`, total mass `____ g`), the added Taipei 101-style tuned mass damper (clearly noting **the real Empire State Building has no tuned mass damper**), the peak wind speed survived (`____ m/s`), and the measured reduction in sway decay time (`____%`).

## 2. Real Building vs Our Model
| Property | Real Empire State Building (Reference) | Our 3D-Printed Model |
|---|---|---|
| Roof height | ~381 m (102 floors) | `0.86 × 21.5 cm ≈ 18.5 cm` |
| Total height (with antenna) | ~443 m | `21.5 cm` (`0.215 m`) |
| Structure & cladding | Riveted steel frame, Indiana limestone & masonry | 3D-printed PLA, ballast base |
| Tuned mass damper | **None** (relies on frame + masonry stiffness/damping) | **Team addition:** golden sphere pendulum + oil-cup damping |
| Natural sway period | ~7–8 s (`f_b ≈ 0.125–0.143 Hz`) | Measure with slow-motion video (typically `3–8 Hz`) |

*(Verify exact real-building reference figures from official architectural/engineering sources before final submission.)*

## 3. Theoretical Framework
- **Drag force:** `F_D = ½ ρ C_D A v²`
- **Equilibrium & overturning moment:** `F_D · h_cp ≤ m g L`
- **Critical tipping & sliding speeds:**
  - `v_tip = √(2 m g L / (ρ C_D A h_cp))`
  - `v_slide = √(2 μ m g / (ρ C_D A))`
- **Vortex shedding frequency:** `f_s = St · v / D` (`St ≈ 0.13` for rectangular cross-section)
- **Coupled 2-DOF building + pendulum equations (per unit building mass):**
  - `x'' = −ω_b² x − 2ζ_b ω_b x' + μ (ω_p² (y − x) + 2ζ_p ω_p (y' − x')) + F(t)/m`
  - `y'' = −(ω_p² (y − x) + 2ζ_p ω_p (y' − x')) − a_ground(t)`
  - `ω_p = √(g / L)`

## 4. Design Decisions Backed by Measurements
- Why we selected `Width scale = ____` (trade-off between material mass, base lever arm `L`, and printability).
- How ballast placement lowers the centre of mass and raises `v_tip` without adding wind area `A`.
- Measured frontal area `A` and `h_cp` across wind angles `0°–90°`.
- Tuning process for pendulum length `L` and oil damping fluid.

## 5. Experimental Results & Analysis
Insert completed data tables and plots from Experiments 1–6 (`docs/experiment_plan.md`):
- Drag force vs wind speed (with dashed tip/slide thresholds)
- Free-decay comparison (`Damper Locked` vs `Damper ON`)
- Frequency-response resonance peak flattening chart
- Percent agreement between simulator predictions and lab measurements, with error propagation.

## 6. Limits of Scaling to a Real Building
A strong SIT Physics 1 report **must explicitly explain** why a 21.5 cm wind-tunnel model does not behave identically to a 443 m skyscraper:

1. **Square-Cube Law:** Scaling linear dimensions by factor `s` scales frontal surface area `A` (and drag force) by `s²`, while material volume and structural mass `m` scale by `s³`. A small PLA model is vastly lighter per unit wind force than a real steel skyscraper unless heavily ballasted, altering `v_tip` and material stress ratios.
2. **Reynolds Number (`Re = ρ v D / μ_air`):** Real buildings in storm winds operate at `Re ~ 10⁷–10⁸`, producing turbulent boundary layers and different wake separation points (`C_D`, `St`). Our tabletop fan and 3–6 cm wide model run at `Re ~ 10³–10⁴`, so drag coefficient `C_D` and vortex-shedding behavior only approximate full scale.
3. **Damper Mass Ratio (`μ`):** Taipei 101's 660-tonne tuned mass damper is only about **`0.3%`** of the building's effective modal mass. Our small model uses **`5–10%`** mass ratio so the effect is large enough to measure cleanly against higher PLA/friction damping and tabletop noise.
4. **Sway Period vs Frequency (`T_b` vs `f_b`):** A 400+ m skyscraper sways gently with a period of **~7–8 seconds** (`0.13 Hz`), requiring a ~14 m pendulum cable (`L = g/(2πf)²`). Our 21.5 cm model sways at **several Hz**, requiring a tiny ~1 cm pendulum (`9.9 mm` at `5 Hz`) that is sensitive to thread stiffness and bob diameter.
5. **Gusty Real Wind & Earthquakes vs Desk Fan / Roller Tray:** Real atmospheric wind has a **vertical boundary-layer shear profile** (faster near the roof than street level), 3D turbulence, and multi-second gusts. Real earthquakes contain broadband multi-axis P/S/surface waves, whereas a desk fan produces swirling jet flow and a roller tray generates mainly single-axis horizontal bursts.
6. **Real Empire State Building Has No Damper:** Unlike Taipei 101, the 1931 Empire State Building has **no tuned mass damper**. It resists wind through its massive riveted steel frame, thick masonry walls, wide setback base, and high inherent structural stiffness and damping. Adding a pendulum here demonstrates the *engineering principle* of passive vibration control, not a claim about the historical monument.

## 7. Material Efficiency & Conclusion
Report total PLA mass printed (from slicer), mass efficiency (`v_tip / total_mass`), key sources of experimental uncertainty, and concrete design refinements for a second iteration.
