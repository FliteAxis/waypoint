# Receiver exercises on both units

[Trainer](http://127.0.0.1:8430/) · [Manual checklist](../../MANUAL.md) · [All screenshots](README.md) · [Reproduce the sequences](../../systems-test.mjs)

These are Chrome captures of the browser trainer using the local cycle 2612 snapshot. Choose either picture to inspect its controls at full size. The two bezels are shown at different scales. These exercises are for simulation only.

## Change a user waypoint

On WPT → USR, push the right knob. Enter a saved identifier and press ENT. Turn the outer ring one click to REF WPT. Enter OBK, 090 and 12, pressing ENT after each field. The revised position appears before you confirm Modify?. CLR lets you back out.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W change a user waypoint](systems/430-user.png)](systems/430-user.png) | [![530W change a user waypoint](systems/530-user.png)](systems/530-user.png) |

## Enable approach outputs

On KUGN RNAV 05, activate vectors and select Signals → KAP140 / KFC225. Run until the message appears, then pause. Press MSG twice and PROC. The last row is preselected. ENT enables the companion APR control.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W enable approach outputs](systems/430-king.png)](systems/430-king.png) | [![530W enable approach outputs](systems/530-king.png)](systems/530-king.png) |

## Review a distance leg

From Reset use Direct-To KPMD. In Flight settings enter PMD, 5,200 ft and 150 kt. Activate VOR 25 via PMD. Transfer the standby VLOC frequency and select VLOC. Run and pause on the outbound leg. Press FPL. The FAA cycle uses D13.5 here. The printed example uses D13.0.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W review a distance leg](systems/430-distance.png)](systems/430-distance.png) | [![530W review a distance leg](systems/530-distance.png)](systems/530-distance.png) |

## Intercept a parallel track

On the reset flight use FPL → MENU → Parallel Track. Enter 2 NM, confirm the direction and activate. Watch the magenta offset route as the trainer intercepts. Continue until the end message and return to the original route.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W intercept a parallel track](systems/430-offset.png)](systems/430-offset.png) | [![530W intercept a parallel track](systems/530-offset.png)](systems/530-offset.png) |

## Compare MSA and ESA

In Default NAV use MENU → Change Fields? to select MSA and ESA. These fields estimate grid altitudes near the aircraft and along the route. Missing grid coverage leaves a blank value.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W compare msa and esa](systems/430-grid.png)](systems/430-grid.png) | [![530W compare msa and esa](systems/530-grid.png)](systems/530-grid.png) |

## Inspect special-use airspace

In Flight settings start at SHLTZ at 4,500 ft. Open NRST → Airspace, push the right knob and press ENT on R-6903. Inspect the limits and controlling agency. The trainer has no live activation data.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W inspect special-use airspace](systems/430-sua.png)](systems/430-sua.png) | [![530W inspect special-use airspace](systems/530-sua.png)](systems/530-sua.png) |

## Identify a map feature

Supply a wind in Signals → Wind input. In Setup Map enable the wind vector under Other. Push the right knob and pan horizontally. A feature name at the pointer can supply the suggested identifier for a user waypoint.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W identify a map feature](systems/430-land.png)](systems/430-land.png) | [![530W identify a map feature](systems/530-land.png)](systems/530-land.png) |

## Exclude a simulated satellite

Choose Signals → Inject satellite fault. Look for a patterned signal bar on Satellite Status. Compare the figure-of-merit fields, then return to Signals to clear the fault. All measurements and exclusion results are synthetic.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W exclude a simulated satellite](systems/430-excluded.png)](systems/430-excluded.png) | [![530W exclude a simulated satellite](systems/530-excluded.png)](systems/530-excluded.png) |

## Import a local plan

Click a card slot. Switch the unit off, insert the sample FPL card, then power up and press ENT through the startup checks. On the Transfer page use the right rings to select a file and target slot. Restore Terrain with the unit off before flying.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W import a local plan](systems/430-card.png)](systems/430-card.png) | [![530W import a local plan](systems/530-card.png)](systems/530-card.png) |
