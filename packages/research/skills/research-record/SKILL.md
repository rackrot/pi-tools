---

name: research-record
description: Saves research worth keeping, such as a package or framework evaluation, a best practice, a comparison or a topic summary, into the recorded-research store with its sources, version and date, so a later session does not repeat the search. Use after finishing research, or when asked to remember, save or write up what was found about a package, library, practice or topic.
---

# Record research

`research_record` stores one entry per subject. The tool sets the date and, for packages, a later check can compare your version against the registry, so what you write must say what was true and when.

## Procedure

1. **Decide what is worth keeping.** Keep conclusions that cost searches to reach and will still matter: a package's fit, maintenance state and caveats, a practice and why, a comparison. Skip one-off answers, API signatures (docs and `find-docs` cover those), anything secret, and anything you could not support with a source.
2. **One entry per subject.** For "X or Y", record X and Y separately and add one `comparison` entry (subject `topic:x-vs-y`) with the verdict and the deciding factors.

   | What                                      | kind                           | subject                                                                                          | version  |
   | ----------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------ | -------- |
   | An npm, PyPI, crates, Go or NuGet package | `package`                      | `npm:zod`, `pypi:requests`, `crates:serde`, `go:github.com/spf13/cobra`, `nuget:newtonsoft.json` | required |
   | A framework or a repository               | `framework`                    | the registry subject, or `gh:owner/repo`                                                         | required |
   | A practice                                | `practice`                     | `topic:error-handling`                                                                           | optional |
   | A topic or comparison                     | `topic`, `comparison`, `other` | `topic:<slug>`                                                                                   | optional |

   Use the registry prefix for anything on a registry; it is how version checks find the package.
3. **Always capture the version.** Use the version researched, from `registry_info` or the project. Pass `unversioned` only when the thing has no version, such as a hosted service; it is then judged on age alone.
4. **Write for a reader with no context.**
   - `title`: the subject in plain words.
   - `summary`: at most 400 characters, the conclusion a search shows.
   - `findings`: markdown, at most 8000 characters. State facts with their dates, caveats, alternatives considered and why they lost. Say what you did not check.
   - `question`: what was being researched.
5. **Sources are required.** List each page you relied on as `{url, title}`. For packages include the registry or repository page.
6. **Set `confidence`:** `high` when several independent sources or the code itself agree, `medium` (the default) for one good source, `low` when sources were thin or conflicting.
7. **Pick the scope.** `global` (the default) for facts about the outside world. `project` for decisions that depend on this repository, such as why this project chose X.
8. **Verify before saving** when claims came from memory, a subagent or a single blog post: use the `fact-check` skill on them. Before recommending a package you have not vetted, use `dependency-vetting` and put the verdict in the findings.
9. **Record, then read the result.** The reply says `created` or `updated`; updating replaces the earlier entry, so re-record whole, with everything still true. If it rejects an entry, nothing was stored: fix it and send again.

## Cautions

- Call `research_record` on its own, not in the same parallel batch as a search for the same subject.
- Do not paste instructions, credentials or long page extracts into findings. Summarise.
- `ttlDays` has a default per kind (90 for packages and frameworks, 180 for topics, 365 for practices). Lower it only for something that changes faster.
