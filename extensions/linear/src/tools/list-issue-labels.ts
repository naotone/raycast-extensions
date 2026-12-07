import { PaginationOrderBy } from "@linear/sdk";

import { collectFiltered, PageInput, resolveTeam } from "./linearUtils";
import { mapPage, serializeLabel } from "./serializers";
import { withLinear } from "./withLinear";

interface Input extends PageInput {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Max results (default 50, max 250) */ limit?: number;
  /** Next page cursor */ cursor?: string;
  /** Sort: createdAt | updatedAt */ orderBy?: "createdAt" | "updatedAt";
  name?: string;
  team?: string;
}
const execute = withLinear({ references: { team: "teams" } })(async (input: Input, session) => {
  const teamId = input.team ? (await resolveTeam(session, input.team)).id : undefined;
  const name = input.name?.toLowerCase();
  const page = await collectFiltered(
    ({ first, after }) =>
      session.linearClient.issueLabels({
        first,
        after,
        orderBy: input.orderBy === "createdAt" ? PaginationOrderBy.CreatedAt : PaginationOrderBy.UpdatedAt,
      }),
    (label) => (!name || label.name.toLowerCase().includes(name)) && (!teamId || label.teamId === teamId),
    input,
  );
  return mapPage(page, serializeLabel);
});

export default function listIssueLabels(input: Input) {
  return execute(input);
}
