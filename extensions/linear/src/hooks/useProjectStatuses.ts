import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useProjectStatuses() {
  const { data: states, isLoading: isLoadingStates } = useWorkspacePromise(
    "useProjectStatuses",
    async (session) => {
      const states = await session.linearClient.projectStatuses();
      return states.nodes.sort((a, b) => a.position - b.position);
    },
    [],
  );

  return { states, isLoadingStates };
}
