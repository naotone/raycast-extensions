import { getMilestones } from "../api/getMilestones";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useMilestones(projectId?: string, config?: { execute?: boolean }) {
  const { data, error, isLoading, mutate } = useWorkspacePromise("getMilestones", getMilestones, [projectId], {
    execute: config?.execute !== false,
  });

  return {
    milestones: data,
    isLoadingMilestones: (!data && !error) || isLoading,
    milestonesError: error,
    mutateMilestones: mutate,
  };
}
