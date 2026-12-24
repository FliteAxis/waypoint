# Security policy

The desktop and Docker editions use a local, single-user server with no sign-in or transport encryption. Keep port 8430 on loopback. Never connect this trainer to actual flight instruments or use its output for navigation, terrain or traffic avoidance.

The [GitHub Pages edition](DISTRIBUTION.md#github-pages) serves static files only. It never needs a provider key. Publish only the generated `dist/pages/` directory over HTTPS. Keep the trainer on its own origin when possible. Other applications on the same origin can read stored practice routes and checklist notes. As with other websites, the host can see file requests, including terrain tiles near the simulated aircraft.

## Reporting a vulnerability

Use the repository's **Security → Report a vulnerability** option if private reporting is enabled. If it is unavailable, open a general issue requesting a private contact channel. Leave reproduction details out of the public request. In a private report, include the version, operating system, installation method, affected feature and smallest safe reproduction you have.

Remove provider credentials, payment information, local account paths, private flight plans and precise locations from reports. If a provider token was disclosed, revoke it through the provider. Never submit a signing identity, private key or Keychain export.

## Running the trainer

- Only run a build from a source you trust. Compare checksums against an independently trusted release record.
- Use the supplied host port mapping and a dedicated data volume. Do not put this service behind a public reverse proxy or share its writable cache with another service.
- Live traffic is optional. The selected provider can receive a search area based on the simulated position. Use simulated traffic when testing.
- Keep development credentials in operating-system storage. Signing, package upload and repository publication are separate from tests.
