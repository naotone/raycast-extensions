import type { PaginationOptions } from "@raycast/utils/dist/types";

import { getProjects, type ProjectResult } from "../api/getProjects";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useProjects(
  teamId?: string,
  config?: { execute?: boolean; searchText?: string; pageSize?: number },
) {
  const { data, error, isLoading, mutate, pagination } = useWorkspacePromise(
    "useProjects",
    (session, teamId?: string, searchText?: string, pageSize?: number) =>
      (pagination: PaginationOptions<ProjectResult[]>) =>
        getProjects(session, {
          teamId,
          searchText,
          after: pagination.cursor,
          first: pageSize,
        }),
    [teamId, config?.searchText, config?.pageSize],
    {
      execute: config?.execute !== false,
      keepPreviousData: true,
    },
  );

  return {
    projects: data,
    isLoadingProjects: (!data && !error) || isLoading,
    projectsError: error,
    mutateProjects: mutate,
    pagination,
  };
}
