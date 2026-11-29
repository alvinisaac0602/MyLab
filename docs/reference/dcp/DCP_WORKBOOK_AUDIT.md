# DCP Workbook Audit (`DCP_RESULTS_Nakayomba.xls`)

> **Stage 1 Deliverable** — Workbook Inventory, Classification & Dependency Audit.  
> Original workbook was left untouched; inspection ran programmatically against a read-only Excel COM `.xlsx` conversion (`openpyxl` sparse cell scan, ignoring trailing empty formatted rows).

## 1. Workbook Overview

| Property | Value |
|---|---|
| Source File | `DCP_RESULTS_Nakayomba.xls` (Excel 97-2003 BIFF8, `3,728,384` bytes) |
| Inspection Copy | Scratch `.xlsx` via headless Excel COM (`2,553,607` bytes; macros disabled) |
| Total Sheets | **45** (`45` Worksheets, `0` standalone Chartsheets) |
| Visibility | **13** `visible`, **32** `hidden` (`0` `veryHidden`) |
| VBA Macros (`HasVBProject`) | `False` (no VBA project) |
| Embedded Charts / Drawings | **44** charts across 23 worksheets (`42` on 21 DCP sheets + `2` on `Plot`/`Plot `) |
| External Workbook Links | **1** (`C:\HEARTLAND FILES\2026\GEOTECH PROJECTS\BRIDGES TO PROSPERITY\SOIL TESTS\SOIL TESTS-Sironko-Nakayomba.xlsx`) |
| Defined Names | `0` active in `openpyxl` (1+ broken `#N/A` print-area definition noted on load) |

### Formatted vs. Actual Populated Extent
- **DCP test sheets (`21` sheets):** Excel reports `max_row = 29,851–30,246`, `max_col = 64` (`BL`), whereas actual test tables occupy rows **`1–225` (`A:U`/`V`)** plus a **single stray `'1'` cell in Column `A` around row `29,851–30,246`** (and a stray `208`/`197`/`225` row marker in some sheets). Only `189–1,209` cells per sheet are populated.
- **Summary/Plot sheets (`Plot` & `Plot `):** Excel reports `256` columns (`A:IV`), driven by ~`944–947` literal `'0'` filler cells in row 6+ across columns `U:IV` rather than engineering data.
- **Bearing Capacity sheets (`21` sheets):** Compact populated footprints (`A2:Q24..30` on older 1-table templates; `A2:T209..210` on newer multi-band templates).

## 2. Classification Summary

