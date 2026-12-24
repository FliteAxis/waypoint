# Receiver messages and recovery

[Open trainer](http://127.0.0.1:8430/) · [Control sequences](../../README.md#practice-receiver-messages) · [Test script](../../message-test.mjs) · [All screenshots](README.md)

The images show the browser trainer in Chrome. Each pair comes from the same exercise on the two models. All traffic and equipment failures shown here are simulated. For practice only.

## Inbound on KUGN ILS 23

With the localizer frequency still in standby and GPS selected, MSG shows both reminders. The 430W uses the full page. The 530W opens a window over the map.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W Inbound on KUGN ILS 23](messages/430-ils-prompts.png)](messages/430-ils-prompts.png) | [![530W Inbound on KUGN ILS 23](messages/530-ils-prompts.png)](messages/530-ils-prompts.png) |

## Nearest airspace

The DuPage example shows the time to the boundary and vertical limits. The local data lacks a controlling agency here. Frequencies opens an associated airport list.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W Nearest airspace](messages/430-airspace-detail.png)](messages/430-airspace-detail.png) | [![530W Nearest airspace](messages/530-airspace-detail.png)](messages/530-airspace-detail.png) |

## A missing waypoint after a database change

The test removes a fix from the available identifiers. The plan stays in its original slot. The missing leg has no invented course or distance.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W A missing waypoint after a database change](messages/430-locked-fix.png)](messages/430-locked-fix.png) | [![530W A missing waypoint after a database change](messages/530-locked-fix.png)](messages/530-locked-fix.png) |

## MSG interrupts flight plan editing

Two failures are active. Pressing MSG again returns to the selected FPL row.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W MSG interrupts flight plan editing](messages/430-messages.png)](messages/430-messages.png) | [![530W MSG interrupts flight plan editing](messages/530-messages.png)](messages/530-messages.png) |

## ADS-B transmitter failure

The receiver still shows traffic. The simulated output status identifies the transmitter failure.

| GNS 430W | GNS 530W |
| --- | --- |
| [![430W ADS-B transmitter failure](messages/430-adsb-output.png)](messages/430-adsb-output.png) | [![530W ADS-B transmitter failure](messages/530-adsb-output.png)](messages/530-adsb-output.png) |
