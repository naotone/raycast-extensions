import { getTeams } from "../api/getTeams";

import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useTeams(query: string = "") {
  const { data, error, isLoading } = useWorkspacePromise("getTeams", getTeams, [query]);

  return {
    teams: data?.teams,
    org: data?.organization,
    teamsError: error,
    isLoadingTeams: (!data && !error) || isLoading,
    supportsTeamTypeahead: query.trim().length > 0 || data?.hasMoreTeams,
  };
}
