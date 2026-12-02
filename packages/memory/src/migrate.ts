import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { writeAtomic } from "./atomic.ts";
import { acquireLease, releaseLease } from "./consolidate.ts";
import { hashText, parseNote, serializeNote } from "./note.ts";
import type { Memory } from "./tools.ts";
import { agentRel, isSharedTier, type Tier, tierDir, walkMarkdown } from "./vault.ts";

const LAYOUT = 2;
const QUESTION =
	"Is the note a preference about how the user wants work done (as opposed to a fact about tools or the environment)?";

const statePath = (m: Memory) => posix.join(agentRel(m.cfg), ".consolidate", "state.json");

function readState(m: Memory): Record<string, unknown> {
	try {
		return JSON.parse(readFileSync(join(m.cfg.root, statePath(m)), "utf8"));
	} catch {
		return {};
	}
}

/**
 * Moves agent notes still loose in the agent folder (layout 1) into `User/` or `Global/`, once per
 * vault: `layoutVersion` in `Agent/.consolidate/state.json` records it. Needs the consolidation lease
 * (skips quietly while another run holds it) and makes one commit, `migrate memory layout v2`.
 * Notes the decision model is unsure about, or all of them without a model, go to Global and are
 * listed in `Global/Inbox/Migration <date>.md` as a plain checklist.
 */
export async function migrateLayout(m: Memory): Promise<string> {
	const done = "layout is already version 2";
	if (readState(m).layoutVersion === LAYOUT) return done;
	const holder = `${process.pid}:migrate`;
	if (!acquireLease(m, holder)) return "another run holds the lease; migration will retry later";
	try {
		await m.sync.pull();
		if (readState(m).layoutVersion === LAYOUT) return done;
		const global = `${tierDir(m.cfg, "global", m.project.slug)}/`;
		const user = `${tierDir(m.cfg, "user", m.project.slug)}/`;
		const loose = walkMarkdown(m.cfg.root, agentRel(m.cfg)).filter(
			(p) => isSharedTier(m.cfg, p) && !p.startsWith(global) && !p.startsWith(user),
		);
		const agent = `${agentRel(m.cfg)}/`;
		const flagged: string[] = [];
		let toUser = 0;
		for (const from of loose) {
			let tier: Tier = "global";
			let reason = "no decision model";
			if (m.decider) {
				try {
					const { title, body } = {
						title: posix.basename(from, ".md"),
						...parseNote(readFileSync(join(m.cfg.root, from), "utf8")),
					};
					const p =
						(
							await m.decider.ask(
								{ note: { title, body: body.slice(0, 600) } },
								{ user: { question: QUESTION } },
							)
						).user ?? 0;
					if (p >= 0.9) tier = "user";
					if (p > 0.1 && p < 0.9) reason = `the decision model was unsure (p=${p.toFixed(2)})`;
					else reason = "";
				} catch (e) {
					reason = `the decision model failed: ${(e as Error).message}`;
				}
			}
			let to = posix.join(tierDir(m.cfg, tier, m.project.slug), from.slice(agent.length));
			if (existsSync(join(m.cfg.root, to))) to = to.replace(/\.md$/, ` ${Date.now()}.md`);
			mkdirSync(join(m.cfg.root, dirname(to)), { recursive: true });
			renameSync(join(m.cfg.root, from), join(m.cfg.root, to));
			m.index.remove(from);
			m.index.indexFile(to);
			m.hashes.delete(from);
			m.sync.mark(from, "migrate");
			m.sync.mark(to, "migrate", true);
			if (tier === "user") toUser++;
			if (reason)
				flagged.push(`- [ ] re-tier? [[${posix.basename(to, ".md")}]] (now Global): ${reason}`);
		}
		const now = new Date().toISOString();
		if (flagged.length) {
			const rel = posix.join(global, "Inbox", `Migration ${now.slice(0, 10)}.md`);
			const text = serializeNote(
				{ type: "reference", created: now, updated: now, source: "migrate" },
				`# Migration ${now.slice(0, 10)}\n\nMoved to Global/; move any that are user preferences to User/ by hand.\n\n${flagged.join("\n")}`,
			);
			mkdirSync(join(m.cfg.root, dirname(rel)), { recursive: true });
			writeAtomic(
				join(m.cfg.root, rel),
				text,
				existsSync(join(m.cfg.root, rel))
					? hashText(readFileSync(join(m.cfg.root, rel), "utf8"))
					: null,
			);
			m.index.indexFile(rel);
			m.sync.mark(rel, "migrate");
		}
		const state = statePath(m);
		writeAtomic(
			join(m.cfg.root, state),
			JSON.stringify({ ...readState(m), layoutVersion: LAYOUT }),
		);
		m.sync.mark(state, "migrate");
		await m.sync.commit("migrate memory layout v2");
		m.index.sync();
		return `migrated ${loose.length} notes (${toUser} to User, ${loose.length - toUser} to Global, ${flagged.length} flagged)`;
	} finally {
		releaseLease(m, holder);
	}
}
