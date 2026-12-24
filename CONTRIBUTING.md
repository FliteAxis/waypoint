# Contributing to Waypoint

Start with [local setup](README.md#run-from-source) and the [coverage guide](COVERAGE.md). The two units share navigation logic but differ in keys, page layout, screen size and some menus.

For an instrument discrepancy, describe the model, receiver software revision if known, starting state, airport, data cycle, transition and exact sequence of key presses or knob turns. Include expected and observed behavior. A guide name and printed page or a timestamped link to an installed unit helps distinguish an observation from a simulation assumption. Share only material you have permission to share.

## Check a change

- Run `.venv/bin/python -m unittest test_distribution test_traffic` and `node manual-index.mjs` for the offline checks.
- Run `npm test` with Chrome and a prepared local data set. Check both panels. If an FAA cycle changed a fixture, document the difference.
- Update MANUAL.md and run `npm run walkthrough` when the manual checklist changes.
- For packaging changes, test a clean install, a second launch using the existing cache, and removal. See the [distribution guide](DISTRIBUTION.md).
- Keep API keys, generated layers, proprietary software, manuals, recorded footage and built installers out of pull requests. New project code is contributed under the [MIT license](LICENSE). Follow the [security policy](SECURITY.md) for sensitive reports.
