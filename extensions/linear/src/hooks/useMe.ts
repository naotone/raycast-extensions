import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useMe() {
  const { data, error, isLoading } = useWorkspacePromise("useMe", (session) => session.linearClient.viewer, []);

  return { me: data, meError: error, isLoadingMe: (!data && !error) || isLoading };
}
