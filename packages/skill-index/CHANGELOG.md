# Changelog

## [0.7.1](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.7.0...pi-skill-index-v0.7.1) (2026-12-09)


### Documentation

* align root and package READMEs with the code ([6b8d2bf](https://github.com/rackrot/pi-tools/commit/6b8d2bf0f3201044d022952bdf38887aba5ad999))

## [0.7.0](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.6.0...pi-skill-index-v0.7.0) (2026-12-04)


### Features

* **core:** support asymmetric embedding models via input_type ([867e6a0](https://github.com/rackrot/pi-tools/commit/867e6a0d7dfddab4a5be705cd613bf7f5eb0ea9b))

## [0.6.0](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.5.0...pi-skill-index-v0.6.0) (2026-12-03)


### Features

* **core:** log why tool calls fail and skip tools that do not exist in usage ([20900ba](https://github.com/rackrot/pi-tools/commit/20900ba8ff0b65030fc33ed0ff217a2add6697d2))

## [0.5.0](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.4.0...pi-skill-index-v0.5.0) (2026-12-02)


### Features

* **core,memory,skill-index:** share embedding, reranker and decision config in pi-core ([b704b4d](https://github.com/rackrot/pi-tools/commit/b704b4d0736cdff24d3c698fdde68ca169136d04))
* **core:** JSON Schema of the whole rackrot config, with /rackrot-config check ([04bd519](https://github.com/rackrot/pi-tools/commit/04bd5199ba08106ad1c6cd5340d698e355f0ebfa))

## [0.4.0](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.3.4...pi-skill-index-v0.4.0) (2026-12-01)


### Features

* record skill_search offers, memory searches and alias failovers in the usage log ([b8ae670](https://github.com/rackrot/pi-tools/commit/b8ae670ef609da4692334d7cd19f617ac4dccc5d))


### Bug Fixes

* **deps:** make pi-core a wildcard peer dependency ([d1d309a](https://github.com/rackrot/pi-tools/commit/d1d309afead19aca5094e5c9825ad0353b8d6d22))

## [0.3.4](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.3.3...pi-skill-index-v0.3.4) (2026-11-29)


### Miscellaneous Chores

* require node &gt;=24 in memory, skill-index and mcp-templates ([6634a17](https://github.com/rackrot/pi-tools/commit/6634a17bebb2141c69d3ba14d82790ee88b76a75))

## [0.3.3](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.3.2...pi-skill-index-v0.3.3) (2026-11-28)


### Code Refactoring

* **skill-index:** use the shared decision client from pi-core ([728d8ff](https://github.com/rackrot/pi-tools/commit/728d8ff8a7fd6d5ac2102e1701d7aa7675a895c8))

## [0.3.2](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.3.1...pi-skill-index-v0.3.2) (2026-11-28)


### Bug Fixes

* **skill-index:** own the transformers dependency and announce model downloads ([74d9cd0](https://github.com/rackrot/pi-tools/commit/74d9cd0fb47e5e6048dfb2283a9aa29d9e5e9a79))

## [0.3.1](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.3.0...pi-skill-index-v0.3.1) (2026-11-28)


### Code Refactoring

* lift embedding retrieval and one-shot model call into pi-core ([302bfae](https://github.com/rackrot/pi-tools/commit/302bfae846df703046be377445bc6e4199ee30a8))

## [0.3.0](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.2.2...pi-skill-index-v0.3.0) (2026-11-27)


### Features

* **core:** shared grouped config screen with scope strip and change markers ([49eef3a](https://github.com/rackrot/pi-tools/commit/49eef3a2727f84714c5d9168583517eac43f4ec6))

## [0.2.2](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.2.1...pi-skill-index-v0.2.2) (2026-11-26)


### Bug Fixes

* **skill-index:** make the skill_search instruction mandatory ([d30ce54](https://github.com/rackrot/pi-tools/commit/d30ce54189f327b0bc64f0112cd47cea405592db))

## [0.2.1](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.2.0...pi-skill-index-v0.2.1) (2026-11-26)


### Bug Fixes

* publish with pnpm so workspace: ranges resolve on npm ([f89c869](https://github.com/rackrot/pi-tools/commit/f89c869bf8c721b836bd8276e0ccdad3f9dc2413))

## [0.2.0](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.1.0...pi-skill-index-v0.2.0) (2026-11-25)


### Features

* **core:** filterable pickers and left/right cycling in config UIs ([1960ee0](https://github.com/rackrot/pi-tools/commit/1960ee0a350cebe3ca850c488f5a210e0f7782cc))
* **skill-index:** SQLite FTS5 store with embeddings, reranking and optional System One filter ([71b516c](https://github.com/rackrot/pi-tools/commit/71b516c06af312d9ee5d8887be213e12cd70ac0b))


### Bug Fixes

* **skill-index:** surface failed search stages and stop silently passing decision-model errors ([65d891f](https://github.com/rackrot/pi-tools/commit/65d891f8c391c3cc9ef1c5e9bca852c9761f0b9f))

## [0.1.0](https://github.com/rackrot/pi-tools/compare/pi-skill-index-v0.0.1...pi-skill-index-v0.1.0) (2026-11-25)


### Features

* document npm install for first release of agents, model-aliases, skill-index and skills ([258816e](https://github.com/rackrot/pi-tools/commit/258816e1306b26d8ce8a1a47f83f99657c54b786))


### Continuous Integration

* add CI and release-please workflows ([78bb15b](https://github.com/rackrot/pi-tools/commit/78bb15bda28b200c8017f32ce219a016d8367366))


### Miscellaneous Chores

* init repo ([9370634](https://github.com/rackrot/pi-tools/commit/9370634a5c9a8cc514b14fe3ed40f6f8efa261c8))
* license all packages under MIT ([681a44a](https://github.com/rackrot/pi-tools/commit/681a44a9971beb471dbc7472925d0734cc52cd73))
