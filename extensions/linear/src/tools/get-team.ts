import { resolveTeam } from "./linearUtils";
import { serializeTeam } from "./serializers";
import { withLinear } from "./withLinear";
interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Team UUID, key, or name */ query: string;
}
const execute = withLinear({
  references: { query: "teams" },
})(async ({ query }: Input, session) => serializeTeam(await resolveTeam(session, query)));

export default function getTeam(input: Input) {
  return execute(input);
}
