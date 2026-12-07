import type { WorkspaceSession } from "../workspaces/connection";
import { readWorkspaceGroups, type WorkspaceReadResult } from "../workspaces/workspaceReads";

type Mention = { title: string; description?: string; uri: string; icon: string };

export function mergeWorkspaceMentions(groups: WorkspaceReadResult<Mention[]>[]) {
  if (groups.length === 1) return groups[0].data ?? [];
  const merged: Mention[] = [];
  const length = Math.max(0, ...groups.map((group) => group.data?.length ?? 0));
  for (let index = 0; index < length && merged.length < 50; index++) {
    for (const { workspace, data } of groups) {
      const mention = data?.[index];
      if (mention && merged.length < 50) {
        merged.push({ ...mention, description: [mention.description, workspace.name].filter(Boolean).join(" • ") });
      }
    }
  }
  return merged;
}

export async function searchWorkspaceMentions(
  workspaceId: string | undefined,
  load: (session: WorkspaceSession) => Promise<Mention[]>,
) {
  const groups = await readWorkspaceGroups(load, {
    respectDefault: true,
    workspaceIds: workspaceId ? [workspaceId] : undefined,
  });
  if (groups.length && groups.every((group) => group.error)) throw groups[0].error;
  return mergeWorkspaceMentions(groups);
}
