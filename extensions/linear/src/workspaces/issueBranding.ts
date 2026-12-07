import type { WorkspaceRef } from "./workspaceStore";

export function issueRowIdentity(workspace: WorkspaceRef, issueId: string) {
  return `${workspace.connectionId}:${issueId}`;
}
