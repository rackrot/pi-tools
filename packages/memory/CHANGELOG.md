# Changelog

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
