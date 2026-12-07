import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useStates(teamId?: string, config?: { execute?: boolean }) {
  const {
    data: states,
    error: statesError,
    isLoading: isLoadingStates,
  } = useWorkspacePromise(
    "useStates",
    async (session, teamId: string | undefined) => {
      const states = await session.linearClient.workflowStates({ filter: { team: { id: { eq: teamId } } } });
      return states.nodes.sort((a, b) => a.position - b.position);
    },
    [teamId],
    {
      initialData: [],
      execute: config?.execute !== false,
    },
  );

  return { states, isLoadingStates, statesError };
}
