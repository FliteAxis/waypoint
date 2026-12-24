# Receiver walkthrough

These are the panels rendered by Chrome during the automated flight, panel, receiver, FPL, terrain, traffic and manual tests. Select a view to open it at its captured size. The pages are grouped by activity. The enroute view includes the controls outside the bezel.

The live ADS-B screenshots predate the new LCD lettering and show a snapshot near Chicago from [adsb.lol](https://www.adsb.lol/) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The remaining traffic screenshots use simulated aircraft.

[Receiver messages and recovery](messages.md) · [Systems exercises](systems.md) · [Checklist preview](manual-checklist.png) · [Manual walkthrough](../../MANUAL.md) · [430W enroute](430-enroute.png) · [530W enroute](530-enroute.png) · [Coverage and known differences](../../COVERAGE.md)

## CDI and vertical guidance

The [cockpit recordings and test limits](../../VIDEO.md#source-switching-and-capture) explain the difference between the GPS indication on Default NAV, the external CDI and the trainer's altitude control. These approach views were recorded by the [guidance tests](../../guidance-test.mjs).

| View | GNS 430W | GNS 530W |
| --- | --- | --- |
| Enroute · GPS and TO indication | [430W](430-enroute.png) | [530W](530-enroute.png) |
| External OBS knob and manual course selection | [430W](430-obs-knob.png) | [530W](530-obs-knob.png) |
| ILS · GPS to VLOC transfer in progress | [430W](430-ils-transfer.png) | [530W](530-ils-transfer.png) |
| ILS · VLOC selected, glideslope armed | [430W](430-ils-armed.png) | [530W](530-ils-armed.png) |
| ILS · LNAV monitor and captured glideslope | [430W](430-ils-captured.png) | [530W](530-ils-captured.png) |
| ILS · wrong active frequency, both needles flagged | [430W](430-ils-flag.png) | [530W](530-ils-flag.png) |
| LPV · level below the glidepath | [430W](430-gp-armed.png) | [530W](530-gp-armed.png) |
| LPV · tracking the glidepath | [430W](430-gp-captured.png) | [530W](530-gp-captured.png) |
| LPV · path below aircraft, no capture | [430W](430-gp-high.png) | [530W](530-gp-high.png) |
| Phone layout · LPV and external CDI | [430W](430-gp-phone.png) | [530W](530-gp-phone.png) |

## Approaches and holds

See the [cockpit video comparison](../../VIDEO.md) for the source timestamps, control sequences and differences between the recordings and the trainer. The LPV and ILS views include the simulated external instrument.

| View | GNS 430W | GNS 530W |
| --- | --- | --- |
| Glendale RNAV 19 · AVENT highlighted | [430W](430-geu-transition.png) | [530W](530-geu-transition.png) |
| AVENT accepted · W19A preview | [430W](430-geu-preview.png) | [530W](530-geu-preview.png) |
| Active Flight Plan and DTK advisory | [430W](430-geu-activate.png) | [530W](530-geu-activate.png) |
| Waukegan RNAV 05 · initial hold choice | [430W](430-hold-confirm.png) | [530W](530-hold-confirm.png) |
| Selected hold before FOVOJ | [430W](430-hold-leg.png) | [530W](530-hold-leg.png) |
| CLR confirmation | [430W](430-hold-remove.png) | [530W](530-hold-remove.png) |
| Default NAV · 4 NM distance hold | [430W](430-hold-nav.png) | [530W](530-hold-nav.png) |
| FPL · active hold and distance to FOVOJ | [430W](430-hold-active.png) | [530W](530-hold-active.png) |
| Vectors · LPV, SUSP and FA marker | [430W](430-vtf-susp.png) | [530W](530-vtf-susp.png) |
| LPV final with external indicator | [430W](430-lpv-final.png) | [530W](530-lpv-final.png) |
| ILS final with external indicator | [430W](430-ils-final.png) | [530W](530-ils-final.png) |
| Suspended sequencing after RW05 | [430W](430-map-susp.png) | [530W](530-map-susp.png) |
| OBS release · MAPR and new course | [430W](430-missed-dtk.png) | [530W](530-missed-dtk.png) |
| Active missed hold over LIRIC | [430W](430-missed-fpl.png) | [530W](530-missed-fpl.png) |
| ILS 23 missed · timed hold at WAUKE | [430W](430-timed-hold.png) | [530W](530-timed-hold.png) |

## Additional receiver views

| View | GNS 430W | GNS 530W |
| --- | --- | --- |
| Vectors on Default NAV | [430W](430-vtf-nav.png) | [530W](530-vtf-nav.png) |
| Left DME arc | [430W](430-arc-L.png) | [530W](530-arc-L.png) |
| Right DME arc | [430W](430-arc-R.png) | [530W](530-arc-R.png) |
| Missed climb without baro input | [430W](430-no-baro.png) | [530W](530-no-baro.png) |
| Loss of WAAS beyond the FAF | [430W](430-waas-abort.png) | [530W](530-waas-abort.png) |
| Predicted airspace entry | [430W](430-airspace-prediction.png) | [530W](530-airspace-prediction.png) |
| WPT frequency restriction | [430W](430-frequency-info.png) | [530W](530-frequency-info.png) |
| NAVCOM frequency restriction | [430W](430-navcom-info.png) | [530W](530-navcom-info.png) |
| Duplex FSS | [430W](430-duplex.png) | [530W](530-duplex.png) |
| Map capture draft | [430W](430-capture.png) | [530W](530-capture.png) |
| Duplicate identifier | [430W](430-duplicates.png) | [530W](530-duplicates.png) |
| Synthetic RAIM exercise | [430W](430-raim.png) | [530W](530-raim.png) |
| Startup and database | [430W](430-database.png) | [530W](530-database.png) |
| Panel self-test | [430W](430-self-test.png) | [530W](530-self-test.png) |
| Default NAV | [430W](430-nav.png) | [530W](530-nav.png) |
| Field selection | [430W](430-fields.png) | [530W](530-fields.png) |
| Position reference | [430W](430-reference.png) | — |
| Moving map | [430W](430-map.png) | [530W](530-map.png) |
| Map options | [430W](430-map-options.png) | [530W](530-map-options.png) |
| Measurement | [430W](430-measure.png) | [530W](530-measure.png) |
| Terrain and obstacles | [430W](430-terrain.png) | [530W](530-terrain.png) |
| Aspen, full terrain view | [430W](430-aspen.png) | [530W](530-aspen.png) |
| Terrain options | [430W](430-terrain-menu.png) | [530W](530-terrain-menu.png) |
| Forward 120° sector | [430W](430-sector.png) | [530W](530-sector.png) |
| Simulated terrain alert | [430W](430-terrain-alert.png) | [530W](530-terrain-alert.png) |
| Live ADS-B near Chicago | [430W](430-live-traffic.png) | [530W](530-live-traffic.png) |
| Traffic at 6 NM | [430W](430-traffic.png) | [530W](530-traffic.png) |
| Map with nearby aircraft | [430W](430-map-traffic.png) | [530W](530-map-traffic.png) |
| Traffic thumbnail | [430W](430-traffic-thumbnail.png) | [530W](530-traffic-thumbnail.png) |
| Traffic advisory pop-up | [430W](430-traffic-alert.png) | [530W](530-traffic-alert.png) |
| Traffic after ENT | [430W](430-traffic-advisory.png) | [530W](530-traffic-advisory.png) |
| ADS-B status | [430W](430-adsb-status.png) | [530W](530-adsb-status.png) |
| Direct-To by city | [430W](430-direct.png) | [530W](530-direct.png) |
| Identifier entry | [430W](430-direct-entry.png) | [530W](530-direct-entry.png) |
| [Portland walkthrough](../../XPLANE.md) · Knob entry | [430W](430-pdx-knobs.png) | [530W](530-pdx-knobs.png) |
| Portland · Direct-To plan | [430W](430-pdx-direct-plan.png) | [530W](530-pdx-direct-plan.png) |
| Portland · Approach list | [430W](430-pdx-approaches.png) | [530W](530-pdx-approaches.png) |
| Portland · Initial fix | [430W](430-pdx-transition.png) | [530W](530-pdx-transition.png) |
| Direct-To nearest airports near Chicago | [430W](430-pdx-nearest.png) | [530W](530-pdx-nearest.png) |
| Direct-To from the flight plan | [430W](430-direct-list.png) | [530W](530-direct-list.png) |
| Hold at OBK | [430W](430-hold.png) | [530W](530-hold.png) |
| Simulated dead reckoning | [430W](430-dead-reckoning.png) | [530W](530-dead-reckoning.png) |
| NAVCOM | [430W](430-navcom.png) | [530W](530-navcom.png) |
| NAVCOM airport selection | [430W](430-navcom-airport.png) | [530W](530-navcom-airport.png) |
| Airport location | [430W](430-airport.png) | [530W](530-airport.png) |
| Airport identifier entry | [430W](430-airport-entry.png) | [530W](530-airport-entry.png) |
| Airport runway | [430W](430-runway.png) | [530W](530-runway.png) |
| Runway selection | [430W](430-runway-choice.png) | [530W](530-runway-choice.png) |
| Airport frequency selection | [430W](430-frequencies.png) | [530W](530-frequencies.png) |
| WPT approach transition | [430W](430-wpt-transition.png) | [530W](530-wpt-transition.png) |
| WAAS channel entry | [430W](430-waas.png) | [530W](530-waas.png) |
| WPT arrival | [430W](430-wpt-arrival.png) | [530W](530-wpt-arrival.png) |
| Nearest airports | [430W](430-nearest.png) | [530W](530-nearest.png) |
| Runway review from NRST | [430W](430-nearest-runway.png) | [530W](530-nearest-runway.png) |
| Airspace detail | [430W](430-airspace.png) | [530W](530-airspace.png) |
| User waypoint | [430W](430-create-user.png) | [530W](530-create-user.png) |
| Flight plan | [430W](430-fpl.png) | [530W](530-fpl.png) |
| Waypoint cursor and active leg | [430W](430-fpl-cursor.png) | [530W](530-fpl-cursor.png) |
| Active plan page menu | [430W](430-fpl-menu.png) | [530W](530-fpl-menu.png) |
| Activate Leg confirmation | [430W](430-fpl-leg.png) | [530W](530-fpl-leg.png) |
| Direct-To inside the active plan | [430W](430-fpl-direct.png) | [530W](530-fpl-direct.png) |
| Remove waypoint | [430W](430-fpl-remove.png) | [530W](530-fpl-remove.png) |
| Flight plan field selection | [430W](430-fpl-fields.png) | [530W](530-fpl-fields.png) |
| Loaded approach and fix labels | [430W](430-fpl-approach.png) | [530W](530-fpl-approach.png) |
| Closest Point of FPL | [430W](430-closest.png) | [530W](530-closest.png) |
| Catalog options | [430W](430-catalog.png) | [530W](530-catalog.png) |
| Stored plans | [430W](430-catalog-list.png) | [530W](530-catalog-list.png) |
| Editing a stored plan | [430W](430-stored-plan.png) | [530W](530-stored-plan.png) |
| Stored waypoint removal | [430W](430-stored-remove.png) | [530W](530-stored-remove.png) |
| Trip planning | [430W](430-trip.png) | [530W](530-trip.png) |
| Fuel planning | [430W](430-fuel.png) | [530W](530-fuel.png) |
| Density altitude and winds | [430W](430-winds.png) | [530W](530-winds.png) |
| Sunrise and sunset | [430W](430-sun.png) | [Trip Planning](530-trip.png) |
| Checklist | [430W](430-checklist.png) | [530W](530-checklist.png) |
| Setup 1 | [430W](430-setup1.png) | [530W](530-setup1.png) |
| Setup 2 | [430W](430-setup2.png) | [530W](530-setup2.png) |
| Vertical navigation | [430W](430-vnav.png) | [530W](530-vnav.png) |
| Departure legs | [430W](430-departure.png) | [530W](530-departure.png) |
| Arrival legs | [430W](430-arrival.png) | [530W](530-arrival.png) |
| Procedures menu | [430W](430-procedures.png) | [530W](530-procedures.png) |
| Transition selection | [430W](430-transition.png) | [530W](530-transition.png) |
| Aberdeen VOR 31 DME arc | [430W](430-arc.png) | [530W](530-arc.png) |
| Burlington RNAV 11 LP | [430W](430-lp.png) | [530W](530-lp.png) |
| Approach preview | [430W](430-approach.png) | [530W](530-approach.png) |
| Configurable VLOC window | — | [530W](530-configurable.png) |
