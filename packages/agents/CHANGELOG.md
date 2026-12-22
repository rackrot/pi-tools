# Changelog

## [0.11.2](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.11.1...pi-agents-v0.11.2) (2026-12-22)


### Bug Fixes

* let component UI behaviour and presentation be tested ([#134](https://github.com/rackrot/pi-tools/issues/134)) ([d283bff](https://github.com/rackrot/pi-tools/commit/d283bff0c027789e7d3881e8611931adecfb9f93))

## [0.11.1](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.11.0...pi-agents-v0.11.1) (2026-12-13)


### Documentation

* align root and package READMEs with the code ([6b8d2bf](https://github.com/rackrot/pi-tools/commit/6b8d2bf0f3201044d022952bdf38887aba5ad999))

## [0.11.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.10.0...pi-agents-v0.11.0) (2026-12-08)


### Features

* **agents:** add tool-use preferences to agent prompts ([937f7e6](https://github.com/rackrot/pi-tools/commit/937f7e698b2e3c3b4cfb906c166f888c0e977682))
* **agents:** ban inline scripts and heredocs in agent tool-use rules ([bd1ef31](https://github.com/rackrot/pi-tools/commit/bd1ef319a95cb4e9fd70c7a86b16b98e9c322c95))

## [0.10.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.9.0...pi-agents-v0.10.0) (2026-12-03)


### Features

* **agents:** override isolated/isolation, null removes a call key, add /agents-eject ([c81c95d](https://github.com/rackrot/pi-tools/commit/c81c95df582efa1ef76f29493bbaeddfce75cb0d))

## [0.9.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.8.0...pi-agents-v0.9.0) (2026-12-02)


### Features

* **agents:** advertise available workflows in the system prompt ([348f1b5](https://github.com/rackrot/pi-tools/commit/348f1b51c3de9a1ea6f336fa69d224e66efd9732))

## [0.8.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.7.0...pi-agents-v0.8.0) (2026-12-02)


### Features

* **core:** JSON Schema of the whole rackrot config, with /rackrot-config check ([04bd519](https://github.com/rackrot/pi-tools/commit/04bd5199ba08106ad1c6cd5340d698e355f0ebfa))

## [0.7.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.6.0...pi-agents-v0.7.0) (2026-12-01)


### Features

* **agents:** register agents and workflows in the usage catalog ([ed2267c](https://github.com/rackrot/pi-tools/commit/ed2267ccbb11d4fbb7e0e90368c56ce6da7f67b2))


### Bug Fixes

* **deps:** make pi-core a wildcard peer dependency ([d1d309a](https://github.com/rackrot/pi-tools/commit/d1d309afead19aca5094e5c9825ad0353b8d6d22))


### Documentation

* **model-aliases:** name Claude aliases with family and version ([d818ae2](https://github.com/rackrot/pi-tools/commit/d818ae27a36350b6eb35fc1f01e3e7f3b8bf9014))

## [0.6.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.5.1...pi-agents-v0.6.0) (2026-11-30)


### Features

* **agents:** main-thread-first delegation policy; full maintenance criteria in dependency-auditor ([8dfc073](https://github.com/rackrot/pi-tools/commit/8dfc07335deb1eb474115250c69cf84978124edd))
* **agents:** resume-over-respawn, downstream-use briefs, retry and strict-mode rules in orchestration prompts ([fa82611](https://github.com/rackrot/pi-tools/commit/fa82611acd34fc200012b80cefd1755f58c1b80f))

## [0.5.1](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.5.0...pi-agents-v0.5.1) (2026-11-28)


### Bug Fixes

* **agents:** subagent-workflows skill review fixes and first eval cases ([be8be00](https://github.com/rackrot/pi-tools/commit/be8be007658fbb2076f60c563cfe3b0262b761ea))

## [0.5.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.4.0...pi-agents-v0.5.0) (2026-11-28)


### Features

* **agents:** opt-in lock so configured model/thinking/maxTurns beat the caller's ([d21c576](https://github.com/rackrot/pi-tools/commit/d21c5763686cede50ffef5948ff6422024b8aadb))


### Bug Fixes

* **agents:** deny codemode in strict orchestration by default ([23696a0](https://github.com/rackrot/pi-tools/commit/23696a0b24e80f5d689e3761ea57ff0bd1a01d5f))
* **agents:** let the caller's model, thinking and max_turns override settings ([c37097d](https://github.com/rackrot/pi-tools/commit/c37097d146e9ebc40b04979e6cf63d954b1fa027))

## [0.4.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.3.0...pi-agents-v0.4.0) (2026-11-27)


### Features

* **agents:** add nine workflows, a test-writer agent, and scope agent tools ([fe337f4](https://github.com/rackrot/pi-tools/commit/fe337f4e7a859bcab3fe265a1071abd97ddf53bb))
* **agents:** add plan-slice-implement, config-rollout and pr-merge-queue workflows ([0e3d4c9](https://github.com/rackrot/pi-tools/commit/0e3d4c912b5ce9d3c670ba3d3a4174fb5cb22b03))
* **agents:** ship SubagentWorkflow workflows and a subagent-workflows skill ([e9fe309](https://github.com/rackrot/pi-tools/commit/e9fe309c680063e00e410a3d2261f2d07dbab5da))
* **core:** shared grouped config screen with scope strip and change markers ([49eef3a](https://github.com/rackrot/pi-tools/commit/49eef3a2727f84714c5d9168583517eac43f4ec6))

## [0.3.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.2.1...pi-agents-v0.3.0) (2026-11-26)


### Features

* **agents:** add orchestration levels that inject delegation rules and deny main-session tools ([036f1a5](https://github.com/rackrot/pi-tools/commit/036f1a513e11b1240fbd8912db85fb6990e0f8f9))


### Styles

* **agents:** format orchestration README section ([4cabc0e](https://github.com/rackrot/pi-tools/commit/4cabc0e64334138bacf59b85be9f5b2c3ec8e0b9))

## [0.2.1](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.2.0...pi-agents-v0.2.1) (2026-11-26)


### Bug Fixes

* publish with pnpm so workspace: ranges resolve on npm ([f89c869](https://github.com/rackrot/pi-tools/commit/f89c869bf8c721b836bd8276e0ccdad3f9dc2413))

## [0.2.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.1.0...pi-agents-v0.2.0) (2026-11-25)


### Features

* **agents:** add security-auditor, dependency-auditor, research-analyst; tighten reviewer ([fe91c89](https://github.com/rackrot/pi-tools/commit/fe91c89d92e113e2ac65f58f4c4ce19222296222))
* **core:** filterable pickers and left/right cycling in config UIs ([1960ee0](https://github.com/rackrot/pi-tools/commit/1960ee0a350cebe3ca850c488f5a210e0f7782cc))

## [0.1.0](https://github.com/rackrot/pi-tools/compare/pi-agents-v0.0.1...pi-agents-v0.1.0) (2026-11-25)


### Features

* document npm install for first release of agents, model-aliases, skill-index and skills ([258816e](https://github.com/rackrot/pi-tools/commit/258816e1306b26d8ce8a1a47f83f99657c54b786))


### Continuous Integration

* add CI and release-please workflows ([78bb15b](https://github.com/rackrot/pi-tools/commit/78bb15bda28b200c8017f32ce219a016d8367366))


### Miscellaneous Chores

* init repo ([9370634](https://github.com/rackrot/pi-tools/commit/9370634a5c9a8cc514b14fe3ed40f6f8efa261c8))
* license all packages under MIT ([681a44a](https://github.com/rackrot/pi-tools/commit/681a44a9971beb471dbc7472925d0734cc52cd73))
