import { PaginationOrderBy } from "@linear/sdk";

import { collectFiltered, PageInput, resolveTeam } from "./linearUtils";
import { mapPage, serializeUser } from "./serializers";
import { withLinear } from "./withLinear";

interface Input extends PageInput {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Max results (default 50, max 250) */ limit?: number;
  /** Next page cursor */ cursor?: string;
  /** Sort: createdAt | updatedAt */ orderBy?: "createdAt" | "updatedAt";
  /** Filter by name or email */ query?: string;
  /** Team name or ID */ team?: string;
}
const execute = withLinear({ references: { team: "teams" } })(async (input: Input, session) => {
  const team = input.team ? await resolveTeam(session, input.team) : undefined;
  const query = input.query?.toLowerCase();
  const page = await collectFiltered(
    ({ first, after }) =>
      team
        ? team.members({ first, after })
        : session.linearClient.users({
            first,
            after,
            orderBy: input.orderBy === "createdAt" ? PaginationOrderBy.CreatedAt : PaginationOrderBy.UpdatedAt,
          }),
    (user) => !query || `${user.name} ${user.displayName} ${user.email}`.toLowerCase().includes(query),
    input,
  );
  return mapPage(page, serializeUser);
});

export default function listUsers(input: Input) {
  return execute(input);
}
