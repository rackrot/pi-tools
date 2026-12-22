# Changelog

## [0.16.1](https://github.com/rackrot/pi-tools/compare/pi-core-v0.16.0...pi-core-v0.16.1) (2026-12-22)


### Miscellaneous Chores

* **main:** release pi-core 0.16.0 ([#133](https://github.com/rackrot/pi-tools/issues/133)) ([1bbbc2f](https://github.com/rackrot/pi-tools/commit/1bbbc2f75269955e83a630b8199345b1286bd775))

## [0.16.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.15.1...pi-core-v0.16.0) (2026-12-13)


### Features

* **bifrost:** add anthropic provider via typed route and oauth passthrough ([#130](https://github.com/rackrot/pi-tools/issues/130)) ([38903d1](https://github.com/rackrot/pi-tools/commit/38903d129a2532bfa44d585a0a0c2d0e38a585ee)), closes [#129](https://github.com/rackrot/pi-tools/issues/129)
* **bifrost:** skip the models.dev fetch offline or from a saved snapshot ([#132](https://github.com/rackrot/pi-tools/issues/132)) ([ea50b46](https://github.com/rackrot/pi-tools/commit/ea50b463e9282a01d4a3f9dda03b317291b7e2a1)), closes [#131](https://github.com/rackrot/pi-tools/issues/131)


### Documentation

* align root and package READMEs with the code ([6b8d2bf](https://github.com/rackrot/pi-tools/commit/6b8d2bf0f3201044d022952bdf38887aba5ad999))


### Miscellaneous Chores

* **main:** release pi-core 0.16.0 ([#128](https://github.com/rackrot/pi-tools/issues/128)) ([dbfc25c](https://github.com/rackrot/pi-tools/commit/dbfc25c281542dbb1c02acf8ad86d79f5bfb3565))

## [0.16.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.15.1...pi-core-v0.16.0) (2026-12-13)


### Features

* **bifrost:** add anthropic provider via typed route and oauth passthrough ([#130](https://github.com/rackrot/pi-tools/issues/130)) ([38903d1](https://github.com/rackrot/pi-tools/commit/38903d129a2532bfa44d585a0a0c2d0e38a585ee)), closes [#129](https://github.com/rackrot/pi-tools/issues/129)


### Documentation

* align root and package READMEs with the code ([6b8d2bf](https://github.com/rackrot/pi-tools/commit/6b8d2bf0f3201044d022952bdf38887aba5ad999))

## [0.15.1](https://github.com/rackrot/pi-tools/compare/pi-core-v0.15.0...pi-core-v0.15.1) (2026-12-07)


### Bug Fixes

* **core:** drop call signatures from tool-nudge block messages ([0ea81d5](https://github.com/rackrot/pi-tools/commit/0ea81d5a6ddb81143d0b0eacf2622f87a5ab3746))

## [0.15.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.14.0...pi-core-v0.15.0) (2026-12-07)


### Features

* **core:** nudge models from bash file I/O to read, edit and write ([511dba9](https://github.com/rackrot/pi-tools/commit/511dba9f585c8b80941dc73b8090d39dfdd5fa69))

## [0.14.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.13.0...pi-core-v0.14.0) (2026-12-04)


### Features

* **core:** support asymmetric embedding models via input_type ([867e6a0](https://github.com/rackrot/pi-tools/commit/867e6a0d7dfddab4a5be705cd613bf7f5eb0ea9b))

## [0.13.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.12.0...pi-core-v0.13.0) (2026-12-03)


### Features

* **core:** log why tool calls fail and skip tools that do not exist in usage ([20900ba](https://github.com/rackrot/pi-tools/commit/20900ba8ff0b65030fc33ed0ff217a2add6697d2))

## [0.12.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.11.0...pi-core-v0.12.0) (2026-12-03)


### ⚠ BREAKING CHANGES

* **core:** remove model alias resolution

### Features

* **bifrost:** add Bifrost gateway provider with models.dev model facts ([70281e3](https://github.com/rackrot/pi-tools/commit/70281e379df235ad07ce52b397f7b887c4b3f528))
* **core:** add /rackrot-config migrate to drop keys the schema no longer has ([a84b48a](https://github.com/rackrot/pi-tools/commit/a84b48a95e239a5c69cc97ccf8327e40b009392b))


### Code Refactoring

* **core:** remove model alias resolution ([7d4f772](https://github.com/rackrot/pi-tools/commit/7d4f77288daf2bba400ddfb3e0014914b6e91bdc))

## [0.11.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.10.0...pi-core-v0.11.0) (2026-12-03)


### Features

* **jj:** let each bash guard be switched off in config ([567c954](https://github.com/rackrot/pi-tools/commit/567c954eabba13c7b37b7a5dcceaed3243b6d3bc))


### Bug Fixes

* **core:** regenerate config schema for agent isolation overrides ([3c54d22](https://github.com/rackrot/pi-tools/commit/3c54d22f056254042aa918b6b32ab592d4c9569e))

## [0.10.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.9.0...pi-core-v0.10.0) (2026-12-02)


### Features

* **agents:** advertise available workflows in the system prompt ([348f1b5](https://github.com/rackrot/pi-tools/commit/348f1b51c3de9a1ea6f336fa69d224e66efd9732))
* **core:** add /init-deep to create or update AGENTS.md, ARCHITECTURE.md, STRUCTURE.md and nested AGENTS.md ([44c3c35](https://github.com/rackrot/pi-tools/commit/44c3c3511222c199946f34c147963426025f9319))

## [0.9.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.8.0...pi-core-v0.9.0) (2026-12-02)


### Features

* **core,memory,skill-index:** share embedding, reranker and decision config in pi-core ([b704b4d](https://github.com/rackrot/pi-tools/commit/b704b4d0736cdff24d3c698fdde68ca169136d04))
* **core:** JSON Schema of the whole rackrot config, with /rackrot-config check ([04bd519](https://github.com/rackrot/pi-tools/commit/04bd5199ba08106ad1c6cd5340d698e355f0ebfa))
* **core:** share atomic write, frontmatter, git, fs and timer helpers ([d108918](https://github.com/rackrot/pi-tools/commit/d108918c06775a8bcd675d8d7e7183e077501826))
* **core:** typebox schemas for OKF v0.3 and schema-guided model calls ([8229678](https://github.com/rackrot/pi-tools/commit/822967815801461d5b06d34c0e35124754eefa0c))

## [0.8.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.7.0...pi-core-v0.8.0) (2026-12-02)


### Features

* **core:** resolve alias/* models in callModel with usage failover ([2d7a23e](https://github.com/rackrot/pi-tools/commit/2d7a23e9cd987415fd6f89799906684a5785e76e))

## [0.7.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.6.0...pi-core-v0.7.0) (2026-12-01)


### Features

* **core:** local usage log in sqlite with /usage report ([1bd0396](https://github.com/rackrot/pi-tools/commit/1bd0396282f809e9e8e1155f12801297afe20723))

## [0.6.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.5.0...pi-core-v0.6.0) (2026-11-28)


### Features

* **core:** add shared System One decision client ([8e3660c](https://github.com/rackrot/pi-tools/commit/8e3660c8bd08f18a7615275ca9a482a284afb970))

## [0.5.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.4.1...pi-core-v0.5.0) (2026-11-28)


### ⚠ BREAKING CHANGES

* **core:** createEmbedder(cfg) and createReranker(cfg) require a second argument, () => import("@huggingface/transformers").

### Features

* **core:** callers of retrieval supply the transformers loader ([f5c2081](https://github.com/rackrot/pi-tools/commit/f5c208104900e3938b4e47c7046ad06539d79924))
* **core:** config switch for codebase-memory indexing ([e925181](https://github.com/rackrot/pi-tools/commit/e925181c4582a18a23edc2ac9d7ddc38b4081370))

## [0.4.1](https://github.com/rackrot/pi-tools/compare/pi-core-v0.4.0...pi-core-v0.4.1) (2026-11-28)


### Code Refactoring

* lift embedding retrieval and one-shot model call into pi-core ([302bfae](https://github.com/rackrot/pi-tools/commit/302bfae846df703046be377445bc6e4199ee30a8))

## [0.4.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.3.1...pi-core-v0.4.0) (2026-11-27)


### Features

* **core:** shared grouped config screen with scope strip and change markers ([49eef3a](https://github.com/rackrot/pi-tools/commit/49eef3a2727f84714c5d9168583517eac43f4ec6))

## [0.3.1](https://github.com/rackrot/pi-tools/compare/pi-core-v0.3.0...pi-core-v0.3.1) (2026-11-26)


### Bug Fixes

* publish with pnpm so workspace: ranges resolve on npm ([f89c869](https://github.com/rackrot/pi-tools/commit/f89c869bf8c721b836bd8276e0ccdad3f9dc2413))

## [0.3.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.2.0...pi-core-v0.3.0) (2026-11-25)


### Features

* **core:** start codebase-memory daemon and index cwd on session start ([749fb1b](https://github.com/rackrot/pi-tools/commit/749fb1b7c567c88ab1de0e4d869201c4f64945be))

## [0.2.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.1.1...pi-core-v0.2.0) (2026-11-25)


### Features

* **core:** add /context command with context usage breakdown ([cc46fd8](https://github.com/rackrot/pi-tools/commit/cc46fd84bc1ed600c1918c976d36e2fe73a8a2fc))
* **core:** add context usage bar above the editor ([ef06fff](https://github.com/rackrot/pi-tools/commit/ef06fffd8acc38a5d62635ce5332a71f832afc90))
* **core:** default Anthropic cache TTL to 1h with /cache-ttl toggle ([56f1f88](https://github.com/rackrot/pi-tools/commit/56f1f88217466127cda2e835c22ea7d6da40560b))
* **core:** filterable pickers and left/right cycling in config UIs ([1960ee0](https://github.com/rackrot/pi-tools/commit/1960ee0a350cebe3ca850c488f5a210e0f7782cc))


### Bug Fixes

* **core:** read /context breakdown from the replayed system message ([5e1912e](https://github.com/rackrot/pi-tools/commit/5e1912e8ca8b68a8520b231efeda91d6d47e877c))

## [0.1.1](https://github.com/rackrot/pi-tools/compare/pi-core-v0.1.0...pi-core-v0.1.1) (2026-11-25)


### Miscellaneous Chores

* license all packages under MIT ([681a44a](https://github.com/rackrot/pi-tools/commit/681a44a9971beb471dbc7472925d0734cc52cd73))

## [0.1.0](https://github.com/rackrot/pi-tools/compare/pi-core-v0.0.1...pi-core-v0.1.0) (2026-11-25)


### Features

* **core:** add pi-core extension with shared json/settings utilities ([20b6398](https://github.com/rackrot/pi-tools/commit/20b639874ba6f1bac6277fec928cc9debc4fefd7))
* **core:** drop Anthropic thinking blocks invalidated by prefix changes ([f0f86af](https://github.com/rackrot/pi-tools/commit/f0f86affad8b5a5bf1218481ab7d4acf86b802f7))
