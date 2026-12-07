import { getIssueDetail, IssueResult, IssueDetailResult } from "../api/getIssues";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useIssueDetail(existingIssue: IssueResult) {
  const issueId = existingIssue.id;

  const { data, error, isLoading, mutate } = useWorkspacePromise("getIssueDetail", getIssueDetail, [issueId], {
    initialData: {
      ...existingIssue,
      description: "",
    } as IssueDetailResult,
  });

  return { issue: data, issueError: error, isLoadingIssue: isLoading, mutateDetail: mutate };
}
