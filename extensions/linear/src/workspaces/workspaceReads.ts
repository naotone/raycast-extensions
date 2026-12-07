import { connectWorkspace, workspaces, type WorkspaceSession } from "./connection";
import { readWorkspaces } from "./readScope";
import { workspaceQueue } from "./workspacePages";
import type { Workspace } from "./workspaceStore";

export type WorkspaceReadResult<T> = { workspace: Workspace; data?: T; error?: Error };

export async function readWorkspaceGroups<T>(
  load: (session: WorkspaceSession) => Promise<T>,
  options: { workspaceIds?: string[]; respectDefault?: boolean } = {},
): Promise<WorkspaceReadResult<T>[]> {
  const snapshot = await workspaces.snapshot();
  const scope = options.workspaceIds?.map((id) => id.trim().toLowerCase());
  const entries = scope
    ? snapshot.entries.filter((workspace) => scope.includes(workspace.id))
    : options.respectDefault
      ? readWorkspaces(snapshot)
      : snapshot.entries;
  if (scope?.some((id) => !entries.some((workspace) => workspace.id === id))) {
    throw new Error("A requested Linear workspace is disconnected or unknown. Use list-workspaces.");
  }
  const run = workspaceQueue();
  return Promise.all(
    entries.map((workspace) =>
      run(async (): Promise<WorkspaceReadResult<T>> => {
        try {
          return { workspace, data: await load(await connectWorkspace(workspace)) };
        } catch (error) {
          return { workspace, error: error instanceof Error ? error : new Error(String(error)) };
        }
      }),
    ),
  );
}
