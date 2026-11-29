# v7 geometry — November 24, 2026

[Uploaded STEP](V5%20MAIN%20-%20hull.step) · [CAD inspection](step-inspection.json) · [Flotation geometry checks](../../hydrostatics/v7-2026-11-24/geometry/geometry-report.json) · [Measured sections and dimensions](../../hydrodynamics-savitsky/v7-2026-11-24/geometry-review.json)

The uploaded source is preserved in place and unchanged. Open CASCADE imports one valid solid with 323 faces. It measures 72 inches along CAD Y, 20.340614 inches across CAD X and approximately 12.000864 inches high, including an internal bow detail. The exterior flotation rim is 12 inches above the aft keel. CAD coordinates are millimetres after import; analysis uses full-scale metres, Naval X = CAD Y, Naval Y = −CAD X, Z unchanged.

Reviewed displacement surfaces are lower sides 8/10, transom 9/53, reverse chines 66/67, bottom 68/69 and upper sides 70/71. A new planar cap uses the outer wire of rim face 22. Internal ribs, mounts, bore details and interior material surfaces are excluded from displaced water. The resulting flotation solid is valid. Its 4,276-triangle mesh is watertight with consistent winding and a 0.007574% volume difference from the exact 0.200894338 m³ envelope. Source and mesh SHA-256 hashes are checked on each solve.

The measured external dimensions match v6 within practical CAD precision: 72-inch length, 16-inch outer chine beam, 14.007611-inch main-V width, 15° main-panel deadrise and approximately 1-inch reverse-chine strips sloping −5° outward. This does not establish identical equipment mass or operating behavior. The 12-inch cap assumes a dry interior and no lower downflooding openings; rim immersion invalidates it. No separate tube or appendage buoyancy is included.

Regenerate with `prepare_geometry.py` in the linked hydrostatics folder using `hull/hydrostatics/requirements-geometry.txt` CAD dependencies. The script locks the reviewed source hash and topology. Physical loading and thrust setup are carried forward independently of CAD; review them for the new experiment.
