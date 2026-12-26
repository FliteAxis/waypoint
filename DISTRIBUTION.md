# Installing and distributing Waypoint

**Training only · Not for navigation.** Waypoint is an independent project with no affiliation with or endorsement by Garmin. It is not an FAA-approved training device. Read the [safety, trademark and liability notices](NOTICES.md) before using or distributing the trainer.

Waypoint runs the same browser trainer in all packages. For a local installation, pick one server per machine on port 8430.

## GitHub Pages

The web edition runs without the Python server. It offers simulated traffic only and loads prebuilt FAA layers and USGS terrain tiles as needed. It omits provider key fields, live traffic and on-demand terrain imports. Flight plans, preferences and checklist notes stay in browser storage for the site's origin. Check effective dates inside the trainer even after an update.

### Hosted analytics

Only the Pages export step reads the optional GitHub Actions repository variable `WAYPOINT_WEB_ANALYTICS_TOKEN`. Use the public site token from the [Cloudflare Web Analytics snippet](https://developers.cloudflare.com/web-analytics/get-started/). Never enter a Cloudflare API token. The exporter adds the beacon and the two [required content security policy permissions](https://developers.cloudflare.com/web-analytics/faq/) to the trainer page and adds a disclosure to Legal. Remove the variable and redeploy to disable analytics. Default previews, desktop installations, the local server and the Docker image omit the integration.

### Local preview

With the [source dependencies](README.md#run-from-source) installed, run these commands from the project root. The build uses a separate cache so it leaves local training data unchanged.

```sh
export WAYPOINT_DATA_DIR="$PWD/build/web-data"
.venv/bin/python update.py
.venv/bin/python relief.py --refresh
.venv/bin/python -m packaging_tools.pages
.venv/bin/python -m http.server 8456 --bind 127.0.0.1 --directory dist/pages
```

Open <http://127.0.0.1:8456/> and run `node pages-test.mjs` in a second terminal with Chrome installed. To test under a path, set `TRAINER_URL` to the preview URL including its trailing slash. Only the generated `dist/pages/` folder is a site. Keep source files, installer archives, user caches and secrets out of it.

### Publication

The release repository is `FliteAxis/waypoint`. Its custom host is `waypoint.fliteaxis.app`. Keep changes scoped to this repository and subdomain.

1. Review the source history, commit identities, [notices](NOTICES.md), third-party data terms and [release checklist](#before-a-public-release). The source ZIP excludes Git history. Changing a license in the current tree leaves earlier commits intact.
2. In the repository, select **Settings → Pages → GitHub Actions** and restrict the `github-pages` environment to the trusted `main` branch. Review the [workflow](.github/workflows/pages.yml) before enabling it. A push alone does not deploy.
3. For a dedicated subdomain, [verify ownership](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages) and save the custom domain in Pages before adding the DNS record. Point the `waypoint` DNS-only CNAME to `fliteaxis.github.io` without the repository path. Enable HTTPS and verify the certificate. See [GitHub's custom domain instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).
4. For a subpage such as `/waypoint/`, publish the generated directory at that path through the parent site or configure its web host to route the path. DNS operates on hostnames. Keep the trailing slash for relative assets.
5. Run **Publish trainer to GitHub Pages** manually on `main`. Check the deployment, both receivers and the safety notices over HTTPS. To enable daily builds from `main` at 10:27 UTC, set the repository variable `PAGES_AUTO_REFRESH` to `true`. A failed import, expired FAA layer or failed browser test blocks deployment. Review failures promptly because the previous site's data can expire.

In the [Pages workflow runs](https://github.com/FliteAxis/waypoint/actions/workflows/pages.yml), open a run's summary to see the effective and expiration dates for the FAA layers. The runner checks the FAA and USGS sources, validates the export, and saves the refreshed data for later runs when the cache changes. Reload the hosted trainer to pick up the latest published snapshot.

## Windows x64 preview

Run the Windows x64 MSI and open **Waypoint GNS Trainer** from Start. The installer places the app under the current user's Local AppData directory. Close the launcher before upgrading or uninstalling. Use **Settings → Apps → Installed apps** to remove it. Uninstalling leaves your navigation and terrain cache intact. Browser storage remains separate.

The preview is unsigned and Windows may warn about an unknown publisher. Use a supported x64 Windows installation with the system curl executable. The local preview was built using Windows CPython under Wine and tested there with a sample cache. The native Windows workflow provides an independent installation check when run on GitHub.

## Mac preview

1. On an Apple silicon Mac open the macOS arm64 DMG. Drag **Waypoint GNS Trainer** to **Applications**. Eject the disk image.
2. Launch the app. It starts a server on this Mac and opens the default browser. If you closed the tab, click **Open trainer** or visit <http://127.0.0.1:8430/>.
3. Keep the launcher running. **Quit** stops the server and scheduled updates. Quit before replacing the app with a new version.

Python and the mapping libraries are bundled. The app uses the operating system's curl. The local preview has an ad hoc signature. It has no Developer ID signature or Apple notarization. Gatekeeper can block a copy received from the internet. For an external release, follow [Apple's distribution and notarization instructions](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution/). Do not disable Gatekeeper to install a preview.

## Docker

With a current Docker Engine and Compose, run these commands in the source directory.

```sh
docker compose up --build -d
docker compose ps
docker compose logs --tail 30 trainer
```

Open <http://127.0.0.1:8430/> on the Docker host. To stop the trainer, run `docker compose down`. To update, replace the source, keep the same Compose project name, and repeat the build command. The named volume keeps the downloaded layers. Removing the volume discards them.

For an exported **Linux arm64** archive, use these commands from the directory containing the archive. This also works under Docker Desktop on Apple silicon. For a different CPU use the Compose source build.

```sh
docker image load --input Waypoint-0.1.0-docker-linux-arm64.tar.gz
docker run --name waypoint-gns --detach --init --read-only \
  --cap-drop ALL --security-opt no-new-privileges:true \
  --publish 127.0.0.1:8430:8430 \
  --volume waypoint-gns-data:/var/lib/waypoint \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m \
  waypoint-gns:0.1.0
```

Use `docker stop waypoint-gns` and `docker start waypoint-gns` for this standalone container. This command and Compose create different volumes.

The container runs as UID and GID 10001. The image uses a writable volume for data and otherwise supports a read-only filesystem. The internal listener uses all interfaces inside the container. Keep the published port on host loopback and isolate the container from untrusted peers. See [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/). The server accepts the local hostnames and matching browser origins only. It has no multi-user authentication. Keep it off public networks.

## Data and troubleshooting

The first run retrieves FAA layers and USGS terrain. Allow several hundred MB of downloads and about 2 GB free. The app opens when the FAA check finishes and navigation is available. **Open with available data** permits an earlier start. Select **Check FAA data** or **FAA data in cycle** and reload after downloads finish. A running flight retains the layers it loaded. Some layers may be missing, expired or out of sync, especially near edition changes. A green container health check means the server responds. Review the actual data dates separately.

The [local status endpoint](http://127.0.0.1:8430/status.json) shows cached files and job state. The server checks at startup and every six hours. When a required baseline file is missing, the corresponding importer retries after five minutes. An incomplete check keeps any previously installed layer. The airspace publisher may advertise an edition before its effective time. The importer checks the start and end times and waits for a subsequent check. Terrain detail refreshes independently.

| Installation | Download location |
| --- | --- |
| macOS app | `~/Library/Application Support/Waypoint GNS Trainer/` |
| Windows app | `%LOCALAPPDATA%\Waypoint GNS Trainer\` |
| Linux app | `$XDG_DATA_HOME/Waypoint GNS Trainer/` or `~/.local/share/Waypoint GNS Trainer/` |
| Docker | `/var/lib/waypoint` on the named volume |
| Source | Project `public/` for downloaded layers and `terrain/` for elevation |

An absolute `WAYPOINT_DATA_DIR` selects another data directory with `public` and `terrain` subdirectories. For a command-line test use `--serve --no-refresh` with an existing cache. This disables scheduled imports. User-requested traffic and terrain downloads can still use the network. For diagnostics run the executable from a terminal with `--serve`.

Saved plans, preferences and manual checklist notes live separately in browser storage. Use the same browser profile and exact address to retain them. Export notes before clearing site data. Traffic starts with simulation. Live sources are opt-in. Keep provider keys out of source files, environment files, image builds, screenshots and issue reports.

## Build locally

Use Python 3.13 with Tk on the target system. In a fresh build environment run the following commands. The Python environment must have binary wheels for the platform.

```sh
uv venv --python 3.13 .venv-build
uv pip install --python .venv-build/bin/python -r requirements-build.txt
.venv-build/bin/python packaging_tools/desktop.py
```

- macOS builds use the native signing and disk-image tools. The default result is an ad hoc local DMG. See the optional distribution build below.
- Windows x64 uses the MSI process below. An alternate Inno Setup 6 recipe remains available for developers. Avoid mixing installer types on one machine.
- Linux builds create a compressed application folder. Extract the entire folder, ensure curl is available, and run its executable in a graphical session. Linux desktop builds have not been verified on this Mac.
- Run `python3 packaging_tools/source.py` to build a source ZIP. The file list includes the browser app, static map outlines, documentation, receiver gallery, tests and packaging recipes. It excludes downloaded FAA and USGS caches, virtual environments, Docker volumes and local settings.
- Build Docker with `docker compose build`. Tag the result with `docker image tag waypoint-gns:local waypoint-gns:0.1.0`. For a Linux arm64 build, export it with `docker image save waypoint-gns:0.1.0 | gzip > dist/Waypoint-0.1.0-docker-linux-arm64.tar.gz`. Generate checksums after the final build and signing steps. Use the actual target architecture in the filename.

Artifacts are written under `dist/`. To verify the supplied archives on Mac, run `shasum -a 256 -c *.sha256` inside that directory. A checksum checks transfer integrity. Obtain the expected values through a trusted channel.

## Build and test the Windows MSI

The manual **Build and test Windows installer** workflow freezes on a Windows x64 runner, packages the application with wixl on Linux and tests installation, server startup and removal on a fresh Windows runner. Check all three jobs and download the **waypoint-windows-x64** artifact. Running the workflow creates build artifacts only.

To reproduce the build locally, install the build requirements with 64-bit Windows Python 3.13 and Tk, then run the following in PowerShell.

```powershell
python -m pip install --only-binary=:all: -r requirements-build.txt
python packaging_tools/desktop.py --freeze-only
tar -cf payload.tar -C build/desktop bundle Waypoint.ico
```

Move the archive into the same source revision on Linux with Python 3.13 and wixl. Use a fresh build folder. Extract only a trusted payload.

```sh
mkdir -p build/desktop
tar -xf payload.tar -C build/desktop
python3 packaging_tools/msi.py
```

Place the resulting MSI and checksum in the source tree's dist folder on a clean Windows test machine and run `./packaging_tools/test-windows.ps1` in PowerShell. This test installs and removes the package. It refuses to replace an existing installation.

## Optional Mac distribution build

Use an existing [Developer ID Application identity](https://developer.apple.com/help/account/certificates/create-developer-id-certificates) and an authorized notarytool Keychain profile. The following opt-in build signs the nested code and disk image, submits the DMG to Apple and staples the returned ticket. Provide the exact certificate name and profile locally. Keep passwords and keys out of the command line and repository.

```sh
.venv-build/bin/python packaging_tools/desktop.py \
  --identity "Developer ID Application: NAME (TEAMID)" \
  --notary-profile "PROFILE_NAME"
```

Test the result on another Mac before distributing. A failed signing or notarization command can leave a partial output. Only distribute after a successful build, signature validation and verification of the stapled ticket.

## Before a public release

- Keep the [MIT license](LICENSE) with the original code. It does not relicense third-party material.
- Review [notices](NOTICES.md), data terms, the receiver branding, screenshots, traffic attribution and the licenses of native libraries in each package. The generated THIRD-PARTY.txt is a starting inventory. Check for any additional source or attribution obligations.
- Verify the archive contents, remove secrets and local data, run the [test suite](README.md#run-from-source), and test an empty installation, offline restart and upgrade on each target. Some flight fixtures depend on the specific FAA cycle.
- Sign, notarize where applicable, produce final checksums, and publish only reviewed artifacts. The local build scripts do not publish, push a repository, upload credentials or create an external release.
