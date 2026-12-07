import { getProjectUpdates } from "../api/getProjects";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useProjectUpdates(projectId: string) {
  const { data, error, isLoading, mutate } = useWorkspacePromise("getProjectUpdates", getProjectUpdates, [projectId]);

  return { updates: data, updatesError: error, isLoadingUpdates: isLoading, mutateUpdates: mutate };
}
