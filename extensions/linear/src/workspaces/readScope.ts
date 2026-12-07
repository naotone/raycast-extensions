import type { WorkspaceSnapshot } from "./workspaceStore";

export function readWorkspaces(snapshot: WorkspaceSnapshot, connectionId?: string) {
  if (connectionId === "all") return snapshot.entries;
  if (connectionId) return snapshot.entries.filter((workspace) => workspace.connectionId === connectionId);
  if (snapshot.readMode === "single" && snapshot.active) return [snapshot.active];
  return snapshot.entries;
}
