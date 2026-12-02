import { type Fragment, obj, record } from "@rackrot/pi-core/config-schema";
import { Type } from "typebox";

const exposure = Type.Union(
	["direct", "codemode", "deferred", "hidden"].map((v) => Type.Literal(v)),
	{
		description:
			"`direct`: tools in the prompt. `codemode`: callable from codemode. `deferred`: found by `tool_search`. `hidden`: not available.",
	},
);

export const forgejoMcpSchema: Fragment = {
	forgejoMcp: obj(
		{
			enabled: Type.Optional(
				Type.Boolean({
					default: false,
					description:
						"Off unless a layer sets it; the global config can hold host and token while each project opts in.",
				}),
			),
			host: Type.Optional(
				Type.String({
					description:
						"Bare hostname serving forgejo-mcp at /mcp, e.g. git.example.com. Nothing happens without it.",
				}),
			),
			token: Type.Optional(
				Type.String({
					default: "${FORGEJO_TOKEN}",
					description: "Access token: a literal, `${ENV}`, or `!command` that prints it.",
				}),
			),
			exposure: Type.Optional(
				Type.Union(exposure.anyOf, {
					default: "deferred",
					description: "How the server's tools are offered.",
				}),
			),
			curate: Type.Optional(
				Type.Boolean({
					default: true,
					description:
						"Hide the tools that are not about repository work (notifications, orgs, teams, webhooks, wiki, time tracking, repo create and fork).",
				}),
			),
			toolExposure: Type.Optional(
				record(
					"^.+$",
					exposure,
					"Per-tool exposure, by tool name or `*` glob; merged over the curated defaults.",
				),
			),
		},
		"The Forgejo MCP server.",
	),
};
