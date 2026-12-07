import { getIssueTemplates } from "../api/getIssueTemplates";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useIssueTemplates(teamId?: string, config?: { execute?: boolean }) {
  const { data, error, isLoading } = useWorkspacePromise("getIssueTemplates", getIssueTemplates, [teamId], {
    execute: config?.execute !== false && !!teamId,
  });

  return { issueTemplates: data, issueTemplatesError: error, isLoadingIssueTemplates: (!data && !error) || isLoading };
}
