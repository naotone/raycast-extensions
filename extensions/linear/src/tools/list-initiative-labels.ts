import { PaginationOrderBy } from "@linear/sdk";

import { collectFiltered, PageInput } from "./linearUtils";
import { mapPage, serializeLabel } from "./serializers";
import { withLinear } from "./withLinear";

interface Input extends PageInput {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Max results (default 50, max 250) */ limit?: number;
  /** Next page cursor */ cursor?: string;
  /** Sort: createdAt | updatedAt */ orderBy?: "createdAt" | "updatedAt";
  name?: string;
}
const execute = withLinear()(async (input: Input, session) => {
  const name = input.name?.toLowerCase();
  const page = await collectFiltered(
    ({ first, after }) =>
      session.linearClient.initiativeLabels({
        first,
        after,
        orderBy: input.orderBy === "createdAt" ? PaginationOrderBy.CreatedAt : PaginationOrderBy.UpdatedAt,
      }),
    (label) => !name || label.name.toLowerCase().includes(name),
    input,
  );
  return mapPage(page, serializeLabel);
});

export default function listInitiativeLabels(input: Input) {
  return execute(input);
}
