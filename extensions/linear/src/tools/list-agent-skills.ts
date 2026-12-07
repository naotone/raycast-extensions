import { PaginationOrderBy } from "@linear/sdk";

import { collect } from "./linearUtils";
import { mapPage, serializeAgentSkill } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Max results (default 50, max 250). */
  limit?: number;
  /** Next page cursor. */
  cursor?: string;
  /** Results sort order. */
  orderBy?: "createdAt" | "updatedAt";
}

const execute = withLinear()(async (input: Input, session) => {
  const page = await collect(
    ({ first, after }) =>
      session.linearClient.agentSkills({
        first,
        after,
        orderBy: input.orderBy === "createdAt" ? PaginationOrderBy.CreatedAt : PaginationOrderBy.UpdatedAt,
      }),
    input,
  );
  return mapPage(page, serializeAgentSkill);
});

export default function listAgentSkills(input: Input) {
  return execute(input);
}
