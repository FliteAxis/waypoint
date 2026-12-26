# Waypoint GNS Trainer

Inspired by Garmin’s [400W/500W Series Trainer – WAAS](https://www8.garmin.com/support/download_details.jsp?id=3531), Waypoint is a modern interpretation of the original Windows trainer. Practice loading an approach, following the glidepath and flying the missed approach on a GNS 430W or 530W in your browser.

[Open Waypoint](https://waypoint.fliteaxis.app/) · [Download Garmin’s original 2007 trainer (Windows .exe, 190.55 MB)](https://download.garmin.com/software/400W_500WSeriesTrainer-WAAS_300.exe)

**Training only · Not for navigation.** Use Waypoint only on the ground. Never use this simulation for real-world flight planning, navigation, procedure verification, terrain avoidance or traffic separation. Waypoint is not an FAA-approved training device and provides no training or currency credit.

Waypoint is an independent, unofficial project. It is not affiliated with, sponsored by, endorsed by or supported by Garmin. Garmin® and GNS™ are trademarks of Garmin Ltd. or its subsidiaries. See the [safety, trademark and liability notices](NOTICES.md) and the [coverage guide](COVERAGE.md) for simulation limits and known differences.

[Interactive checklist](http://127.0.0.1:8430/walkthrough.html) · [Manual walkthrough and verification status](MANUAL.md) · [Cockpit video comparison](VIDEO.md) · [Receiver screenshots](screenshots/receiver/README.md)

| 430W · ILS | 530W · LPV |
| --- | --- |
| ![430W and external CDI on final](screenshots/receiver/430-ils-captured.png) | ![530W and external CDI tracking the glidepath](screenshots/receiver/530-gp-captured.png) |

## Web edition

[Safety](https://waypoint.fliteaxis.app/safety.html) · [Legal](https://waypoint.fliteaxis.app/legal.html)

The [static web build](DISTRIBUTION.md#github-pages) runs on GitHub Pages at a dedicated host or under a path such as `/waypoint/`. It includes a snapshot of FAA and USGS data, simulated traffic and both receivers. The **Control guide** opens in a new tab so you can refer to it during practice. Both the footer and guide link directly to Garmin’s [430W manual](https://static.garmin.com/pumac/190-00356-00_K.pdf) or [530W manual](https://static.garmin.com/pumac/190-00357-00_K.pdf) for the selected model. The footer also links to separate **Safety** and **Legal** pages. Each opens in a new tab so you can keep your session. Use a local installation for live traffic, API keys and on-demand terrain downloads.

## Install or run with Docker

Clone the repository or download the [source ZIP](https://github.com/FliteAxis/waypoint/archive/refs/heads/main.zip) and extract it. To run without Docker, follow [Run from source](#run-from-source).

**Docker Compose** builds the container locally. With Git and Docker Compose installed, run

```sh
git clone https://github.com/FliteAxis/waypoint.git
cd waypoint
docker compose up --build -d
```

If you downloaded the ZIP, run just the last command in the extracted directory. Open <http://127.0.0.1:8430/>. Stop with `docker compose down`. The named volume keeps downloaded data for the next start. See [Docker setup](DISTRIBUTION.md#docker) for logs and storage details.

Local installations need an internet connection for the first FAA and USGS import. Allow several hundred MB of downloads and about 2 GB of free disk space. Run only one copy on port 8430. Check the layer dates inside the trainer. See [installation, build instructions and release checklist](DISTRIBUTION.md) and [data and software notices](NOTICES.md).

Cloudflare Web Analytics runs only on the [hosted trainer](https://waypoint.fliteaxis.app/). Docker, desktop and source installations omit the beacon.

### Desktop previews

**Windows x64 preview** — Run the MSI, then open **Waypoint GNS Trainer** from Start. The installer is unsigned. Keep the launcher running while you practice.

**Mac preview on Apple silicon** — Open the DMG, drag Waypoint GNS Trainer into Applications, and launch it. Keep the launcher open while using the browser. This local build has an ad hoc signature and has not been notarized by Apple.

## License and contributions

The original trainer code is available under the [MIT license](LICENSE). Third-party materials, including data and product names, retain their own terms. Waypoint is not affiliated with Garmin. See [notices](NOTICES.md), [contributing](CONTRIBUTING.md), and [security reporting](SECURITY.md).

## Run from source

With uv, curl and Node installed, run these commands in the project directory.

```sh
uv venv --python 3.13
uv pip install -r requirements.txt
npm ci
npm start
```

Open <http://127.0.0.1:8430/>. Stop with Control-C.

The server uses Python. Node dependencies are development tools. Allow the initial FAA and terrain imports to finish before testing. With the server running and Google Chrome installed, run `npm test` in a second terminal for the flight, panel, receiver, FPL, terrain, traffic and manual walkthrough tests. Use `npm run test:manual` to check the guide index and run the additional receiver sequences. The panel suite clicks the physical ring positions on both models, checks the pixels in each group strip and tests the push switches, drag, wheel, transfer keys and long presses. Set `CAPTURE` to an existing directory when running `npm test` to save screenshots.

## Walk through the manuals

Use **Control guide → Open the page-by-page manual checklist** to open the checklist in a new tab. Pick a receiver, chapter and printed page. Front matter is available under Front 1 through Front 10. Use the Garmin link to open the source page, compare the controls and record Match, Mismatch or Skipped. Notes, marks and counts are separate for the two receivers and stay in this browser. Export results downloads a JSON file containing your notes and decisions. Clear site data only after saving a copy.

The checklist can also be opened directly from [public/walkthrough.html](public/walkthrough.html) with its adjacent CSS and JS files. File mode and the local server use separate browser storage. The guide links need internet access. After editing the topic rows in [MANUAL.md](MANUAL.md), run `npm run walkthrough` to regenerate the offline index. The manual test checks that the page ranges, totals and checklist remain in sync.

[Compare the 430W and 530W side by side](screenshots/receiver/systems.md). The [systems tests](systems-test.mjs) use a fresh browser profile per model. They check the local procedure data, simulate flights and exercise the controls. To capture just those views, set `CAPTURE` to a directory and run `node systems-test.mjs` while the local server is running.

## Practice receiver messages

Compare the [two MSG displays and recovery exercises](screenshots/receiver/messages.md). In the trainer, MSG flashes above the key for an unread message. Reduced motion keeps it steady. Press MSG to read, turn the right knob to scroll, and press MSG again to return to the interrupted page or entry. MENU → Clear messages removes the review history while retaining active equipment faults.

Open **Signals → Equipment faults**. From the first row of Signals, turn the large right ring clockwise to **Equipment faults** and press ENT. Select a group, then a condition. Use the same row to restore it or select **Restore equipment** at the bottom of the group list. Reset and a power cycle clear the equipment exercises. The trainer uses synthetic conditions and has no access to an aircraft or its radios.

| Exercise | What to look for |
| --- | --- |
| Activate KUGN ILS 23 with VECTORS and leave 110.70 in standby | Run inbound. Within three NM of the FAF, check MSG for separate frequency and CDI reminders. Return, transfer the channel and select VLOC if still on GPS. The automatic steering exercise can pause if the source is wrong. |
| Radios and indicators | Once both ILS needles are visible, compare Glideslope link, VLOC link and GAD 42 interface one at a time. The first leaves the localizer. The last flags both needles while the navigator still computes guidance. |
| Traffic and ADS-B | Select simulated traffic first. Compare Alerting unavailable, Lost connection and TCAD altitude. Try Transmitter, then open AUX → ADS-B Status. The exercise simulates the status only. It sends no ADS-B transmissions. |
| Maps and terrain | Compare missing map land data, missing obstacle symbols and an unusable terrain grid. Configuration conflict leaves a proximity display without projected alerts. |
| External inputs | Try ARINC 429 #1 with External OBS. After more than five seconds the course input stops changing. RS-232 inputs time out after more than ten seconds. These timers keep running while the aircraft is paused. |
| Display and power | Compare a dimmed backlight with a failed main processor. For a processor fault, reopen Signals from outside the bezel to restore the equipment. |
| Crossfill | Select a failure and try initiating a transfer. The trainer rejects the transfer before writing to the other unit’s local mailbox. |
| Signals → Remote switches | Stick COM, VLOC or NRST. Select its remote switch once to release it and again to operate it. |
| Virtual cards | Switch the receiver off, insert faulty NavData and switch it on. Verify the restricted startup. Repeat with good NavData. The local FAA files stay intact. |

When a saved identifier disappears from the loaded database, FPL retains the slot and displays LOCKD. Select the stored plan, press ENT to review, highlight LOCKD and press ENT to enter a replacement. Confirm with ENT. Check the route before activating. Movement alerts compare common identifiers with locally stored positions from an earlier cycle. The first use establishes the baseline.

## Virtual cards and connected equipment

- **Import a plan.** Click either card slot. Switch the unit off and insert the sample FPL card or select local `.fpl` files. Switch on and press ENT through the startup checks. On Flight Plan Transfer, use the right rings to select the file and destination, then press ENT through the confirmation. Review the saved plan in FPL. Reinstall Terrain with power off before running a flight. Removing NavData under power starts a 30-second restart. ENT restarts early.
- **Import limits.** The trainer accepts a subset of Garmin flight plan XML with one route per file, up to 19 files and 512 KiB each. Parsing stays in the browser. DTDs, invalid coordinates and unresolved fixes fail the import. Check for a renamed user waypoint, an existing slot or truncation after 100 route points. The trainer matches published fixes to its local index and does not read proprietary card images.
- **Crossfill.** Manual mode can copy one stored plan or one user waypoint. For an alternate installation select GTN in Signals → GTN exercise, then open AUX → Flight Planning → Manual GTN Crossfill. Enable Link and press ENT. Initiate Transfer? copies user waypoints to the simulated peer. In Signals → GTN exercise choose a route and leg to receive. Editing the route locally disengages the link. No avionics hardware is connected.
- **Satellite and switch faults.** Try Signals → Inject satellite fault and check the patterned bar on SAT. FDE route exercise samples synthetic geometry along the route. Signals → Key and traffic faults lets you simulate a stuck key or a traffic failure. Review MSG, cycle the affected key and check the new message.
- **Course selector.** Press OBS on the sample route for the on-screen course entry. Turn the OBS knob in Instruments to connect the external selector, or choose Signals → External OBS and use the CRS controls. Wind input populates the optional map arrow without changing aircraft movement.

## Practice

- Startup runs when you open or refresh Waypoint. Wait for Database Confirmation to check the effective and expiration dates, then press ENT for the panel test. Use the CDI in **Instruments** to check for half-left and half-up deflection, TO and both flags out of view. Turn the large right knob counterclockwise from OK to set fuel capacity, fuel on board and flow or open Checklists. ENT on OK starts a brief simulated acquisition and opens Map.
- Start paused between Aurora and Chicago Executive, continuing to Waukegan. Select Run and increase the time multiplier to see automatic sequencing. Flight settings can reposition the simulated aircraft at a named waypoint or change speed and track.
- Press Direct-To, type KMDW, press ENT twice and inspect the new leg. Direct-To → MENU → Cancel Direct-To NAV? → ENT resumes the closest continuous leg of the saved route. Use the right knob or arrow keys to move through lists.
- To practice without typing, press Direct-To and turn the small right ring clockwise one click for K. Turn the large right ring one click to the right to move to the next letter. Use the small ring to change that letter. The suggested identifier updates after each click. Verify the identifier and facility before pressing ENT to review, then ENT to activate. Try the [Portland walkthrough on both units](XPLANE.md).
- FPL opens the active plan. Press the right knob (or /) to enable the cursor. Move it with the outer ring (← or →). With no procedure loaded, turn the inner ring (↑) to insert before the highlighted row. Type an identifier and press ENT twice. CLR opens a removal prompt. Turn the inner ring for Yes or No and confirm with ENT.
- On FPL the magenta line connects the active fixes. Moving the green cursor leaves the active leg unchanged. Highlight KUGN on the initial plan and press MENU → Activate Leg? → ENT. Check the two fixes in the Fly Leg window. ENT activates the leg and CLR returns to the plan. Pressing Direct-To twice on the highlighted waypoint opens the same window. Pressing it once followed by ENT sets a direct course from the current position.
- To customize the columns, select FPL → MENU → Change Fields? → ENT. Turn the large right ring to choose a column, open the list with the small ring and press ENT on the field you want. Push the right knob to finish. The 430W starts with desired track and leg distance. The 530W adds cumulative distance. The first blank row after the route is the insertion field. The remaining underlines fill the unused rows.
- Save the enroute portion with FPL → MENU → Copy Flight Plan? → ENT. Check the target slot, select Yes? and press ENT again. The trainer asks separately before overwriting a plan. From FPL with the cursor off, turn the inner ring for the catalog. Push the right knob, highlight a plan and press ENT to **review or edit** the stored copy. To navigate the saved route, highlight it in the catalog and use **MENU → Activate Flight Plan? → ENT**. This replaces the active plan and starts navigation to the first fix.
- To build a stored plan, use Catalog → MENU → Create New FPL? → ENT. Turn the small right ring or type to insert before the highlighted fix, then press ENT. Use the blank last row to append. ENT on a populated row starts a replacement. CLR on a fix opens a removal prompt. Move up from the first row to edit the comment. Push the right knob to return to the catalog. Accepted changes are saved locally. An empty new plan is discarded.
- Both models reserve 00 for active navigation and store plans 01–19, up to 100 identifiers per route. Routes saved by older versions beyond slot 19 remain accessible. Adding a plan requires an available slot. Reset keeps saved routes. See the [400W catalog](https://static.garmin.com/pumac/190-00356-00_K.pdf#page=77) and [500W catalog](https://static.garmin.com/pumac/190-00357-00_K.pdf#page=75).
- Hold CLR to see Default NAV. The right outer ring selects NAV, WPT, AUX and NRST. The inner ring selects a page within the group. The filled square marks the current page. Groups, pages and menus stop at the first and last items. Reverse the knob to go back.
- Try the FAA sectional near Chicago. Zoom in for readable features. Gray or black margins indicate missing coverage. Disable the overlay for the vector view.

## Bezel and page controls

These page orders follow the Takeoff Tour in the Garmin [400W pilot guide](https://static.garmin.com/pumac/190-00356-00_K.pdf#page=20) and [500W pilot guide](https://static.garmin.com/pumac/190-00357-00_K.pdf#page=20) with no optional external displays. The 430W bottom row has CDI, OBS, MSG, FPL and PROC. The 530W adds VNAV between FPL and PROC. Press the same dedicated key again to return to the previous main page.

| Group | Pages in clockwise order |
| --- | --- |
| 430W NAV | Default NAV, Map, Terrain, NAVCOM, Position, Satellite Status, VNAV |
| 530W NAV | Default NAV, Map, Terrain, NAVCOM, Satellite Status |
| WPT | Airport Location, Runway, Frequency, Approach, Arrival, Departure, Intersection, NDB, VOR, User Waypoint |
| AUX | Flight Planning, Utility, Setup 1, Setup 2 |
| NRST | Airport, Intersection, NDB, VOR, User Waypoint, Center, Flight Service, Airspace |
| FPL | Active Flight Plan, Flight Plan Catalog, Flight Plan Transfer with an FPL card installed |

- Click either edge of a ring, scroll on it, or drag up or down. The center pushes independently. Left and right arrows turn the large right knob, up and down turn the small right knob and / pushes it. When the cursor is on, use the large knob to move between fields and the small one to pick a value. Enter confirms and Escape clears.
- On Map push the right knob to move the pointer. Turn the outer ring horizontally and inner vertically. ENT on a highlighted fix opens its waypoint page. CLR returns to the pointer. Push the knob again to recenter. Use MENU to change the displayed fields. The 530W starts with a full-width Map. On Default NAV, MENU → Change Fields lets you edit each corner or the six fields on the 430W.
- Push the left center to switch the tuning cursor between COM and VLOC. The outer ring tunes whole MHz and the inner ring fractions. The cursor reverts to COM after 30 seconds without radio input. Press a transfer key to swap. Hold C for two seconds to select 121.500. Press the C or V volume control for squelch override or identification. Drag C down to its stop to switch off and up to turn on. The browser synthesizes static and the Morse identifier of a nearby simulated VOR or localizer after a knob press.
- NAVCOM initially lists the destination. Push the right knob, turn the inner knob to choose another flight plan airport, and press ENT. Highlight a frequency with the outer ring. ENT tunes standby. WPT frequencies and the highlighted COM or VOR frequencies in NRST also tune standby.
- From NRST, highlight an airport identifier and press ENT. Push the right knob to hide the cursor, then turn the inner ring to inspect runways or frequencies. Press CLR to return to the airport list. You can also push the knob to bring back **Done?** and press ENT. The trainer restores the same airport when it remains in the list.
- On a WPT airport page, MENU offers **Select Next FPL Apt?** and **Select Destination Apt?**. On Runway use RNG to adjust the diagram independently of the moving map. The white end labels identify the selected runway. Turn the small right ring on the runway field to open the list, then turn it to preview a different runway. ENT accepts and CLR restores your previous selection.
- In WPT push the right knob at the identifier, type an airport ID and press ENT. Turn the inner ring with the cursor off to reach Airport Approach, Arrival or Departure. Push the knob and turn the outer ring to highlight the procedure. Turn the inner ring to open its list and turn again to choose. ENT accepts and advances to the next field. For arrivals choose the transition before the runway. Departures use the opposite order.
- On Airport Approach, MENU → Select Approach Chnl? searches the imported procedures at the selected airport. At KUGN try 81812 for W05A, then choose JETRU. Use the small right ring to change each digit and the large ring to move between digits. See the [FAA cycle 2612 training example](https://aeronav.faa.gov/d-tpp/2612/05324R5.PDF).
- Use MENU → Load into Active FPL? to keep flying the current leg or choose Load and Activate? for an immediate approach. In FPL highlight the procedure heading and press ENT to review it. CLR returns to the row. CLR on the heading starts removal.
- On User Waypoint, enter an unused identifier and press ENT to open a draft. Turn the outer ring to REF WPT, RAD, DIS or POSITION. CLR on REF WPT selects P.POS. Turn the inner ring to change a digit, then use the outer ring to advance. The keyboard accepts signed decimal degrees. Press ENT to accept each field. Select Create? or Modify? and press ENT to save. Push the knob to exit. The second reference is temporary. Grid display modes switch to degrees and minutes for coordinate edits.
- On Map, push the right knob and press ENT to mark the present position. Review the four-digit name and accept Create? with ENT. Turn the rings to move the pointer before marking another location. Use Direct-To at an empty pointer location to navigate to +MAP.
- On either frequency page try KPWK → Clearance → Info? to read the tower-closed restriction. ENT returns to the list. Move the cursor to 124.700 and press ENT to load standby. At KABR try NRST → FSS, then move from TX to RX with the outer ring. The second frequency goes to VLOC.
- Map → MENU → Setup Map? opens the layer groups. Open a group, move to a field and turn the inner ring to preview options. ENT accepts, CLR cancels. On the 530W the nine Default NAV scales are independent of Map zoom.
- Open AUX → Utility → Checklists → MENU to create or edit a checklist. Push the right knob to leave Scheduler. CLR on a saved reminder starts deletion.
- On the 430W, Display, Nearest Airport Criteria and COM Configuration are in Setup 2. On the 530W they are in Setup 1. The 530W Setup 2 holds SBAS Selection. Set up to 15 COM presets and try Signals → Remote COM recall to cycle through occupied slots.
- Choose FPL → MENU → Closest Point of FPL? and enter OBK on the sample route. On the 430W accept the waypoint confirmation. Review bearing and distance from OBK to the route. Load? inserts a new user fix on the KPWK to KUGN leg. The first available name starts at OBK01.
- VNAV computes an advisory descent profile to a route waypoint. Edit target altitude, MSL or height above an airport, offset and direction, reference waypoint, and descent rate. The advisory is inhibited for low speed, VLOC, suspended sequencing, vectors, after the FAF and during the missed approach. It does not control the trainer's auto altitude. AUX → Setup 1 → CDI / Alarms controls VNAV messages. For a numeric field, turn the small right ring to adjust a digit, the large ring to move between digits and press ENT to commit. CLR cancels the edit. One minute before descent the trainer locks the angle. Within 500 feet of target altitude the VSR field on Map and Default NAV blanks. Course reversal distances remain approximate.
- For Fuel Planning or Trip Planning choose FPL 00 for the active plan or turn the inner ring to select a stored plan. Select Cum or one leg. Trip departure uses HHMM and YYYYMMDD in the selected time zone. Use MENU → Change Fields? to customize the fuel readouts.
- Use Crossfill → Method → Auto to send active enroute, supported approach and VNAV changes to an open tab of the other model on the same origin. Auto sends the current route immediately and resets to Manual when you switch models. Receiving a usable route replaces the simulated active plan and pauses that tab. Manual transfers use local browser storage.
- For units, open AUX → Setup 1 → Units / Mag Var on the 430W or Units / Position on the 530W. Flight Planning and VNAV convert stored quantities when you change units. The kilogram and pound fuel settings use nominal densities of 6 lb per US gallon for avgas and 6.7 for Jet A. In Date / Time turn the inner ring to set the offset sign and the outer ring to select each digit. Keyboard input accepts signed minutes.
- In Utility → RAIM Prediction use CLR then ENT for present position, accept the date and time and press ENT on Compute RAIM? The result uses synthetic satellites. Never use it to determine real availability.
- NRST → Airspace lists up to nine qualifying Class B, C, D and special-use sectors. Start at SHLTZ at 4,500 ft for R-6903. The simulation projects a straight track at the current speed and altitude for ten minutes. Enable individual messages in 430W Airspace Alarms or 530W CDI / Alarms. The associated airport frequencies may differ from those of the controlling agency.

## Traffic on either unit

The **Traffic** button below the panel adds a simulated GDL 88 interface. Select **Off** to remove it. Reset or a reload also disconnects it. With the option enabled, NAV has a Traffic page between Map and Terrain, and AUX adds ADS-B Status after Setup 2. Reference illustrations and controls appear in [Garmin’s 400W / 500W addendum, Part Seven, pp. 75–82](https://static.garmin.com/pumac/190-00356-30_M.pdf#page=81).

## Practice an encounter offline

1. From Reset select **Traffic → Simulated aircraft → Crossing from the right → Show simulated traffic**. The trainer starts paused at the current position. Other choices include head-on, overtaking, climbing through your altitude and local traffic without a scripted close pass.
2. Turn the small right knob counterclockwise one click to Map. Press **Run**. Holding the original track, speed and altitude produces an advisory before the close pass around 48 simulated seconds. The other aircraft follows its own course. A turn or altitude change can change the outcome.
3. At the alert, **CLR** keeps your previous page and **ENT** opens Traffic. Select **Restart encounter** to reset nearby aircraft around the present position. On Traffic, the advisory appears directly on the scope. During an active approach, a terrain alert or speeds below 30 kt the traffic pop-up is suppressed. GPS loss and dead reckoning also remove the traffic display.
4. Use **RNG** for 1, 2, 6, 12, 24 or 40 NM. Push the right knob and use the inner ring to change **NRM**, **ABV**, **BLW** or **UNR**. Use the outer ring to highlight the ADS field, turn the inner ring and press ENT to confirm the change. In standby use **MENU → Self Test? → ENT**. Returning to operation selects 6 NM.

Relative altitudes are hundreds of feet. Open diamonds indicate other traffic, solid diamonds indicate proximity and a yellow circle indicates a simulated traffic advisory. Short vectors indicate ground track. Arrows show climbs and descents of at least 500 ft/min. The trainer displays up to eight aircraft after filtering, with priority for advisories. The exercise model projects the closest horizontal approach over 30 seconds and checks for 0.45 NM or less horizontally and 500 feet or less vertically at that time. These are trainer settings. No resolution advisories, audio callouts or collision avoidance guidance are provided.

**Map → MENU → Setup Map → Traffic** controls the overlay, symbol range and altitude label range. Use the map pointer to inspect a symbol. With the sidebar on, **Change Fields?** offers a 6 NM TRFC thumbnail in the top three 430W slots or all four 530W slots. The 530W also offers **AUX → Setup 1 → Data Field Configuration → Traffic** below VLOC. The ADS-B Status page’s anonymous mode and altitude reporting switches are simulated. Nothing is transmitted to an aircraft or transponder.

### Keyless live ADS-B

Select **Traffic → Live ADS-B → Connect and show traffic**. Try 24 NM near Chicago. **ADS INC** flags an incomplete traffic picture. Use RNG to bring more distant reports into view. The trainer shows the snapshot age, range counts and remaining requests when the provider supplies that count.

The local server sends the simulated latitude and longitude rounded to the nearest 0.1° to [adsb.lol](https://www.adsb.lol/) for a 50 NM search. The feed supplies public aircraft reports under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). No account, API key or device location permission is needed. The provider sees the requesting network’s IP address. The local server limits requests to a fixed host and numeric coordinates, checks the browser origin and briefly caches the most recent response in memory. It passes motion and altitude fields to the browser and discards identifiers.

The [keyless allowance](https://www.adsb.lol/docs/open-data/api) is 500 requests per day per IP. Live mode sets the trainer to 1× and requests a snapshot on connection. Automatic requests run about every 15 seconds while visible, running and receiving traffic. Pausing stops polling. Use **Refresh** when available for a new snapshot. The server honors the provider’s quota backoff. Leaving live mode restores the previous speed setting.

### Flightradar24 and FlightAware

On either unit, choose **Traffic** in the trainer bar, select a provider, paste the key into the masked field and click **Fetch one snapshot**. Use an API credential only. The **Get API access** link opens that provider’s site.

- **Flightradar24** uses a [production API token](https://fr24api.flightradar24.com/docs/authentication). [API access is separate from app subscriptions](https://support.fr24.com/support/solutions/articles/3000122673-do-any-flightradar24-subscriptions-include-api-access-). Each request asks for up to 20 positions from the Light endpoint. Slow or stationary reports and estimated positions are excluded.
- **FlightAware** uses an [AeroAPI key](https://www.flightaware.com/commercial/aeroapi/) with flight search access. The trainer reads only the first page of airborne flights. It converts reported altitude from hundreds of feet and leaves out vertical speed when only a trend is available.

**Requests can cost money.** Manual mode takes one snapshot. Use **RNG** on Traffic to change the search range for the next request, then **Fetch once** to request another snapshot. The search includes a margin for rounding the simulated position. **Limited results** indicates a result cap or additional pages. The nearest aircraft may be missing.

For automatic updates, explicitly select 10 or 40 total requests. The first request counts even if paused. Subsequent requests run about every 15 seconds at 1× while the trainer is running, the tab is visible, Traffic settings are closed and the receiver is operating. An error stops automatic updates. A new session starts only when you submit Traffic settings again. The limit counts requests, not provider fees or credits.

The tab holds the key in memory. The browser sends it in a POST body to the loopback server. The server passes it in the selected provider’s HTTPS authorization header, discards identifiers and does not save keys or cache paid results. **Disconnect**, changing to another source, Reset or reloading the page clears the active key. Disconnect stops further requests. An already submitted request can still count toward usage.

### Limits of all live feeds

Live positions advance on the wall clock using reported track and speed and expire after 30 seconds, even while the trainer is paused. Live mode never silently substitutes synthetic traffic. Barometric altitudes are compared with the trainer’s simulated altitude. Coverage, altitude references and timing can differ substantially. Live reports do not trigger simulated conflict alerts. Use only for familiarization, never for navigation or traffic avoidance.

## Explore terrain on either unit

1. Open **Flight settings → Use Aspen terrain preset → Apply and show Terrain**. This pauses the trainer over KASE at 11,200 ft with manual steering and a 10 NM range. The existing flight plan remains available. For another location, enter the waypoint in Flight settings and turn the small right knob clockwise once from Map.
2. Use **RNG** for 1, 2, 5, 10, 25, 50 or 100 NM. The range is independent of Map. The display rotates with simulated ground track. Use **MENU → View 120°? → ENT** for the forward sector and the same menu to restore 360°. A short **CLR** toggles airports, navaids and the active route. Compare the [430W](screenshots/receiver/430-sector.png) and [530W](screenshots/receiver/530-aspen.png) views.
3. For a simulated alert, select the Aspen preset again and change altitude to 8,100 ft and manual track to 120° before applying. With alerts enabled, turn the small right knob one step back to Map and press **Run**. At the alert, **ENT** opens Terrain and **CLR** keeps the current page. **MENU → Inhibit Terrain?** on Terrain suppresses alerts while keeping the display. This setting persists. Use **Enable Terrain?** to restore it.
4. Select the trainer’s **FAA data** button for installed grid dates. Choose the aircraft, a flight plan area or a neighboring area under **Detail area**. Use **Download detail** when offered. The selection identifies a one-degree grid. Installed grids are available offline on this computer and appear without a reload.

Controls follow the [400W guide, pp. 42–43](https://static.garmin.com/pumac/190-00356-00_K.pdf#page=52) and [500W guide, pp. 44–48](https://static.garmin.com/pumac/190-00357-00_K.pdf#page=54). On this trainer, red marks cells at or above 100 ft below the simulated aircraft, yellow extends to 1,000 ft below, and hatching marks missing samples. The display declutters US obstacles of at least 200 ft AGL at 10 NM and closer. The simulated look-ahead projects the present track and vertical speed for up to a minute. It does not anticipate turns or reproduce Garmin’s alert algorithms. Terrain cells can give false alerts or miss hazards. Never use these indications for flight.

## Fly an RNAV training scenario

1. Reset. Press PROC → ENT. The last airport in the plan is KUGN. To use a different destination, select an airport in FPL before pressing PROC or first use Direct-To.
2. Highlight RNAV 05 and press ENT. Advance one click from VECTORS to JETRU on the inner right knob (or ↑) and press ENT. The preview shows the approach in magenta and the missed fixes with a dashed line. It is schematic and omits climb geometry.
3. Press ENT on Load? to keep navigating the current leg. Review the procedure in FPL. Press PROC, advance to Activate Approach? and press ENT. Alternatively choose Activate? in the preview. With a named transition, this opens Active Flight Plan with the first approach fix active. Press FPL once to return to navigation.
4. Select 30× and Run. The trainer flies JETRU, FOVOJ, BILCO, HIGEK and RW05. Hold CLR to see the lateral deviation indicator. At the runway the exercise pauses with SUSP. Press OBS and Run to practice the modeled climb, leg to LIRIC and repeating hold. SUSP returns during the hold. Press OBS to exit at the next fix crossing. With no subsequent leg, the trainer pauses there. PROC → Remove Approach restores the previous flight plan.
5. For vectors, choose Activate Vectors-To-Final from PROC after loading. The FAF becomes the active fix. Automatic steering flies a simulated intercept four miles outside it. Manual track leaves the intercept to you.

To practice a different leg, open FPL, push the right knob, highlight a fix and select MENU → Activate Leg? → ENT. Check the inbound leg and press ENT again. To practice a direct course from the present position, highlight the fix and press Direct-To then ENT. Subsequent fixes and the missed approach stay in the sequence.

These steps exercise the browser model only. Trainer pauses, simulated steering and altitude interpolation are teaching aids. They do not represent aircraft operation, minimums or clearances.

## ILS, LPV and missed approach exercises

Both panels use the same flight. Reset before each exercise. After PROC → ENT, use ↑ and ↓ or the right inner knob to choose the approach and transition. Confirm each choice with ENT. Load for review or select Activate on the preview. Run at 30× for transit, slowing to 1× on final.

| KUGN exercise | Transition | What to practice |
| --- | --- | --- |
| RNAV 05 LPV | FOVOJ HILPT | Entry sector, course reversal, glidepath capture, missed to LIRIC |
| RNAV 05 LPV | JETRU | Straight transition without a reversal |
| ILS 23 | OBK PT | Localizer transfer, 45°/180° reversal at WAUKE, source change, glideslope, missed back to WAUKE |

For ILS the trainer puts the selected localizer in standby unless already active. Transfer with V ↕. The automatic switch begins on an inbound intercept within 1.2 NM laterally and 2–15 NM outside the FAF. In this exercise the external needle transitions over three simulated seconds. Look for white VLOC above the CDI key. Default NAV still monitors GPS and can show LNAV while the external indicator tracks the localizer. A manual source selection overrides automatic switching for this activation. Automatic steering pauses near the FAF on an incorrect source.

Compare AUX → CDI / Alarms → ILS CDI → Manual with Auto. For Manual the simulated source reminder occurs at 2 NM. A wrong frequency can trigger a separate message within 3 NM. The King installation exercise inhibits automatic transfer. See the [video and manual comparison](VIDEO.md#source-switching-and-capture) for the modeled limits.

The companion CDI has a rotating course card, white needles, a source lamp and separate NAV and GS flags. Drag the OBS knob, scroll over it, click either side or focus it and use the arrow keys. The first turn connects the external selector. The card and CRS readout follow the HDG reference in AUX, including User Mag. On an ILS, the course card turns independently of localizer deflection. The vertical bar indicates lateral deviation. The horizontal bar shows the vertical path relative to the aircraft. In the trainer **GP ARMED** or **GS ARMED** means the altitude follower is waiting to intercept. **CAPTURED** means it is tracking. **RAW** means the needle is available without automatic tracking. **BELOW** means the path lies below the aircraft. The trainer will not dive to recover it. These messages belong to the companion exercise.

Instruments opens by default and can be hidden. The heading indicator shows airplane heading and the selected heading bug. Use HDG and the heading buttons to steer, or NAV to follow the active leg. Use the ±100 buttons to set vertical speed in ft/min. ALT HOLD holds the current altitude. PATH reselects automatic vertical guidance. Set DA in feet MSL for a practice alert. KUGN exercise defaults are scoped to the November 26, 2026 edition of the [ILS 23](https://aeronav.faa.gov/d-tpp/2612/05324IL23.PDF), [RNAV 05](https://aeronav.faa.gov/d-tpp/2612/05324R5.PDF) and [RNAV 23](https://aeronav.faa.gov/d-tpp/2612/05324R23.PDF) charts. Other editions and airports require a manually entered practice value.

Select Go around to start the simulated climb before the MAP. The trainer continues the inbound leg and pauses at the MAP. Return the CDI to GPS if necessary, press OBS, then Run. Automatic steering models climb legs, simplified intercepts and entry to the missed hold. OBS in a hold arms exit at the next fix crossing. The trainer stops when the procedure ends.

From the default start, select KUGN RNAV 05 via FOVOJ from PROC or the airport approach page. Select Yes? at the holding question and activate. The FPL shows FOVOJ IA and a separate hold row. Before entry you can highlight that row, press CLR and confirm to remove the initial hold. Selecting No? at the original prompt also retains FOVOJ and continues to BILCO. Repeat from a KUGN start in Flight settings. This time the trainer keeps the reversal without asking. The [hold exercise](VIDEO.md#when-the-trainer-asks-about-the-hold) uses a modeled 90° arrival limit. It cannot determine a clearance or whether a reversal is required.

For an extra circuit press OBS during the FOVOJ hold before recrossing the fix. Default NAV shows the published 4 NM beside the racetrack. The active FPL row shows the changing distance to FOVOJ. Press OBS again to allow the inbound exit. Compare this with the timed hold at WAUKE after the ILS 23 missed approach. With the trainer paused at the MAP you can press Run to observe FROM and suspended sequencing on the extended course. This demonstration does not indicate a safe missed-approach path.

For a visual comparison, use the [Glendale video replay and Waukegan exercises](VIDEO.md). Check the external needle separately from the LPV annunciation. For instance, the trainer can show LPV and SUSP together while the simulated vertical guidance is flagged.

The Signals menu and Flight settings offer several ways to change a flight.

- **Service levels.** Activate KUGN RNAV 05 using VECTORS. Before the FAF choose RNAV service exercise. Compare LPV, L/VNAV, LNAV+V, LP+V, LP and LNAV. These are trainer substitutions on the same geometry. The +V indications are advisory and the exercise clears the minimum. Integrity at FAF adds a simulated loss of vertical or lateral integrity.
- **King installation.** On the same vectors exercise turn on KAP140 / KFC225. Run until the message appears, check MSG, return and press PROC. Use ENT on Enable A/P APR Outputs? and try APR on the companion panel. Switching the CDI source removes the output. This installation disables automatic ILS changeover.
- **Lateral procedures.** With the King exercise off, compare KCCR LDA 19R and KOSH LOC BC 18 via VECTORS. For each, start at the destination airport in Flight settings, activate and transfer the VLOC frequency. Check automatic changeover on the LDA and manual CDI selection on the backcourse. Both use lateral-only indications. The simulated conventional CDI reverses raw localizer deflection for the backcourse.
- **Distance and missed climb.** Direct-To KPMD. In Flight settings start at PMD, 5,200 ft and 150 kt. Activate VOR 25 via PMD, transfer the VLOC frequency and select VLOC. Observe D13.5, the intercept and CIVOK. At EKOTY the trainer pauses on SUSP. Select GPS, press OBS and Run. The simulated climb after PMD precedes the return to the hold. The distance in cycle 2612 differs from the printed example.

- **Loss of WAAS.** While an LPV approach is active, select No WAAS before the FAF and inspect the downgrade message. Repeat after passing the FAF to see the abort message. Both clear the practice minimum and flag the glidepath. The simulation assumes a pre-FAF lateral fallback for this exercise and cannot determine usable minimums.
- **No altitude input.** Disconnect baro input before the RNAV 05 missed approach. In this exercise the CLIMB leg remains suspended until a second OBS press. Reset restores the input.
- **Receiver faults.** Compare G/S failed on the ILS with a complete VLOC failure. Try cold startup, a simulated stuck microphone after 35 seconds or failed terrain. No radio transmission occurs.

The procedure and receiver references are Garmin’s [400W](https://static.garmin.com/pumac/190-00356-00_K.pdf) and [500W](https://static.garmin.com/pumac/190-00357-00_K.pdf) pilot guides, chapter 5, and the [FAA AIM holding procedures](https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap5_section_3.html).

## Two more approach exercises

These examples use the installed FAA cycle 2612. They exercise the simulator controls and do not establish available minima or aircraft guidance.

- **DME arc.** Reset, use Direct-To for KABR, then open Flight settings. Start at OPLOW at 3,000 ft and 150 kt. Select PROC → Select Approach? → VOR 31 → OPLOW → Activate? and press Run. Follow the changing DTK around the right arc to DMEJO. Use MSG to review course reminders. Compare the result with OPNAH for the left arc. For the simulated final check ABR 113.00 on VLOC, transfer if needed and press CDI for VLOC. At SUSP, switch back to GPS, press OBS and run the missed. See the [FAA Aberdeen example](https://aeronav.faa.gov/d-tpp/2612/00642V31.PDF). The old Topeka example in the guides is absent from this cycle.
- **LP.** Reset, use Direct-To for KBUU and start at JIGTA at 2,600 ft and 130 kt. Select RNAV 11 LP with VECTORS and activate. Run through LUCIP. Inspect the LP indication and the absence of a vertical needle. After LUCIP use Signals → No WAAS to exercise the abort message. It does not check published minima, compute integrity or determine whether continuing is permitted. See the [FAA Burlington example](https://www.faa.gov/aero_docs/dtpp/2612/05901R11.PDF).

## Data and refresh

The repository includes generated snapshots. The server checks at startup and every six hours while running. Run `.venv/bin/python update.py` to check manually. Reload after an update. Sessions keep the loaded data and show expiration warnings based on the local computer's UTC date. Most effective dates use day precision. Special-use airspace also has a UTC expiration time. An in-cycle indicator only compares dates. It does not verify completeness or check NOTAMs.

- [FAA NASR](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/) supplies public airports and seaplane bases, runway endpoints and surfaces, radio frequencies, VORs, NDBs, fixes, remote communications sites and simplified Class B/C/D outlines and limits. The facility index is rebuilt with the NASR snapshot. Frequency lists are filtered for the modeled US COM channel spacing and supplemented with supported ILS localizers. The importer computes a 28-day edition, checks record dates and simplifies shapes. Some searches offer duplicate choices with type and region. Other lookups use a single preferred identifier.
- [FAA Special Use Airspace](https://www.arcgis.com/home/item.html?id=dd0d1b726e504137ab3c41b21835d05b) supplies boundaries, limits and agency labels. The importer checks the publisher and 56-day interval. It retains the previous snapshot if a refresh fails. Where the FAA record supplies hours or a COM channel, the airspace detail page includes it. Airport lists are marked separately. Live activation, complete agency frequencies and text-only exclusions remain unavailable.
- [FAA coded instrument flight procedures](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/cifp/download/) supply a 28-day subset of RNAV, ILS, LOC, LOC BC, LDA and VOR approaches, plus arrival and departure branches. The importer associates WAAS channels and IDs with supported procedures, distinguishes LP from LPV, and reads LPV and ILS descent angles. It handles selected AF arc transitions, PI and HF reversals, runway MAPs, optional course-to-altitude climbs, direct, track and course legs, and timed or distance-based HM holds. The importer handles selected FC–CI–CF transitions and climbs after a missed fix. Unsupported routes are omitted. MSA and ESA use available AS grid cells with sampled 10 NM buffers. Missing coverage produces a blank field. These estimates cannot determine obstacle clearance. Some approaches offer only vectors. Only airports in the public navigation index can be selected.
- [FAA VFR raster catalog](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/vfr/) supplies the Chicago sectional. The importer selects the latest effective listed edition, reprojects the GeoTIFF to geographic coordinates and compresses a regional crop into WebP. Only 40.55–43.65° N, 90–86.5° W is included. The overlay is a training feature.
- The [FAA Digital Obstacle File](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/) provides US positions, heights and elevations. The refresher checks the 56-day edition separately, validates the header and writes a latitude-sorted binary file.
- Natural Earth provides static [water outlines](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-lakes/), [roads](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/) and [towns](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/). Run `.venv/bin/python geography.py` to rebuild roads, railroads, state lines and towns.
- The daylight calculator uses an approximate fractional-year model based on [NOAA solar calculations](https://gml.noaa.gov/grad/solcalc/calcdetails.html).

### Terrain downloads

[FAA Order 8260.19K, section 2-2-1](https://www.faa.gov/documentLibrary/media/Order/Order_8260.19K.pdf#page=21) points to USGS for ground elevations. The trainer uses two USGS products independently of the FAA obstacle feed.

- [GMTED2010](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-digital-elevation-global-multi-resolution-terrain-elevation) supplies the fixed 30 arc-second maximum elevation grid. The importer checks the SHA-256 digest of the 249 MB archive, verifies its geometry and stores 12,600 compressed tiles in `terrain/gmted2010.sqlite3`. Its extent is about 56° S to 84° N. Missing cells can occur within that extent.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program/about-3dep-products-services) supplies one arc-second elevation rasters. For each three arc-second cell the importer retains the highest valid sample. The display groups cells again at wider ranges. These heights may differ substantially from a surveyed airport elevation. The base layer fills gaps where available. Ten detailed tiles cover portions of the Chicago, Aspen, Jackson Hole and Lake Tahoe areas. Other tiles can be requested for the contiguous US and much of Alaska, subject to USGS availability. Each download is limited to 85 MB.
- The local server starts the terrain importer at launch and every six hours. The importer refreshes detailed grids after 30 days, an interval chosen for this simulator. The dates in the panel are download dates. The fixed base has no recurring cycle. The browser checks the local grid index once a minute. The server accepts only same-origin installation requests with a validated tile identifier and downloads from a fixed USGS host.

Run `.venv/bin/python relief.py --refresh` to check terrain separately. To fetch a particular tile immediately use `.venv/bin/python relief.py --detail n40w107`. To rebuild from a copy of the official archive use `.venv/bin/python relief.py --archive /path/to/mx30_grd.zip`.

### Local storage and security

Expect several hundred MB of network traffic on cycle changes. Keep about 2 GB free for processing. Downloads use fixed HTTPS origins, bounded archive members and no arbitrary ZIP extraction. Each layer publishes separately by file replacement. Failed imports leave the previous layer available. FAA URL or schema changes may require importer maintenance. Older WebP editions remain on disk. The desktop and source server bind to loopback. Compose publishes the container port on host loopback. The server restricts file paths and applies a same-origin content security policy. Do not expose it as a public web service.

## Fidelity limits

The [receiver gallery](screenshots/receiver/README.md) shows the browser renderings. The simulated LCD uses custom pixel lettering on 240 × 128 and 320 × 234 grids. The flight plan, Direct-To and procedure screens draw on the images in the [400W pilot guide](https://static.garmin.com/pumac/190-00356-00_K.pdf#page=71) and [500W pilot guide](https://static.garmin.com/pumac/190-00357-00_K.pdf#page=69). Fonts, colors and some menu actions are approximate. Direct-To uses the local airport record's state and country codes in the region field. Airport elevation is on the WPT location page. The trainer draws the procedure preview as soon as the local data is available.

Display proportions follow Garmin's [500W guide](https://static.garmin.com/pumac/190-00357-01_J.pdf) and [400W specifications](https://static.garmin.com/pumac/GNS430W_GNS400WSeriesMaintenanceManual.pdf). The [X-Plane comparison](XPLANE.md) covers both receivers through the approach list. The [video review](VIDEO.md) follows activation, vertical guidance, missed approaches and holds. No Garmin firmware or Jeppesen database is included.

The trainer uses true tracks, fixed groundspeed, no wind and local map projections. It models the vertical path geometrically from the coded crossing altitude and angle. The Signals menu injects simulated failures. Loss of WAAS removes simulated LPV vertical guidance. The premature-descent exercise interpolates the [400W guide diagram](https://static.garmin.com/pumac/190-00356-00_K.pdf#page=58) over sampled terrain. Real receiver integrity, RF propagation, active traffic surveillance and certified TAWS behavior are outside the model. SID and STAR segments use named fixes with explicit suspensions for manual or unsupported legs. Radio tuning supports 25 kHz and 8.33 kHz COM channel selection and 50 kHz VLOC steps. Audio is synthetic.

PATH mode initializes at an exercise altitude on activation. It tracks a simplified final profile and assumes 600 ft/min for the missed climb. It does not solve a complete altitude profile or enforce all crossing constraints. A MAP pause, automatic steering and manual proximity sequencing are training aids. Ordinary waypoint turns can be instantaneous. Reversals and holds approximate standard-rate turns with a 25° nominal bank limit. The initial circuit uses direct, parallel or teardrop sectors based on arrival track and turn direction. Course intercepts, turn limits and timed legs are approximate. The trainer does not evaluate protected airspace, obstacle clearance, minimums or aircraft performance. Never use for operational guidance.

## Planned improvements

A full-screen view for both receivers will keep the controls and optional CDI accessible during practice.