| Category | Visible | Hidden | Total | Purpose / Notes |
|---|---:|---:|---:|---|
| **DCP Raw Data + Calculation** | 6 | 15 | **21** | Combines raw DCP blow/penetration readings, corrected depth, penetration rate, CBR %, step-plot helper columns, and 2 embedded charts (CBR vs Depth; Blows vs Penetration). |
| **Bearing Capacity Analysis (Point)** | 6 | 15 | **21** | Paired 1:1 with DCP sheets; converts penetration rate -> approx. SPT $N$, $q_u$, $C_u$, ultimate & allowable bearing capacity. |
| **Plotting & Charts + BC Summary** | 1 | 1 | **2** | `Plot ` (#45 visible) & `Plot` (#27 hidden): Depth vs Allowable Bearing Capacity summary tables across points + 1 multi-series embedded chart. |
| **Supporting Lookup Tables (Standalone)** | 0 | 0 | **0** | No dedicated lookup sheet; correlation equations/constants are inline within calculation sheets (to be verified in Stages 2–3). |
| **Blank / Obsolete Empty Sheet** | 0 | 1 | **1** | `Sheet1` (#33 hidden): `0` populated cells (`1x1`). |
| **Total** | **13** | **32** | **45** | |

## 3. Complete Sheet Inventory (All 45 Worksheets)

| # | Sheet Name | State | Classification | Project / Origin | Doc No(s). | Core Row Bands (Stray Tail) | Pop / Form Cells | Charts | Errors | Tmpl Hash | Refs To (`->`) | Ref By (`<-`) |
|---:|---|---|---|---|---|---|---:|---:|---|---|---|---|
| 1 | `FDN_RHS_SURFACE` | visible | DCP Raw Data + Calculation | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03 | `R1-192(185), R208-208(1) + R30047(1)` | 1105/965 | 2 | #REF!:131, #VALUE!:2 | `350cf02192` | - | BOTTOM, Bearing Capacities_FDN_RHS_SURF, Bearing Capacities_POINT2-SURFA, Bearing Capacities_POINT3, Bearing Capacities_TP1 BOTT, Bearing Capacities_TP2 BOTTOM, Bearing Capacities_TP3 BOTT, Bearing Capacities_TP3 SURFACE, POINT 3, Plot  |
| 2 | `Bearing Capacities_FDN_RHS_SURF` | visible | Bearing Capacity Analysis (Point) | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-78(74), R146-210(33)` | 303/153 | 0 | #VALUE!:33 | `1c093b68ae` | FDN_RHS_SURFACE | Plot  |
| 3 | `FDN_RHS_BTTM` | visible | DCP Raw Data + Calculation | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03 | `R1-192(185), R208-208(1) + R30047(1)` | 1099/963 | 2 | #REF!:147, #VALUE!:2 | `f040fb679c` | - | Bearing Capacities_FDN_RHS_BTTM |
| 4 | `Bearing Capacities_FDN_RHS_BTTM` | visible | Bearing Capacity Analysis (Point) | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-78(74), R146-210(33)` | 303/153 | 0 | #VALUE!:33 | `1c093b68ae` | FDN_RHS_BTTM | Plot  |
| 5 | `ANC_RHS_SURFACE` | visible | DCP Raw Data + Calculation | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03 | `R1-200(193), R216-216(1) + R30055(1)` | 1163/1011 | 2 | #REF!:131, #VALUE!:2 | `e73f999f2f` | - | Bearing Capacities_ANC_RHS_SURF |
| 6 | `Bearing Capacities_ANC_RHS_SURF` | visible | Bearing Capacity Analysis (Point) | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-78(74), R146-210(33)` | 303/153 | 0 | #VALUE!:33 | `1c093b68ae` | ANC_RHS_SURFACE | Plot  |
| 7 | `ANC_RHS_BTTM` | visible | DCP Raw Data + Calculation | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03 | `R1-191(184), R207-207(1) + R30046(1)` | 1091/957 | 2 | #REF!:156, #VALUE!:2 | `eab5bbb742` | - | Bearing Capacities_ANC_RHS_BTTM |
| 8 | `Bearing Capacities_ANC_RHS_BTTM` | visible | Bearing Capacity Analysis (Point) | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-78(74), R146-210(33)` | 303/153 | 0 | #VALUE!:33 | `1c093b68ae` | ANC_RHS_BTTM | Plot  |
| 9 | `POINT 2_SUR` | hidden | Hidden — DCP Raw Data + Calculation | Sekiwunga, Wakiso (C. Namutebi) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R1-137(136) + R29931(1)` | 864/735 | 2 | #REF!:8 | `435930ec17` | - | - |
| 10 | `Bearing Capacities_POINT 2_SUR` | hidden | Hidden — Bearing Capacity Analysis (Point) | Sekiwunga, Wakiso (C. Namutebi) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-29(25)` | 100/31 | 0 | - | `a5687256f4` | - | - |
| 11 | `POINT 2_BOTTOM` | hidden | Hidden — DCP Raw Data + Calculation | Sekiwunga, Wakiso (C. Namutebi) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R1-104(98) + R29897(1)` | 591/481 | 2 | #REF!:12 | `747ff4a25b` | - | - |
| 12 | `Bearing Capacities_POINT 2_BOTT` | hidden | Hidden — Bearing Capacity Analysis (Point) | Blank/Template header (Sekiwunga group) | HLE/TF/FLD-DCP/03, HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-27(23)` | 87/20 | 0 | - | `f280fe3a95` | - | - |
| 13 | `BOTTOM` | hidden | Hidden — DCP Raw Data + Calculation | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R1-167(164) + R29945(1)` | 1045/889 | 2 | #REF!:1 | `d878a920f6` | FDN_RHS_SURFACE | Bearing Capacities_BOTTOM, Bearing Capacities_POINT 3 |
| 14 | `Bearing Capacities_BOTTOM` | hidden | Hidden — Bearing Capacity Analysis (Point) | Nakayomba + Sonde/Jinja Misindye (mixed) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-29(25)` | 100/44 | 0 | - | `b72ae2a6f3` | BOTTOM | - |
| 15 | `POINT 3_BOTTOM` | hidden | Hidden — DCP Raw Data + Calculation | Sekiwunga, Wakiso (C. Namutebi) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R1-133(130) + R29913(1)` | 783/649 | 2 | #REF!:12, #VALUE!:1 | `6502f02f52` | - | - |
| 16 | `Bearing Capacities_POINT 3_BOTT` | hidden | Hidden — Bearing Capacity Analysis (Point) | Sekiwunga, Wakiso (C. Namutebi) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-30(26)` | 107/36 | 0 | - | `3cb71a7718` | - | - |
| 17 | `POINT 4_SURFACE` | hidden | Hidden — DCP Raw Data + Calculation | Buziga, Wakiso (S. Kyomukama) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R1-156(152) + R29974(1)` | 962/818 | 2 | #REF!:1 | `15e2f658c8` | - | - |
| 18 | `Bearing Capacities_POINT 4_SURF` | hidden | Hidden — Bearing Capacity Analysis (Point) | Buziga, Wakiso (S. Kyomukama) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-29(26)` | 103/31 | 0 | - | `a5687256f4` | - | - |
| 19 | `POINT·4_BOTTOM·` | hidden | Hidden — DCP Raw Data + Calculation | Buziga, Wakiso (S. Kyomukama) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R1-141(138) + R29959(1)` | 858/741 | 2 | #REF!:154, #VALUE!:3 | `d8f76fd665` | - | - |
| 20 | `Bearing Capacities_POINT 4_BOTT` | hidden | Hidden — Bearing Capacity Analysis (Point) | Buziga, Wakiso (S. Kyomukama) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-29(26)` | 103/31 | 0 | - | `a5687256f4` | - | - |
| 21 | `POINT·5_SURFACE·` | hidden | Hidden — DCP Raw Data + Calculation | Buziga, Wakiso (S. Kyomukama) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R1-153(150) + R29971(1)` | 996/856 | 2 | #REF!:1 | `9b53e35a8b` | - | - |
| 22 | `Bearing Capacities_POINT 5_SURF` | hidden | Hidden — Bearing Capacity Analysis (Point) | Buziga, Wakiso (S. Kyomukama) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-29(26)` | 103/31 | 0 | - | `a5687256f4` | - | - |
| 23 | `POINT·5_BOTTOM·` | hidden | Hidden — DCP Raw Data + Calculation | Sekiwunga, Wakiso (C. Namutebi) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R1-161(155) + R29979(1)` | 1024/885 | 2 | #REF!:1 | `5b9cfee855` | - | - |
| 24 | `Bearing Capacities_POINT 5_ BOT` | hidden | Hidden — Bearing Capacity Analysis (Point) | Blank/Template header (Sekiwunga group) | HLE/TF/FLD-DCP/03, HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-29(26)` | 104/30 | 0 | - | `a3d74aea55` | - | - |
| 25 | `POINT 3` | hidden | Hidden — DCP Raw Data + Calculation | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R1-91(88) + R29872(1)` | 544/447 | 2 | #REF!:23 | `84c3014438` | FDN_RHS_SURFACE | - |
| 26 | `Bearing Capacities_POINT 3` | hidden | Hidden — Bearing Capacity Analysis (Point) | Nakayomba + Sonde/Jinja Misindye (mixed) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-27(23)` | 86/22 | 0 | - | `90bed577a4` | BOTTOM | - |
| 27 | `Plot` | hidden | Hidden — Plotting & Charts + BC Summary | Hidden Historical Summary (static values) | HLE/TF/S/1-1 | `R1-50(47)` | 1240/8 | 1 | - | `d9244428d5` | - | - |
| 28 | `TP1-BOTTOM` | hidden | Hidden — DCP Raw Data + Calculation | Mulawa, Kira, Wakiso (S. Birungi) | HEL/TF/FLD-DCP/03 | `R1-37(34) + R29851(1)` | 189/124 | 2 | #REF!:8 | `a5d005146b` | - | Bearing Capacities_TP1 BOTT |
| 29 | `Bearing Capacities_TP1 BOTT` | hidden | Hidden — Bearing Capacity Analysis (Point) | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-24(20)` | 65/13 | 0 | - | `a1a0b4dd8c` | FDN_RHS_SURFACE, TP1-BOTTOM | - |
| 30 | `TP2 BOTTOM` | hidden | Hidden — DCP Raw Data + Calculation | Sonde-Goma, Mukono (O. Choudry) | HEL/TF/FLD-DCP/03 | `R1-209(185), R225-225(1) + R30064(1)` | 1087/908 | 2 | #REF!:19 | `8f7c61dacf` | - | Bearing Capacities_TP2 BOTTOM |
| 31 | `Bearing Capacities_TP2 BOTTOM` | hidden | Hidden — Bearing Capacity Analysis (Point) | Sonde-Goma, Mukono (O. Choudry) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-77(73), R145-209(33)` | 299/138 | 0 | - | `9c36f906c3` | FDN_RHS_SURFACE, TP2 BOTTOM | - |
| 32 | `TP3·SURFACE·` | hidden | Hidden — DCP Raw Data + Calculation | Sonde-Goma, Mukono (O. Choudry) | HEL/TF/FLD-DCP/03 | `R1-209(186), R225-225(1), R251-267(17) + R30246(1)` | 1209/1036 | 2 | #REF!:205 | `e3fc57c1cd` | - | Bearing Capacities_TP3 SURFACE |
| 33 | `Sheet1` | hidden | Blank / Empty (Hidden) | Empty sheet | - | `EMPTY` | 0/0 | 0 | - | `EMPTY` | - | - |
| 34 | `Bearing Capacities_TP3 SURFACE` | hidden | Hidden — Bearing Capacity Analysis (Point) | Sonde-Goma, Mukono (O. Choudry) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-77(75), R145-209(33)` | 303/138 | 0 | - | `9c36f906c3` | FDN_RHS_SURFACE, TP3 SURFACE  | - |
| 35 | `POINT 2 SURFACE` | hidden | Hidden — DCP Raw Data + Calculation | Tororo, Nyangole Hill (St. Peter's) | HEL/TF/FLD-DCP/03 | `R1-106(104) + R29898(1)` | 662/534 | 2 | #REF!:16 | `701f1748ea` | - | Bearing Capacities_POINT2-SURFA, Bearing Capacities_POINT3 |
| 36 | `Bearing Capacities_POINT2-SURFA` | hidden | Hidden — Bearing Capacity Analysis (Point) | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-28(24)` | 93/41 | 0 | - | `0836e0cc0d` | FDN_RHS_SURFACE, POINT 2 SURFACE | - |
| 37 | `POINT·3·` | hidden | Hidden — DCP Raw Data + Calculation | Tororo, Nyangole Hill (St. Peter's) | HEL/TF/FLD-DCP/03 | `R1-100(98) + R29892(1)` | 614/498 | 2 | #REF!:32 | `93b16aae46` | - | - |
| 38 | `Bearing Capacities_POINT3` | hidden | Hidden — Bearing Capacity Analysis (Point) | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-28(24)` | 93/41 | 0 | - | `0836e0cc0d` | FDN_RHS_SURFACE, POINT 2 SURFACE | - |
| 39 | `TP3 BOTTOM` | hidden | Hidden — DCP Raw Data + Calculation | Sonde-Goma, Mukono (O. Choudry) | HEL/TF/FLD-DCP/03 | `R1-209(184) + R30060(1)` | 1083/910 | 2 | #REF!:42 | `880ffcfb47` | - | Bearing Capacities_TP3 BOTT |
| 40 | `Bearing Capacities_TP3 BOTT` | hidden | Hidden — Bearing Capacity Analysis (Point) | Sonde-Goma, Mukono (O. Choudry) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-77(75), R145-209(33)` | 303/138 | 0 | - | `9c36f906c3` | FDN_RHS_SURFACE, TP3 BOTTOM | - |
| 41 | `FDN_LHS_SURFACE` | visible | DCP Raw Data + Calculation | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03 | `R1-181(174), R197-197(1) + R30036(1)` | 1011/897 | 2 | #REF!:236, #VALUE!:2 | `645f46f645` | - | Bearing Capacities_FDN_LHS |
| 42 | `Bearing Capacities_FDN_LHS` | visible | Bearing Capacity Analysis (Point) | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-78(74), R146-210(33)` | 303/153 | 0 | #VALUE!:33 | `1c093b68ae` | FDN_LHS_SURFACE | Plot  |
| 43 | `ANC_LHS` | visible | DCP Raw Data + Calculation | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03 | `R1-176(169), R192-192(1) + R30031(1)` | 969/865 | 2 | #REF!:278, #VALUE!:2 | `e0ef3b0528` | - | Bearing Capacities_ANC_LHS |
| 44 | `Bearing Capacities_ANC_LHS` | visible | Bearing Capacity Analysis (Point) | Nakayomba Suspension Bridge (Sironko) | HEL/TF/FLD-DCP/03, HLE/TF/S/1-1 | `R2-77(73), R145-209(33)` | 296/146 | 0 | #VALUE!:33 | `ff80a726ee` | ANC_LHS | Plot  |
| 45 | `Plot·` | visible | Plotting & Charts + BC Summary | Nakayomba Summary (links 6 visible BC sheets) | HLE/TF/S/1-0 | `R1-51(47)` | 1238/261 | 1 | - | `1941d10eca` | Bearing Capacities_ANC_LHS, Bearing Capacities_ANC_RHS_BTTM, Bearing Capacities_ANC_RHS_SURF, Bearing Capacities_FDN_LHS, Bearing Capacities_FDN_RHS_BTTM, Bearing Capacities_FDN_RHS_SURF, FDN_RHS_SURFACE | - |

> Note: Trailing `·` in sheet names above denotes an actual trailing space in the Excel tab name (`POINT 4_BOTTOM `, `POINT 5_SURFACE `, `POINT 5_BOTTOM `, `TP3 SURFACE `, `POINT 3 `, `Plot `).

## 4. Duplicate Calculation Structure Groups

Normalized formulas (relative row offsets `{r}` + sheet names generalized to `{SHEET}`) cluster cleanly across the **Bearing Capacity** sheets, while **DCP** sheets differ mainly by row count and `#REF!` damage in their lower step-plot helper columns:

### A. Bearing Capacity Sheets (`21` sheets -> `3` main architectural generations)
1. **Current Nakayomba 210-row Multi-Band Template (`tmpl:1c093b68ae`, 5 exact + 1 near-identical = `6` visible sheets):**
   - `Bearing Capacities_FDN_RHS_SURF`, `Bearing Capacities_FDN_RHS_BTTM`, `Bearing Capacities_ANC_RHS_SURF`, `Bearing Capacities_ANC_RHS_BTTM`, `Bearing Capacities_FDN_LHS` (`1c093b68ae`, `86` unique patterns), plus `Bearing Capacities_ANC_LHS` (`ff80a726ee`, `85` patterns — 1 row shorter, `R2-209`).
   - **Pattern:** Populated bands `R2-78` and `R146-210`; pulls live data from its paired visible Nakayomba DCP sheet; **all 6 contain 33 `#VALUE!` cached errors in `D46..` (`=C46+$D$45-$C$14`)**.
2. **Hidden Sonde-Goma 209-row Template (`tmpl:9c36f906c3`, `3` sheets):**
   - `Bearing Capacities_TP2 BOTTOM`, `Bearing Capacities_TP3 SURFACE`, `Bearing Capacities_TP3 BOTT` (`85` patterns, `R2-77` & `R145-209`). No `#VALUE!` errors; links to both its TP sheet and `FDN_RHS_SURFACE` (header leakage).
3. **Legacy Compact 24–30 row Single-Block Templates (`12` hidden sheets):**
   - `tmpl:a5687256f4` (4 sheets: `Bearing Capacities_POINT 2_SUR`, `_POINT 4_SURF`, `_POINT 4_BOTT`, `_POINT 5_SURF` — `11` formula patterns, hardcoded or static header/values).
   - `tmpl:0836e0cc0d` (2 sheets: `Bearing Capacities_POINT2-SURFA`, `Bearing Capacities_POINT3` — `15` patterns).
   - 6 singletons (`POINT 2_BOTT`, `BOTTOM`, `POINT 3_BOTT`, `POINT 5_ BOT`, `POINT 3`, `TP1 BOTT` — `8–14` patterns, `R2-24..30`).

### B. DCP Raw Data + Calculation Sheets (`21` sheets -> `2` main layout eras)
- **Active Nakayomba Era (`6` visible sheets: `FDN_RHS_SURFACE`, `FDN_RHS_BTTM`, `ANC_RHS_SURFACE`, `ANC_RHS_BTTM`, `FDN_LHS_SURFACE`, `ANC_LHS`):**
  - Header form `HEL/TF/FLD-DCP/03`; `963–1,163` populated cells (`865–1,011` formulas); external links in `B6:B8` to `SOIL TESTS-Sironko-Nakayomba.xlsx`; 2 embedded charts (chart series bound to sheet ranges); consistent `#REF!` errors (`131–278` cells) in `U18` and step-plot helper column `Q`, plus `2` `#VALUE!` errors in `K` at the first empty tail row.
- **Hidden Legacy Era (`15` sheets across Sekiwunga, Buziga, Mulawa, Sonde-Goma, Tororo, and old Nakayomba `BOTTOM`/`POINT 3`):**
  - Header forms `HEL/TF/FLD-DCP/03` and/or `HLE/TF/S/1-1`; varying test lengths (`189–1,209` populated cells); no external workbook links; `1–205` `#REF!` errors (`S18`/`U18` and step-plot columns).

## 5. Hidden & Obsolete Sheets Audit (`32` Hidden Sheets — None Discarded)

All `32` hidden sheets are standard `xlSheetHidden` (`veryHidden = 0`). None of the **13 visible Nakayomba sheets** depend on any hidden sheet (verified from dependency graph: all visible sheets only reference visible Nakayomba sheets or `externalLink1`).

| Historical Project Batch | Hidden Sheets (`32` total) | Active Link Into Visible Sheets? | Status / Role |
|---|---|---|---|
| **Old Nakayomba leftovers** (4) | `BOTTOM` (#13), `Bearing Capacities_BOTTOM` (#14), `POINT 3` (#25), `Bearing Capacities_POINT 3` (#26) | Outbound only (`BOTTOM` & `POINT 3` -> `FDN_RHS_SURFACE`; `POINT 3` BC -> `BOTTOM`) | Superseded draft Nakayomba points (replaced by LHS/RHS naming). |
| **Sekiwunga, Wakiso** (8 + Plot) | `POINT 2_SUR` (#9) + BC (#10), `POINT 2_BOTTOM` (#11) + BC (#12), `POINT 3_BOTTOM` (#15) + BC (#16), `POINT 5_BOTTOM ` (#23) + BC (#24), `Plot` (#27) | None (static values or broken `#REF!`) | Legacy residential geotechnical job reused as workbook template base. |
| **Buziga, Wakiso** (6) | `POINT 4_SURFACE` (#17) + BC (#18), `POINT 4_BOTTOM ` (#19) + BC (#20), `POINT 5_SURFACE ` (#21) + BC (#22) | None | Legacy residential job retained in template workbook. |
| **Mulawa, Kira** (2) | `TP1-BOTTOM` (#28) + BC (#29) | Outbound only (BC -> `FDN_RHS_SURFACE`) | Legacy 34-row DCP point + BC sheet. |
| **Sonde-Goma, Mukono** (6) | `TP2 BOTTOM` (#30) + BC (#31), `TP3 SURFACE ` (#32) + BC (#34), `TP3 BOTTOM` (#39) + BC (#40) | Outbound only (all 3 BCs -> `FDN_RHS_SURFACE` for header metadata) | Newer 209-row BC template (`9c36f906c3`), zero `#VALUE!` errors — **valuable comparison target in Stage 4!** |
| **Tororo, Nyangole Hill** (4) | `POINT 2 SURFACE` (#35) + BC (#36), `POINT 3 ` (#37) + BC (#38) | Outbound only (both BCs -> `FDN_RHS_SURFACE` & `POINT 2 SURFACE`) | Legacy job with cross-sheet copy bug (`POINT3` BC still links `POINT 2 SURFACE`). |
| **Blank** (1) | `Sheet1` (#33) | None | Completely empty (`0` cells). |

## 6. External Links, Broken References & Engineering Flags

1. **External Workbook Dependency (`externalLink1`):**
   - Target: `C:\HEARTLAND FILES\2026\GEOTECH PROJECTS\BRIDGES TO PROSPERITY\SOIL TESTS\SOIL TESTS-Sironko-Nakayomba.xlsx`.
   - Used in cells `B6`, `B7`, `B8` of all **6 visible Nakayomba DCP sheets** (referencing `'PSD POINT_1_FDN_RHS'!$B$7:$B$9` for Project Name, Location, and Client metadata — cached values intact, no calculation formulas depend on it).
2. **Widespread `#REF!` Errors (`131–278` per visible DCP sheet; `1–205` on hidden DCP sheets):**
   - Cell `U18` (or `S18`) contains `=#REF!`, and the step-plot / auxiliary column `Q` (`=IF(D44="","",IF(#REF!>D44,(#REF!-$D$16)))`) contains deleted-reference formulas alongside literal `UNKNOWN:REF` parser hits. Must inspect in Stage 2/5 to determine whether `Q`/`U18` were obsolete helper columns or affect plotted curves.
3. **`#VALUE!` Errors (`33` cells on every visible Bearing Capacity sheet, plus `2` cells in `K` on each visible DCP sheet):**
   - In all **6 visible** `Bearing Capacities_*` sheets, `D46..` (`=C46+$D$45-$C$14`, etc.) evaluate to `#VALUE!` (`33` errors each), whereas the hidden Sonde-Goma `Bearing Capacities_TP2 BOTTOM` / `TP3*` sheets (`9c36f906c3`) have **0 errors** — critical to compare in Stages 3–4.
   - In all **6 visible** DCP sheets, 2 rows in column `K` (`=A65+D65`, etc.) evaluate to `#VALUE!` at the boundary below the final blow entry.
4. **Template Copy-Paste Cross-Contamination:**
   - `Plot ` (#45) references all 6 visible `Bearing Capacities_*` sheets AND `FDN_RHS_SURFACE` (header fields).
   - Several hidden sheets still point to `FDN_RHS_SURFACE`, `BOTTOM`, or `POINT 2 SURFACE` from earlier copy-paste operations.
5. **Inconsistent Form Document Numbers:**
   - DCP sheets carry `HEL/TF/FLD-DCP/03` (some hidden ones also include `HLE/TF/S/1-1`).
   - Bearing Capacity sheets carry both `HEL/TF/FLD-DCP/03` and `HLE/TF/S/1-1`; `'Plot '` (#45) carries `HLE/TF/S/1-0`, while hidden `'Plot'` (#27) carries `HLE/TF/S/1-1`.
6. **Trailing Stray Row-30,000 Marker & Print Area `#N/A`:**
   - Every DCP sheet has a lone `'1'` at `A29851..A30246` inflating Excel used range to ~30k rows, plus `#N/A` in a print-area defined name.

## 7. Recommended Representative Sheets for Stages 2 & 3

For **Stage 2 (DCP test calculations)** and **Stage 3 (Bearing capacity calculations)**, the recommended representative visible pair is:

- **Stage 2 Representative DCP Sheet:** `FDN_RHS_SURFACE` (Sheet #1, visible, `HEL/TF/FLD-DCP/03`)
  - **Why:** First active Nakayomba visible test sheet, full populated test table (`R1-192`), 965 formulas, both embedded charts wired to `J65:K208`, and directly feeds both its paired Bearing Capacity sheet and `Plot `.
- **Stage 3 Representative Bearing Capacity Sheet:** `Bearing Capacities_FDN_RHS_SURF` (Sheet #2, visible)
  - **Why:** Directly paired 1:1 with `FDN_RHS_SURFACE`, uses the exact canonical 210-row visible template (`tmpl:1c093b68ae`, shared identically by 5 of 6 visible BC sheets), feeds `'Plot '` (#45), and exposes the recurring 33 `#VALUE!` cells in `D46+` for immediate root-cause verification (with `Bearing Capacities_TP2 BOTTOM` noted for Stage 4 diff comparison).
