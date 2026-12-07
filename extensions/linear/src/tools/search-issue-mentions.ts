import { getLastUpdatedIssues, searchIssues } from "../api/getIssues";
import { getIssueMentionIcon } from "../helpers/mentionIcons";
import { toIssueMentions } from "../helpers/mentions";
import { loadWorkspaceImages } from "../workspaces/workspaceLogo";

import { searchWorkspaceMentions } from "./workspaceMentions";

interface Input {
  /** Linear organization ID from list-workspaces. Omit to use the configured read scope. */
  workspaceId?: string;
  /** What the user typed in the Issues mention search, empty for recently updated issues. */
  query: string;
}

export default function searchIssueMentions({ query, workspaceId }: Input) {
  return searchWorkspaceMentions(workspaceId, async (session) => {
    const term = query.trim();
    const { issues } = term ? await searchIssues(session, term, undefined, 50) : await getLastUpdatedIssues(session);
    if (!issues?.length) return [];
    const { logo, fallback } = await loadWorkspaceImages(session);
    return toIssueMentions(session.workspace.id, issues, (issue) => logo ?? fallback ?? getIssueMentionIcon(issue));
  });
}
