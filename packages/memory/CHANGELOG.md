# Changelog

## [2.3.2](https://github.com/rackrot/pi-tools/compare/pi-memory-v2.3.1...pi-memory-v2.3.2) (2026-12-09)


### Documentation

* align root and package READMEs with the code ([6b8d2bf](https://github.com/rackrot/pi-tools/commit/6b8d2bf0f3201044d022952bdf38887aba5ad999))

## [2.3.1](https://github.com/rackrot/pi-tools/compare/pi-memory-v2.3.0...pi-memory-v2.3.1) (2026-12-06)


### Bug Fixes

* **memory:** skip gitignored paths when committing so an ignored archive no longer disables sync ([5fcef2d](https://github.com/rackrot/pi-tools/commit/5fcef2d2a050cf11f1c7e4685654502997e52f1a))

## [2.3.0](https://github.com/rackrot/pi-tools/compare/pi-memory-v2.2.0...pi-memory-v2.3.0) (2026-12-04)


### Features

* **core:** support asymmetric embedding models via input_type ([867e6a0](https://github.com/rackrot/pi-tools/commit/867e6a0d7dfddab4a5be705cd613bf7f5eb0ea9b))

## [2.2.0](https://github.com/rackrot/pi-tools/compare/pi-memory-v2.1.0...pi-memory-v2.2.0) (2026-12-02)


### Features

* **core,memory,skill-index:** share embedding, reranker and decision config in pi-core ([b704b4d](https://github.com/rackrot/pi-tools/commit/b704b4d0736cdff24d3c698fdde68ca169136d04))
* **core:** JSON Schema of the whole rackrot config, with /rackrot-config check ([04bd519](https://github.com/rackrot/pi-tools/commit/04bd5199ba08106ad1c6cd5340d698e355f0ebfa))
* **memory:** validate notes, model replies and state files against schemas ([dbd5de1](https://github.com/rackrot/pi-tools/commit/dbd5de14fb02de4edd79db8ee4e95b49b5724f50))
* **memory:** write notes as Open Knowledge Format with markdown links (layout v3) ([95ae756](https://github.com/rackrot/pi-tools/commit/95ae7564db8837327b72ce23454fd7a8e21891d0))


### Bug Fixes

* **memory,wiki:** config UI saved enum choices with literal quotes ([d0ff046](https://github.com/rackrot/pi-tools/commit/d0ff046b0413a709dcf3f83e057da98cab648098))

## [2.1.0](https://github.com/rackrot/pi-tools/compare/pi-memory-v2.0.1...pi-memory-v2.1.0) (2026-12-02)


### Features

* **memory:** 5 tags, seed vocabulary, extra_tags, lifecycle, full --help ([0a78fcc](https://github.com/rackrot/pi-tools/commit/0a78fcc3571bab0d709ccf3f880a80fa173b6d83))
* **memory:** daily schedule with configurable time, weekday and day of month ([56e547d](https://github.com/rackrot/pi-tools/commit/56e547d2cccb1e30abdedc35c778b693ad58819a))


### Bug Fixes

* **memory:** launch timer unit and detached consolidate via the jiti shim ([627930b](https://github.com/rackrot/pi-tools/commit/627930bce1b09559988f43775ae2a6a626c51260))

## [2.0.1](https://github.com/rackrot/pi-tools/compare/pi-memory-v2.0.0...pi-memory-v2.0.1) (2026-12-02)


### Bug Fixes

* **memory:** run pi-memory CLI via jiti so it works from node_modules ([d4bb0f7](https://github.com/rackrot/pi-tools/commit/d4bb0f75e514c1fdc93d458911b8c85b6bad8b5e))

## [2.0.0](https://github.com/rackrot/pi-tools/compare/pi-memory-v1.4.0...pi-memory-v2.0.0) (2026-12-02)


### ⚠ BREAKING CHANGES

* **memory:** agent notes outside Projects/ move from the Agent/ root into Agent/User/ or Agent/Global/.

### Features

* **memory:** /memory command and interactive review ([bbdf620](https://github.com/rackrot/pi-tools/commit/bbdf62039d6e745262911c7ebfe72493be450cc2))
* **memory:** decay-driven archiving and deletion of archived notes ([ee896dd](https://github.com/rackrot/pi-tools/commit/ee896dd32c2a0a5b0857358f01d7a1aa8f03349f))
* **memory:** importance and tags on notes ([4511063](https://github.com/rackrot/pi-tools/commit/45110636c7c39e9cd233b8f5caf2cdf31fadf49b))
* **memory:** inject important user notes without pinning ([ef994fb](https://github.com/rackrot/pi-tools/commit/ef994fbcff44db86938f7d5d533d2e5e3ebb5293))
* **memory:** migrate loose agent notes into User/ and Global/ ([2a2a119](https://github.com/rackrot/pi-tools/commit/2a2a119c47ea2c41559d636a69f5558a2494187f))
* **memory:** promote notes by use and propose tier moves ([9c1429d](https://github.com/rackrot/pi-tools/commit/9c1429d3fcbe0a99c233dd054267b1e3e396cb0d))
* **memory:** record note reads, search hits and cited notes ([70c6093](https://github.com/rackrot/pi-tools/commit/70c60939a175ec47ef976da4aae568ea7cb49490))
* **memory:** scheduled consolidation across all tiers ([f636371](https://github.com/rackrot/pi-tools/commit/f6363711880458632b5977a9593a14c35f4570eb))
* **memory:** tag notes and fold small same-tag notes into topic notes ([fe7a464](https://github.com/rackrot/pi-tools/commit/fe7a4641b35884ed34b24b2c0f657468d1b2bae9))
* **memory:** user and global tiers in their own folders ([25c4db0](https://github.com/rackrot/pi-tools/commit/25c4db082a3331039fca51aedf12a077df38d86e))


### Bug Fixes

* **memory:** expire stale review items, skip no-op commits, keep dry runs read-only ([8e7b010](https://github.com/rackrot/pi-tools/commit/8e7b010261dd821bc50eeadced3d1445cb728be3))
* **memory:** keep review items valid across same-run tag writes ([76d5e09](https://github.com/rackrot/pi-tools/commit/76d5e098041f1b8b71fbe49b1be9e7f272843e5b))
* **memory:** shorten overlong summary and digest output instead of rejecting it ([c77439d](https://github.com/rackrot/pi-tools/commit/c77439d8e54634fa6dd5da57571d2dcd7ddb45ad))

## [1.4.0](https://github.com/rackrot/pi-tools/compare/pi-memory-v1.3.0...pi-memory-v1.4.0) (2026-12-01)


### Features

* record skill_search offers, memory searches and alias failovers in the usage log ([b8ae670](https://github.com/rackrot/pi-tools/commit/b8ae670ef609da4692334d7cd19f617ac4dccc5d))


### Bug Fixes

* **deps:** make pi-core a wildcard peer dependency ([d1d309a](https://github.com/rackrot/pi-tools/commit/d1d309afead19aca5094e5c9825ad0353b8d6d22))

## [1.3.0](https://github.com/rackrot/pi-tools/compare/pi-memory-v1.2.1...pi-memory-v1.3.0) (2026-11-29)


### Features

* **memory:** background consolidation of the vault, with review validation ([09081f8](https://github.com/rackrot/pi-tools/commit/09081f81d597c9612a57b7abf9c964d02e0d526c))

## [1.2.1](https://github.com/rackrot/pi-tools/compare/pi-memory-v1.2.0...pi-memory-v1.2.1) (2026-11-29)


### Bug Fixes

* **memory:** safe with several agents writing and committing at once ([eb28b55](https://github.com/rackrot/pi-tools/commit/eb28b5563a87e80e21aa10d521d48d57e7ab7a0a))

## [1.2.0](https://github.com/rackrot/pi-tools/compare/pi-memory-v1.1.0...pi-memory-v1.2.0) (2026-11-28)


### Features

* **memory:** background capture worker with config UI fields ([2605435](https://github.com/rackrot/pi-tools/commit/260543502e3e330183925a92a504b9194409c2dc))


### Tests

* **memory:** labelled transcripts for the capture prompt ([ca59794](https://github.com/rackrot/pi-tools/commit/ca5979402f4189c0697627fd2b96b3451555e4ea))

## [1.1.0](https://github.com/rackrot/pi-tools/compare/pi-memory-v1.0.2...pi-memory-v1.1.0) (2026-11-28)


### Features

* **memory:** supersession, optional decision checks and session digests ([80849a9](https://github.com/rackrot/pi-tools/commit/80849a9ee02ffd25fdebd6df6a560c1c68ddec8f))


### Bug Fixes

* **memory:** keep the injected section stable between compactions ([a06d978](https://github.com/rackrot/pi-tools/commit/a06d9786d3f529fcee03ca868e8969edc53b5957))

## [1.0.2](https://github.com/rackrot/pi-tools/compare/pi-memory-v1.0.1...pi-memory-v1.0.2) (2026-11-28)


### Bug Fixes

* **memory:** memory skill review fixes and first eval cases ([897f325](https://github.com/rackrot/pi-tools/commit/897f325f798e00294c353989196fcb4542b7884c))

## [1.0.1](https://github.com/rackrot/pi-tools/compare/pi-memory-v1.0.0...pi-memory-v1.0.1) (2026-11-28)


### Bug Fixes

* **memory:** keep writes in the global agent folder and recover uncommitted notes ([7c7c2dc](https://github.com/rackrot/pi-tools/commit/7c7c2dcdc4b7131bebda1e9b287348ab8d8fc8df))

## 1.0.0 (2026-11-28)


### Features

* **memory:** full /memory-init setup flow and setup guide ([443ddd5](https://github.com/rackrot/pi-tools/commit/443ddd51f79b291049d40125017b380adcf60080))
* **memory:** git-managed Obsidian vault memory package ([60e1f78](https://github.com/rackrot/pi-tools/commit/60e1f784f270c081dc30f7b9cd4a53e22793cfa7))
