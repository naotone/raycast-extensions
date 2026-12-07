import { getCustomViews, getCustomViewIssues, CustomViewResult } from "../api/getCustomViews";
import { IssueResult } from "../api/getIssues";

import { useWorkspacePromise } from "./useWorkspacePromise";

export function useCustomViews() {
  const { data, error, isLoading } = useWorkspacePromise("getCustomViews", getCustomViews, []);

  return { customViews: data, customViewsError: error, isLoadingCustomViews: isLoading };
}

export function useCustomViewIssues(viewId: string) {
  const { data, error, isLoading, mutate } = useWorkspacePromise("getCustomViewIssues", getCustomViewIssues, [viewId], {
    execute: !!viewId,
  });

  return {
    issues: data,
    issuesError: error,
    isLoadingIssues: isLoading,
    mutateList: mutate,
  };
}

export type { CustomViewResult, IssueResult };
