# Changelog

## [0.5.1](https://github.com/rackrot/pi-tools/compare/pi-council-v0.5.0...pi-council-v0.5.1) (2026-12-09)


### Documentation

* align root and package READMEs with the code ([6b8d2bf](https://github.com/rackrot/pi-tools/commit/6b8d2bf0f3201044d022952bdf38887aba5ad999))

## [0.5.0](https://github.com/rackrot/pi-tools/compare/pi-council-v0.4.0...pi-council-v0.5.0) (2026-12-03)


### ⚠ BREAKING CHANGES

* **core:** remove model alias resolution

### Code Refactoring

* **core:** remove model alias resolution ([7d4f772](https://github.com/rackrot/pi-tools/commit/7d4f77288daf2bba400ddfb3e0014914b6e91bdc))

## [0.4.0](https://github.com/rackrot/pi-tools/compare/pi-council-v0.3.4...pi-council-v0.4.0) (2026-12-02)


### Features

* **core:** JSON Schema of the whole rackrot config, with /rackrot-config check ([04bd519](https://github.com/rackrot/pi-tools/commit/04bd5199ba08106ad1c6cd5340d698e355f0ebfa))


### Bug Fixes

* **council:** call alias/* models, including when the session runs on one ([f6832bf](https://github.com/rackrot/pi-tools/commit/f6832bfb9b31af08c056edd2e56092895aa51f08))

## [0.3.4](https://github.com/rackrot/pi-tools/compare/pi-council-v0.3.3...pi-council-v0.3.4) (2026-12-01)


### Bug Fixes

* **deps:** make pi-core a wildcard peer dependency ([d1d309a](https://github.com/rackrot/pi-tools/commit/d1d309afead19aca5094e5c9825ad0353b8d6d22))

## [0.3.3](https://github.com/rackrot/pi-tools/compare/pi-council-v0.3.2...pi-council-v0.3.3) (2026-11-28)


### Bug Fixes

* **council:** fall back to the concrete model when the session uses an alias ([d3cbb81](https://github.com/rackrot/pi-tools/commit/d3cbb81b64b4df50d742e4c6635948ab1642e644))

## [0.3.2](https://github.com/rackrot/pi-tools/compare/pi-council-v0.3.1...pi-council-v0.3.2) (2026-11-28)


### Code Refactoring

* lift embedding retrieval and one-shot model call into pi-core ([302bfae](https://github.com/rackrot/pi-tools/commit/302bfae846df703046be377445bc6e4199ee30a8))

## [0.3.1](https://github.com/rackrot/pi-tools/compare/pi-council-v0.3.0...pi-council-v0.3.1) (2026-11-27)


### Bug Fixes

* declare missing pi-tui and pi-ai peer deps ([c810e05](https://github.com/rackrot/pi-tools/commit/c810e05e7685beadf6fa1040d81e141c5f0a9a50))

## [0.3.0](https://github.com/rackrot/pi-tools/compare/pi-council-v0.2.1...pi-council-v0.3.0) (2026-11-27)


### Features

* **core:** shared grouped config screen with scope strip and change markers ([49eef3a](https://github.com/rackrot/pi-tools/commit/49eef3a2727f84714c5d9168583517eac43f4ec6))

## [0.2.1](https://github.com/rackrot/pi-tools/compare/pi-council-v0.2.0...pi-council-v0.2.1) (2026-11-26)


### Bug Fixes

* publish with pnpm so workspace: ranges resolve on npm ([f89c869](https://github.com/rackrot/pi-tools/commit/f89c869bf8c721b836bd8276e0ccdad3f9dc2413))

## [0.2.0](https://github.com/rackrot/pi-tools/compare/pi-council-v0.1.0...pi-council-v0.2.0) (2026-11-25)


### Features

* **core:** filterable pickers and left/right cycling in config UIs ([1960ee0](https://github.com/rackrot/pi-tools/commit/1960ee0a350cebe3ca850c488f5a210e0f7782cc))

## [0.1.0](https://github.com/rackrot/pi-tools/compare/pi-council-v0.0.1...pi-council-v0.1.0) (2026-11-25)


### Features

* add pi-council package with second_opinion and council tools ([80f6e83](https://github.com/rackrot/pi-tools/commit/80f6e83ca658ac4702abc12a67bffebae2086d42))
