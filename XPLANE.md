# Comparing the 430W and 530W with X-Plane

**22 December 2026 · X-Plane 12.4.4-r2 · Cessna 172 SP · Portland**

Both X-Plane units reached the KPDX approach list. Both browser units completed the same exercise and continued through ILS selection, loading and activation. The evidence ends at different points. Use this exercise only for simulator practice.

## Try the comparison

Start paused, choose either unit and press Reset. The screenshots show the browser trainer with its Chicago starting position. The right knob has two rings. The small ring changes a character and the large ring moves the cursor.

| Step | What to check | 430W | 530W |
| --- | --- | --- | --- |
| Press Direct-To. Turn the small ring clockwise once. | K appears first. Use the large ring to advance one character, then dial P, D and X in turn. Check PORTLAND INTL before confirming. | [Entry](screenshots/receiver/430-pdx-knobs.png) | [Entry](screenshots/receiver/530-pdx-knobs.png) |
| Press ENT, pause, then press ENT again. Open FPL. | The first press highlights Activate? and the second changes the destination. Check the magenta Direct-To symbol, one KPDX in the header, the active row arrow and the blank rows. | [Plan](screenshots/receiver/430-pdx-direct-plan.png) | [Plan](screenshots/receiver/530-pdx-direct-plan.png) |
| Press MENU, then MENU again. Press PROC and ENT on Select Approach?. | The footer changes from FPL to PROC to the airport approach position in WPT. The short display shows three choices and the tall display shows ten at this airport. | [Approaches](screenshots/receiver/430-pdx-approaches.png) | [Approaches](screenshots/receiver/530-pdx-approaches.png) |
| In the browser choose RNAV 10L Y. Turn from VECTORS to HOGUM. | Check the TRANS list, the small IA marker for a coded initial fix and the procedure preview. The LPV label in the preview describes the procedure. It does not indicate active guidance. | [Transition](screenshots/receiver/430-pdx-transition.png) | [Transition](screenshots/receiver/530-pdx-transition.png) |

With the bundled FAA data, the keyboard equivalent after Direct-To is **↑ once → once ↑ 15 times → once ↑ 3 times → once ↓ 15 times**. The intermediate completions depend on the database. When the active character reads C in KPDC, five counterclockwise clicks reach 7 and ten more reach X. The simulator and browser have different intermediate matches. Check the displayed characters whenever the database changes.

For a separate browser check, choose ILS 10L and VECTORS. Press ENT on Load? and inspect FPL. The test checks that KPDX remains the destination and that the localizer frequency is in standby. PROC → Activate Approach? starts the vectors leg to BLAZR. This checks button behavior only. Reset before starting any flight exercise.

## What was observed

The live comparison used the built-in GPS pop-outs during a temporary Portland [frame-rate replay](https://www.x-plane.com/kb/frame-rate-test/). Commands went through [X-Plane's local Web API](https://developer.x-plane.com/article/x-plane-web-api/). The pilot unit was the 530 and the copilot unit was the 430. The compact pop-out was vertically compressed, so only its content, row counts and interactions were used. The reference screens are separate from the browser gallery.

| Area | Live observation | Trainer decision |
| --- | --- | --- |
| Direct-To | Turning the small ring started the identifier at K. The highlighted character advanced with the large ring. Matching records filled in as the prefix changed. Both screens showed a region beside the identifier. | Use K for the initial clockwise click in the US exercise. Search local records in rotary alphabet order. Use FAA state and country codes in the region field. Keep typing literal. The 530W retains the framed overlay shown in the [500W guide, p. 59](https://static.garmin.com/pumac/190-00357-00_K.pdf#page=69). The 430W has the [full Direct-To page](https://static.garmin.com/pumac/190-00356-00_K.pdf#page=71). |
| Active flight plan | Standalone Direct-To showed the magenta header symbol, one destination, a short row arrow and strokes on unused lines. The small screen showed two data columns and the tall screen three. | Keep the route bracket on ordinary legs and one insertion position regardless of empty row count. Keep the W-series editing and crossfill commands. X-Plane's FPL menus were shorter. |
| Procedures | Select Approach? had initial focus. The 530 showed a loaded procedures area below the choices. The 430 used the page for choices. The KPDX dropdown showed three or ten rows, with ILS 10L first in X-Plane. | Preserve the trainer's FAA procedure order, which begins with RNAV at KPDX. Select by name. Both lists leave room for the airport and side fields. Garmin's [400W tour](https://static.garmin.com/pumac/190-00356-00_K.pdf#page=27) and [500W tour](https://static.garmin.com/pumac/190-00357-00_K.pdf#page=27) show the header, map and selection fields. |
| NAV and equipment | Both displays progressed from Default NAV through Map, Traffic, Terrain and Weather/NXRD. Map MENU showed data fields, orientation and ILS CDI options. | Traffic is optional and precedes Terrain when installed. Map setup and ILS switching remain in the W-series menu structure. The browser has no NEXRAD page. |

The replay showed zero groundspeed and an implausible direct distance to KPDX. X-Plane crashed when ENT was sent on an ILS in the dual-unit run and again on the 430 alone. A separate NAV run stopped after Weather. No replay distances, guidance, approach sequencing or missed-approach timing were used as reference data. X-Plane was closed and its saved Free Flight setup restored.

## Follow-up on installed units

The [cockpit video comparison](VIDEO.md) covers a named transition on the 430, a 530W hold, LPV indications and OBS on a missed approach. The recordings use different airports and installations. The remaining checks need matching equipment and procedures.

1. Compare a 430W and 530W selecting the same ILS and LPV. Check procedure ordering, cursor position after CLR, VECTORS versus an initial fix, Load? versus Activate?, and any intervening prompts.
2. Follow localizer standby tuning, transfer, GPS/VLOC switching, vertical guidance and the approach annunciations through the final approach fix.
3. Follow a course reversal, the missed approach point, SUSP and OBS release, any manual climb, then entry and exit at the missed hold. Record the exact key presses and changes to the FPL arrow.
4. Check the remaining WPT, AUX and NRST pages, traffic and weather options, and menu differences on units with known equipment and software versions.

The [browser regression](fpl-test.mjs) runs on both models with the local server started. Run `node fpl-test.mjs` for this flow or `npm test` for the full suite. Passing those tests verifies the trainer's behavior. Hardware equivalence remains unverified.
