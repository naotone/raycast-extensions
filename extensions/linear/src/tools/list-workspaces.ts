import { workspaces } from "../workspaces/connection";
import { readWorkspaces } from "../workspaces/readScope";

export default async function listWorkspaces() {
  const snapshot = await workspaces.snapshot();
  const scope = readWorkspaces(snapshot);
  return {
    defaultReadScope: scope.length > 1 ? "all" : "single",
    workspaces: snapshot.entries.map(({ id, connectionId, name, urlKey, needsKey }) => ({
      workspaceId: id,
      workspaceConnectionId: connectionId,
      name,
      urlKey,
      selected: scope.length === 1 && scope[0].id === id,
      needsKey,
    })),
  };
}
