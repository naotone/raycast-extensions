import { useWorkspacePromise } from "./useWorkspacePromise";

export default function useUsers(query: string = "") {
  const { data, error, isLoading } = useWorkspacePromise(
    "useUsers",
    async (session, contains: string) => {
      const users = await session.linearClient.users(
        contains.trim().length > 0 ? { filter: { name: { containsIgnoreCase: contains } } } : undefined,
      );
      return { users: users?.nodes ?? [], hasMoreUsers: !!users?.pageInfo?.hasNextPage };
    },
    [query],
  );

  return {
    users: data?.users,
    supportsUserTypeahead: query.trim().length > 0 || data?.hasMoreUsers,
    usersError: error,
    isLoadingUsers: (!data && !error) || isLoading,
  };
}
