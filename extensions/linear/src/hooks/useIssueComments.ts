import { Issue } from "@linear/sdk";

import { getComments } from "../api/getIssues";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useIssueComments(issueId: Issue["id"]) {
  const { data, error, isLoading, mutate } = useWorkspacePromise("getComments", getComments, [issueId]);

  return { comments: data, commentsError: error, isLoadingComments: isLoading, mutateComments: mutate };
}
