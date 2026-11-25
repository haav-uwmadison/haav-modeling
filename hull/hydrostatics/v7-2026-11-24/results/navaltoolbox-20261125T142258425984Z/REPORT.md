# v7 NavalToolbox hydrostatics

**Supplied-row loading — blank component weights excluded by explicit opt-in.**

- Total mass: 175.577 lb
- Aft draft: 5.799 in
- Midship draft: 5.899 in
- Forward draft: 5.999 in
- Trim (positive bow up): -0.159 deg
- Heel: 0.033 deg
- Minimum rim freeboard: 6.001 in
- Waterline length: 69.864 in
- Wetted area: 1667.751 in²
- Initial transverse GM: 3.589 in

Whole-boat CAD CG (X/Y/Z): 0.00316, 30.47484, 5.64936 in.

![Hydrostatics profile and results](hydrostatics.png)

## Assumptions and loading scope

- Water density 998.2 kg/m³.
- Loading CSV: X transverse; Y forward from transom; Z above aft keel. Naval X = CAD Y; naval Y = -CAD X; Z unchanged. Confirm against the reviewed geometry.
- Dry interior; artificial cap at 12-inch rim. No additional tube or appendage buoyancy. Invalid when rim immersed.
- Every filled CSV row is included independently; repeated component IDs are separate rows.
- Blank component rows excluded by explicit partial-loading opt-in.
- Static equilibrium and initial GM only; no speed, planing, waves or large-angle stability calculation.

Excluded blank rows: Cover for the Hull, Sensor tower and sensors.

## Numerical checks

Mesh/STEP volume difference: 0.00757%. Mass-balance error: 0.00931%. Maximum analytical-box error: 0.00610%. These checks establish numerical consistency, not physical validation.

[CSV results](hydrostatics.csv) · [Full inputs, assumptions and checks](study.json) · [Original loading snapshot](component-masses-input.csv)
