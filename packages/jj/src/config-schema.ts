import { type Fragment, obj } from "@rackrot/pi-core/config-schema";
import { Type } from "typebox";

const guard = (description: string) => Type.Optional(Type.Boolean({ default: true, description }));

export const jjSchema: Fragment = {
	jj: obj(
		{
			guards: Type.Optional(
				obj(
					{
						gitNudge: guard("Block the first send of a git command in a jj repo."),
						confirmPush: guard("Ask before `jj git push`."),
						confirmOpRewrite: guard("Ask before `jj op restore` and `jj op abandon`."),
						confirmDestructive: guard("Ask before `jj util gc` and `jj workspace forget`."),
						confirmIgnoreImmutable: guard("Ask before `--ignore-immutable`."),
						blockIgnoreWorkingCopy: guard("Block `--ignore-working-copy` on mutating jj commands."),
					},
					"Which bash guards run in a jj repository. All on by default.",
				),
			),
		},
		"Jujutsu (jj) support.",
	),
};
