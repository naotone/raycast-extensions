import { IssueResult } from "../api/getIssues";
import type { LinearClients } from "../api/linearClient";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useIssues<T>(
  name: string,
  fetcher: (session: LinearClients, ...args: T[]) => Promise<IssueResult[] | undefined>,
  args: T[] = [],
  config?: { execute?: boolean; keepPreviousData?: boolean },
) {
  const { data, error, isLoading, mutate } = useWorkspacePromise(name, fetcher, args, config);

  return { issues: data, issuesError: error, isLoadingIssues: isLoading, mutateList: mutate };
}
