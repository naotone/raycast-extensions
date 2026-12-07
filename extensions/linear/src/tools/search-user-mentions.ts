import { PaginationOrderBy } from "@linear/sdk";

import { getUserMentionIcon } from "../helpers/mentionIcons";
import { getUserMentionFilter, toUserMentions } from "../helpers/mentions";

import { searchWorkspaceMentions } from "./workspaceMentions";

interface Input {
  /** Linear organization ID from list-workspaces. Omit to use the configured read scope. */
  workspaceId?: string;
  /** What the user typed in the Users mention search, empty for the default list. */
  query: string;
}

export default function searchUserMentions({ query, workspaceId }: Input) {
  return searchWorkspaceMentions(workspaceId, async (session) => {
    const users = await session.linearClient.users({
      first: 50,
      orderBy: PaginationOrderBy.UpdatedAt,
      filter: getUserMentionFilter(query),
    });
    return toUserMentions(session.workspace.id, users.nodes, getUserMentionIcon);
  });
}
