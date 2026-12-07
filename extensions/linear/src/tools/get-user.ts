import { resolveUser } from "./linearUtils";
import { serializeUser } from "./serializers";
import { withLinear } from "./withLinear";
interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** User ID, name, email, or "me" */ query: string;
}
const execute = withLinear({
  references: { query: "users" },
})(async ({ query }: Input, session) => serializeUser(await resolveUser(session, query)));

export default function getUser(input: Input) {
  return execute(input);
}
