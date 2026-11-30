import type { Level } from "./config.ts";

const TEMPLATE = `When you delegate with Agent, the child has none of your context, so make the prompt self-contained:
- Goal and why it matters.
- Expected output: what to return and in what shape (findings with file:line, a diff summary, pass/fail).
- Context the child lacks: relevant files, decisions already made, constraints.
- Boundaries: what to touch and what not to touch.
Independent tasks go out in parallel, in the background, launched in one message. Do not repeat work you delegated. Subagents cannot ask the user questions; route open ones through this thread. Reports are claims, not proof: spot-check anything load-bearing and check diffs and test results before reporting done. Do not default to a fixed explore, plan, implement, test, audit pipeline; use only the steps that earn their cost.

Choosing an agent:
- Explore: only when a search spans more than ~5 files or an unfamiliar area.
- research-analyst for multi-source research; docs-lookup for a single library lookup.
- Plan: only when a change spans many files or has several viable approaches.
- general-purpose: only for independent slices with disjoint file sets, never for sequential or overlapping work.
- test-runner: only for long or noisy suites.
- reviewer / security-auditor: for a substantial or risky diff after tests pass; skip small or mechanical diffs.`;

const ROLE: Record<Exclude<Level, "off">, string> = {
	lean: `Work in this thread by default: a subagent starts with no context, re-reads files, and adds cost and latency. Delegate only for parallelism (independent pieces that can run concurrently), output volume (thousands of lines where only the conclusion matters, such as broad sweeps, long logs, multi-source research) or isolation (a long investigation that would bury this context). Stay here for a known file, a small sequential change, a quick command or a one-to-two-call lookup. When unsure, do not delegate.`,
	delegate: `Prefer subagents for any self-contained, multi-step task: investigation, implementation, review, test runs. Do trivial work yourself (a known file, a one-line change) and do the final integration and verification yourself.`,
	orchestrator: `You are an orchestrator. Plan, delegate, and verify; subagents do the investigation and the implementation. Do the work yourself only when delegating would clearly cost more than doing it, and then only for something small. Keep your context for the plan, the decisions and the results.`,
	strict: `You are only an orchestrator. File-reading, editing and shell tools are not available to you, so every investigation and change goes through a subagent. Break the task down, delegate each piece, verify what comes back by delegating a check, and report to the user.`,
};

/** The prompt section for a level. */
export const sectionFor = (level: Exclude<Level, "off">) => `${ROLE[level]}\n\n${TEMPLATE}`;

/** Why a denied tool call was refused in `strict`. */
export const denyReason = (tool: string) =>
	`${tool} is not available in this session (orchestration level "strict"). Delegate it with the Agent tool.`;
