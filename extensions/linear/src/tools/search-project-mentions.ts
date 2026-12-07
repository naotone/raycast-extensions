import { getMentionProjects } from "../api/getProjects";
import { getProjectMentionIcon } from "../helpers/mentionIcons";
import {
  ACTIVE_PROJECT_MENTION_FILTER,
  MY_PROJECT_MENTION_FILTER,
  getProjectMentionFilter,
  mergeMentionProjects,
  toProjectMentions,
} from "../helpers/mentions";

import { searchWorkspaceMentions } from "./workspaceMentions";

interface Input {
  /** Linear organization ID from list-workspaces. Omit to use the configured read scope. */
  workspaceId?: string;
  /** What the user typed in the Projects mention search, empty for your active projects. */
  query: string;
}

/**
 * A typed query searches every project in the workspace by name. The empty query lists the active
 * projects you lead or are a member of first, then fills up with the workspace's other recently
 * updated active projects, so the default list is useful even for someone on no project.
 */
export default function searchProjectMentions({ query, workspaceId }: Input) {
  return searchWorkspaceMentions(workspaceId, async (session) => {
    if (query.trim()) {
      return toProjectMentions(
        session.workspace.id,
        await getMentionProjects(session, getProjectMentionFilter(query)),
        getProjectMentionIcon,
      );
    }
    const [mine, active] = await Promise.all([
      getMentionProjects(session, MY_PROJECT_MENTION_FILTER),
      getMentionProjects(session, ACTIVE_PROJECT_MENTION_FILTER),
    ]);
    return toProjectMentions(session.workspace.id, mergeMentionProjects(mine, active), getProjectMentionIcon);
  });
}
