# Waypoint GNS Trainer notices

## Training only · Not for navigation

Waypoint GNS Trainer is for ground-based education and practice only. **Never rely on it for a real flight.** This includes preflight planning, dispatch, navigation, flying or validating instrument procedures, determining minimums, avoiding terrain or obstacles, and traffic separation.

This software is neither certified avionics nor an FAA-approved aviation training device. Practice in this app alone does not count toward required flight time, training, instrument currency or certification. It cannot replace qualified instruction, the aircraft flight manual and supplements, current equipment documentation, official charts, NOTAMs or a preflight briefing.

The trainer approximates the controls, displays and behavior of particular installations. Approach activation, leg sequencing, holds, missed approaches, course switching, vertical guidance and alerts may differ from actual equipment. Data may be simulated, delayed, incomplete, expired or incorrect, even when marked in cycle. An absent warning does not indicate safe clearance. The pilot in command remains responsible for all real-world flight decisions.

## Independence and trademarks

Waypoint GNS Trainer is an independent, unofficial project. Neither the project nor its contributors are affiliated with Garmin in connection with this trainer. Garmin has not developed, sponsored, endorsed, approved, certified or provided support for this software. It is separate from Garmin's own trainers.

Garmin® is a registered trademark and GNS™ is a trademark of Garmin Ltd. or its subsidiaries. References to the GNS 430W and GNS 530W, including labels on the simulated panels, identify the equipment being studied. All other trademarks and product names belong to their respective owners. The project claims no rights in third-party marks. The software license grants no permission to use those marks or imply endorsement.

The FAA, USGS, Laminar Research and traffic providers do not sponsor or endorse this project. Use of public data, references or third-party services does not imply approval or a partnership. This package does not include Garmin firmware, proprietary navigation databases, third-party simulator binaries, pilot guide PDFs or cockpit recordings.

## Warranty and liability

Use the trainer at your own risk. The authors and contributors provide the software and simulated outputs as is, without warranties of accuracy, completeness, availability, currency or fitness for flight. To the extent permitted by applicable law, the authors and copyright holders disclaim liability for claims, injury, loss or damage arising from use of or reliance on the trainer, its data or its outputs.

The [MIT license](LICENSE) governs the original project code, including its warranty disclaimer and limitation of liability. These safety notices describe the limits of the simulation and add no restrictions to the MIT license.

## Data and references

- Static map detail is made with [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/).
- The trainer processes [FAA aeronautical products](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/) and FAA airspace data. It selects, simplifies, crops, reprojects and otherwise changes source data. The resulting maps and procedures are unofficial and can omit critical information.
- Elevation is derived locally from USGS [GMTED2010](https://www.usgs.gov/coastal-changes-and-impacts/gmted2010) and [3DEP](https://www.usgs.gov/3d-elevation-program). Dates and geographic coverage differ by layer.
- Optional traffic services have separate terms. The [adsb.lol](https://www.adsb.lol/) feed and live traffic screenshots in the documentation use [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). FlightRadar24 and FlightAware require separate API access. No live feed, token or account is bundled.
- Third-party names, marks, materials and data remain subject to their own terms. Links to references do not grant redistribution rights.

## Software

The desktop build includes Python and third-party libraries. See the bundled THIRD-PARTY.txt for versions and license files collected at build time. The Docker image keeps package metadata and system notices in its Python environment and /usr/share/doc. The source tree lists runtime and development dependencies separately. Review native dependency and data terms before redistributing any binary or cached data.

The packaging directory includes the upstream [Tcl](https://github.com/tcltk/tcl/blob/core-9-0-4/license.terms) and [Tk](https://github.com/tcltk/tk/blob/core-9-0-4/license.terms) notices for Python installations that omit them. Desktop builds use the [PyInstaller bootloader exception](https://pyinstaller.org/en/stable/license.html).
