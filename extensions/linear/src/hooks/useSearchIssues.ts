import type { PaginationOptions } from "@raycast/utils/dist/types";

import { getLastUpdatedIssues, searchIssues, type IssueResult } from "../api/getIssues";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useSearchIssues(query: string) {
  return useWorkspacePromise(
    "useSearchIssues",
    (session, query: string) =>
      async ({ cursor }: PaginationOptions<IssueResult[]>) => {
        if (!query) {
          const { issues, pageInfo } = await getLastUpdatedIssues(session, cursor);
          return { data: issues ?? [], hasMore: pageInfo?.hasNextPage, cursor: pageInfo?.endCursor };
        }

        const { issues, pageInfo } = await searchIssues(session, query, cursor);
        return { data: issues ?? [], hasMore: pageInfo?.hasNextPage, cursor: pageInfo?.endCursor };
      },
    [query],
  );
}
