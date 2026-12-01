---
name: lightpanda-cli
description: 'Uses the `lightpanda` command line: `fetch` to dump a page as markdown, HTML, semantic tree, structured data, PNG or PDF with JS executed; `serve` for a CDP/WebDriver endpoint that Puppeteer, Playwright or chromedp connect to; `agent` and `run` for LLM-recorded, replayable scripts; and the wait, strip, proxy, cookie and blocking flags. Use whenever a task fetches or scrapes a web page from the shell, needs rendered JavaScript content without a full browser, mentions lightpanda, or must connect browser automation to `lightpanda serve`. Not for the MCP tools (`lightpanda-mcp`).'
---

# Lightpanda CLI

Check the installed build first: `lightpanda version`, `lightpanda help <command>`. Flags change between releases; trust help output over this file. No rendering: use a full browser for visual checks.

## fetch

```sh
lightpanda fetch --dump markdown https://example.com
lightpanda fetch --dump markdown --strip-mode clutter --dump-max-bytes 50000 URL
lightpanda fetch --dump semantic_tree_text URL     # compact tree for agents
lightpanda fetch --dump structured_data URL        # JSON-LD, OpenGraph, meta
lightpanda fetch --dump html --dump-selector 'main article' URL
lightpanda fetch --json --dump markdown URL1 URL2  # several URLs need --json
```

- `--dump` values: `html`, `markdown`, `pdf`, `png`, `semantic_tree`, `semantic_tree_text`, `structured_data`. Without `--dump` nothing is printed.
- `markdown` does not combine with `--dump-selector`, `--wait-selector`, `--wait-script` or `--inject-script` (use `html` for those).
- Pages that fill in after load: `--wait-until networkidle` or `settled`, or `--wait-selector '.loaded'` / `--wait-script 'window.ready'`. Default is `load`, then up to `--wait-ms 5000`.
- Hung pages: `--terminate-ms 20000` kills runaway scripts; `--wait-ms` only stops waiting.
- Output size: `--dump-max-bytes N` appends `[truncated]`; `--strip-mode clutter|shell|js|css|ui|invisible` (repeatable) removes page chrome.
- Scripts: `--fail-on-http-error` exits 22 on status >= 400 (the dump is still written); without it a 404 page exits 0. `--json` gives an `error` field per URL and exits 1 if any URL failed.
- Auth and session: `--cookie file` (JSON or Netscape cookies.txt), `--cookie-jar file`, `--http-header 'Name: Value'` (repeatable).

## Common options (fetch, serve, mcp, agent)

- Safety on untrusted URLs: `--block-private-networks`, `--block-cidrs`, `--obey-robots`, `--http-max-response-size`.
- Speed and noise: `--block-urls '*doubleclick*'`, `--adblock-lists easylist.txt`, `--http-cache-dir DIR`.
- Network: `--http-proxy URL`, `--http-timeout ms`, `--user-agent-suffix`. `--user-agent` may not contain "Mozilla".
- Sub-resources are not loaded by default in `fetch`/`serve`; add `--load-resources stylesheet` (needed for visibility checks) or `image`, `iframe`, `worker`.
- Debug: `--log-level info|debug`, `--log-format pretty`. Logs go to stderr.

## serve (CDP / WebDriver)

```sh
lightpanda serve --host 127.0.0.1 --port 9222
```

Connect with `puppeteer.connect({ browserWSEndpoint: 'ws://127.0.0.1:9222' })` or Playwright `chromium.connectOverCDP('ws://127.0.0.1:9222')`. `--protocol webdriver` serves WebDriver BiDi (repeatable to serve both). Keep it on loopback or `--unix-socket`; a browser that anyone can reach is an SSRF proxy. Browser Origin headers are rejected unless listed in `--remote-allow-origins`. Playwright and Puppeteer features beyond what Lightpanda implements fail at call time; fall back to Chromium for those.

## agent and run

- `lightpanda agent --task "..." --save out.js` has an LLM drive the browser and saves a replayable script (needs a provider key from env, e.g. `ANTHROPIC_API_KEY`; `--provider`, `--model`).
- `lightpanda run out.js` replays it with no LLM and no key. Scripts can contain `evaluate(...)` that runs arbitrary JS in the page: read a script before running one you did not produce.
- `lightpanda agent --no-llm` is a slash-command REPL.

## Install

Release binaries and Docker image are on https://lightpanda.io/docs/open-source/installation. Nightly builds are less stable; pin for CI.
