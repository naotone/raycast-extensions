import { getInitiatives } from "../api/initiatives";

import { useWorkspacePromise } from "./useWorkspacePromise";

export function useInitiatives() {
  const { data, error, isLoading, mutate } = useWorkspacePromise("getInitiatives", getInitiatives, [], {
    failureToastOptions: { title: "Failed to load initiatives" },
    keepPreviousData: true,
  });

  return {
    initiatives: data,
    initiativesError: error,
    isLoadingInitiatives: (!data && !error) || isLoading,
    mutateInitiatives: mutate,
  };
}
