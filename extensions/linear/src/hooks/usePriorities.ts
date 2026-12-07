import { useWorkspacePromise } from "./useWorkspacePromise";

export default function usePriorities() {
  const { data, error, isLoading } = useWorkspacePromise(
    "usePriorities",
    (session) => session.linearClient.issuePriorityValues,
    [],
    { initialData: [] },
  );

  return { priorities: data, prioritiesError: error, isLoadingPriorities: (!data && !error) || isLoading };
}
