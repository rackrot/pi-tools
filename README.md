# pi-tools

Extensions, skills and agents for [pi](https://pi.dev), published under the `@rackrot` npm org.

## Install

```bash
pi install npm:@rackrot/pi-<name>            # global
pi install -l npm:@rackrot/pi-<name>         # this project only
```

Restart pi (or run `/reload`) after installing. Pin a version with `npm:@rackrot/pi-<name>@1.2.3`.

## Packages

| Package                                               | What it does                                                                                                                         | Install                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| [`@rackrot/pi-core`](packages/core)                   | Core extension to always install (fixes Anthropic `prefix_binding_mismatch` thinking-block warnings), plus shared utilities          | `pi install npm:@rackrot/pi-core`          |
| [`@rackrot/pi-bifrost`](packages/bifrost)             | Bifrost gateway as one pi provider (chat, responses, decision models), model facts filled from models.dev                            | `pi install npm:@rackrot/pi-bifrost`       |
| [`@rackrot/pi-skill-index`](packages/skill-index)     | Per-skill system-prompt exposure levels and a `skill_search` tool (BM25, optional embeddings and reranking)                          | `pi install npm:@rackrot/pi-skill-index`   |
| [`@rackrot/pi-skills`](packages/skills)               | 180 skills imported from claude-plugins and adapted for pi                                                                           | `pi install npm:@rackrot/pi-skills`        |
| [`@rackrot/pi-agents`](packages/agents)               | Curated [pi-subagents](https://github.com/tintinweb/pi-subagents) agents with settings-driven model/thinking overrides               | `pi install npm:@rackrot/pi-agents`        |
| [`@rackrot/pi-council`](packages/council)             | Second-opinion and multi-model council tools                                                                                         | `pi install npm:@rackrot/pi-council`       |
| [`@rackrot/pi-forgejo-mcp`](packages/forgejo-mcp)     | Connects pi to a forgejo-mcp server with a curated, repo-focused tool set                                                            | `pi install npm:@rackrot/pi-forgejo-mcp`   |
| [`@rackrot/pi-gitignore`](packages/gitignore)         | Create and update `.gitignore` from gitignore.io templates plus custom entries (tool and `/gitignore` command)                       | `pi install npm:@rackrot/pi-gitignore`     |
| [`@rackrot/pi-jj`](packages/jj)                       | Native Jujutsu support: conditional skill, prompt hint, git nudge, confirmations and footer status                                   | `pi install npm:@rackrot/pi-jj`            |
| [`@rackrot/pi-memory`](packages/memory)               | Long-term agent memory in a git-managed Obsidian vault: hybrid search, scoped writes, timed commits, generated overviews             | `pi install npm:@rackrot/pi-memory`        |
| [`@rackrot/pi-mcp-templates`](packages/mcp-templates) | Catalog of MCP server templates (context7, playwright, github, ...) installed into pi's `mcp.json` with `/mcp-add`                   | `pi install npm:@rackrot/pi-mcp-templates` |
| [`@rackrot/pi-wiki`](packages/wiki)                   | Human-readable wiki (Open Knowledge Format) built from session transcripts inside the pi-memory vault                                | `pi install npm:@rackrot/pi-wiki`          |
| [`@rackrot/pi-research`](packages/research)           | Record and search research on packages, frameworks and practices in a local SQLite store, with staleness checks and registry lookups | `pi install npm:@rackrot/pi-research`      |

Rackrot packages keep their configuration in `~/.pi/agent/rackrot/config.json` (global) and `.pi/rackrot.json` (project), either with a `.jsonc` extension if you want comments. Run `/rackrot-config` (from `pi-core`) to edit it. Each package README documents its own keys.

### Notes

- **`pi-core`**: install it alongside everything else. It is where always-on behavior lives and where shared code for the other packages is kept.
- **`pi-skills` + `pi-skill-index`**: 180 skills is a lot of system prompt. Install both and set
  `skillIndex.default` to `title` or `hidden`.
- **`pi-agents`** requires [`@tintinweb/pi-subagents`](https://github.com/tintinweb/pi-subagents).
- [`skill-evals`](packages/skill-evals) is a private dev tool (not published); run it from a checkout. It makes real model calls on your account.
- [`model-aliases`](packages/model-aliases) is deprecated and private (not published or released); [`pi-bifrost`](packages/bifrost) replaces it.
- [`zellij`](packages/zellij) is private and unpublished (version `0.0.0`).

## Try before installing

```bash
pi -e npm:@rackrot/pi-bifrost
```

## Manage

```bash
pi list                                  # installed packages
pi update                                # update all
pi remove npm:@rackrot/pi-<name>
```

## Contributing

```bash
pnpm install
pnpm check                               # biome + tsc
pi -e ./packages/<name>/src/index.ts    # run an extension from source
pi install ./packages/<name>             # install a local checkout
```

To add a package, copy an existing package (e.g. `packages/skill-index`), rename it, and edit the `pi` manifest in its `package.json`. A published package also needs an entry in `release-please-config.json`. If it has settings, add its config fragment to `FRAGMENTS` in `scripts/build-config-schema.ts` and regenerate the schema with `node scripts/build-config-schema.ts` (`--check` exits 1 when `packages/core/schema/rackrot-config.schema.json` is stale).
Host-provided pi libs go in `peerDependencies` (`"*"`), never `dependencies`.
Commits follow Conventional Commits; releases and changelogs are automated by release-please (`.release-please-manifest.json`). See also [docs/subagents.md](docs/subagents.md).
