import { searchIssues } from "../api/getIssues";

import { collect, CursorPageInput } from "./linearUtils";
import { json } from "./serializers";
import { withLinear } from "./withLinear";

interface Input extends CursorPageInput {
  /** Linear organization ID from list-workspaces. Defaults to the selected workspace. */
  workspaceId?: string;
  /** Max results (default 50, max 250) */ limit?: number;
  /** Next page cursor */ cursor?: string;
  /** The query to search for. Only use plain text: it doesn't support any operators */
  query: string;
}

const execute = withLinear()(async (input: Input, session) => {
  return json(
    await collect(async ({ first, after }) => {
      const result = await searchIssues(session, input.query, after, first);
      return {
        nodes: result.issues ?? [],
        pageInfo: result.pageInfo ?? { hasNextPage: false },
      };
    }, input),
  );
});

export default function fullTextSearchIssues(input: Input) {
  return execute(input);
}
