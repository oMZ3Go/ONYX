# ONYX pullover · Studio V7.5

Open `ONYX-hoodie-v7.5.blend` in Blender 5.0. The Cloth pose bone drives the named shape keys for all seven fabric surfaces. The arm bones show the swing for reference. Edit the shape keys directly to change the garment. The separate graphite hanger has no print surface.

| Frame    | Pose                                  |
| -------- | ------------------------------------- |
| 1 and 41 | Relaxed                               |
| 11       | T-Pose                                |
| 21       | Held                                  |
| 31       | Hanger                                |
| 49–81    | Walk at 24 fps. Frame 81 repeats 49.  |
| 89–185   | Wave at 24 fps. Frame 185 repeats 89. |

Run these commands from the repository root in PowerShell. To re-export your saved sculpt, use the existing scene.

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.0\blender.exe'
& $blender -b --factory-startup authoring/studio-3d/ONYX-hoodie-v7.5.blend --python-exit-code 1 -P scripts/studio-3d/export_hoodie.py
npm.cmd test -- src/modules/design-studio/three/deform.test.ts
```

For the V7.5 trim, run the following command only when regenerating from the preserved V7.4 scene. It replaces the V7.5 scene and the V6 binary. The new displacement follows each pose’s centerline and stops at the ribbed band. Neutral sleeve paths are 1.34% shorter, with no change in cuff circumference. All chart coordinates, seams and other panels are retained. The clean Blender re-export produced 1,917,771 bytes with SHA256 `A6B265B2CD3EA8CFE840E8BEAA8AF8FC168C9049C917090A3E656613704B1678`.

```powershell
& $blender -b --factory-startup authoring/studio-3d/ONYX-hoodie-v7.4.blend --python-exit-code 1 -P scripts/studio-3d/tailor.py -- --clay
```

To regenerate the V7.4 fitting, start from the preserved V7.3 scene. This replaces the V7.4 scene and runtime asset, so first save independent Blender edits elsewhere. The optional clay renders go to `.cache/v74`. The fitted sleeve geometry changes the sample paths and openings, while the registered print coordinates stay fixed.

```powershell
& $blender -b --factory-startup authoring/studio-3d/ONYX-hoodie-v7.3.blend --python-exit-code 1 -P scripts/studio-3d/refit.py -- --clay
```

The original ONYX geometry, procedural lighting, materials and animation use no third-party garment, texture, recording or HDRI. The supplied reference photos are for visual review only.

`scripts/studio-3d/pattern.py` drafts the sewn panels and pose samples. The V1 pattern contains the source charts from `scripts/build-studio-hoodie.mjs`. Keep chart vertices split at UV islands. Front and back coordinates run from the viewer's left to right on their respective 1774 × 887 templates. The rear surface continues underneath the detachable hood. Printing uses the original document and artwork resources. Only the outward faces of front, back, rim and hood receive ink. The lining, inside returns, shell trims and hanger cannot receive artwork. After changing a panel check the winding, the indices of its source template vertices and the registered marks on the actual garment.

The viewer loads only `public/studio-3d/hoodie-v6.bin`. ONYX3D05 is a gzip stream of indexed panels, vertex positions, template coordinates, ribbing, occlusion, seam distance and length and nineteen delta samples. The runtime blends eight periodic samples per clip and refits pick bounds on the displayed triangles. Materials, registration, framing and gesture handling live in `src/modules/design-studio/three/`. Browser lighting is independent of the Blender clay preview.
