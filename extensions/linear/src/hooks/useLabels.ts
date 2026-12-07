import { getLabels } from "../api/getLabels";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useLabels(teamId?: string, config?: { execute?: boolean }) {
  const { data, error, isLoading } = useWorkspacePromise("getLabels", getLabels, [teamId], {
    execute: config?.execute !== false && !!teamId,
  });

  return { labels: data, labelsError: error, isLoadingLabels: (!data && !error) || isLoading };
}
