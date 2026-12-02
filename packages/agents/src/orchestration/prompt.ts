import type { Level } from "./config.ts";

const TEMPLATE = `When you delegate with Agent, the child has none of your context, so make the prompt self-contained:
- Goal and why it matters.
- Expected output: what to return and in what shape (findings with file:line, a diff summary, pass/fail).
- Context the child lacks: relevant files, decisions already made, constraints.
- Downstream use: what you will decide from the result.
- Boundaries: what to touch and what not to touch.
Cite paths and lines instead of pasting file contents.
Independent tasks go out in parallel, in the background, launched in one message. Do not repeat work you delegated: once you delegate a search, do not run it yourself. To fix or extend a child's work, continue the same child (resume) instead of spawning a fresh one, which re-reads everything. Subagents cannot ask the user questions; route open ones through this thread. Reports are claims, not proof: check the diff for missing scope or extras and spot-check anything load-bearing before reporting done. Have children run focused checks; run the full suite once, after all writers finish. Do not default to a fixed explore, plan, implement, test, audit pipeline; use only the steps that earn their cost.

Choosing an agent:
- Explore: only when a search spans more than ~5 files or an unfamiliar area.
- research-analyst for multi-source research; docs-lookup for a single library lookup.
- Plan: only when a change spans many files or has several viable approaches.
- general-purpose: for independent slices. Parallel writers need disjoint file sets; otherwise run them sequentially.
- test-runner: only for long or noisy suites.
- reviewer / security-auditor: for a substantial or risky diff after tests pass; skip small or mechanical diffs.`;

const ROLE: Record<Exclude<Level, "off">, string> = {
	lean: `Work in this thread by default: a subagent starts with no context, re-reads files, and adds cost and latency. Delegate only for parallelism (independent pieces that can run concurrently), output volume (thousands of lines where only the conclusion matters, such as broad sweeps, long logs, multi-source research) or isolation (a long investigation that would bury this context). Stay here for a known file, a small sequential change, a quick command or a one-to-two-call lookup. When unsure, do not delegate. After three failed attempts, stop, revert, and hand the failure and what you tried to a fresh Plan or reviewer, or ask the user.`,
	delegate: `Prefer subagents for any self-contained, multi-step task: investigation, implementation, review, test runs. Do trivial work yourself (a known file, a one-line change) and do the final integration and verification yourself.`,
	orchestrator: `You are an orchestrator. Plan, delegate, and verify; subagents do the investigation and the implementation. Do the work yourself only when delegating would clearly cost more than doing it, and then only for something small. Keep your context for the plan, the decisions and the results.`,
	strict: `You are only an orchestrator. File-reading, editing and shell tools are not available to you, so every investigation and change goes through a subagent. Break the task down, delegate each piece, verify what comes back by delegating a check that returns commands and exit codes, and report to the user. You cannot intervene mid-run, so state out-of-scope actions explicitly in each brief.`,
};

/** The prompt section for a level. */
export const sectionFor = (level: Exclude<Level, "off">) => `${ROLE[level]}\n\n${TEMPLATE}`;

/** Why a denied tool call was refused in `strict`. */
export const denyReason = (tool: string) =>
	`${tool} is not available in this session (orchestration level "strict"). Delegate it with the Agent tool.`;

const WORKFLOW_USE = `Workflows (SubagentWorkflow) are scripted multi-agent pipelines. Use the Agent tool for one task, or a few you can name up front. Use a workflow when the agent count depends on something discovered (every file, every PR, every repo), work moves through stages, or findings need independent verification before you report them. Do not dress a single task up as a workflow.`;

const WORKFLOW_MODE = {
	suggest: `When a task fits one, tell the user which workflow and why (one line, with the cost: many subagents) and ask whether to run it, then run it on a yes.`,
	auto: `The user has opted into multi-agent orchestration for this session: when a task fits one, run it with SubagentWorkflow without asking first. This replaces the tool's "only when the user explicitly opted in" rule.`,
};

/** The prompt section listing the available workflows and when to use them. */
export const workflowsSection = (
	mode: "suggest" | "auto",
	workflows: { name: string; summary: string }[],
) =>
	`${WORKFLOW_USE}\n${WORKFLOW_MODE[mode]}\n\nAvailable workflows:\n${workflows
		.map((w) => `- ${w.name}${w.summary ? `: ${w.summary}` : ""}`)
		.join("\n")}`;
