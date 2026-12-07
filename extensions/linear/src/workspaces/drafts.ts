import { connectWorkspace, workspaces } from "./connection";
import { workspaceQueue } from "./workspacePages";
import { workspaceRef, type WorkspaceRef } from "./workspaceStore";

type Kind = "issue" | "project";
type DraftValues = { teamId?: string; teamIds?: string[]; title?: string; name?: string; description?: string };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function workspaceDraftKey(kind: Kind) {
  return `create-${kind}-draft`;
}

export function workspaceDraftName(kind: Kind, stored?: string) {
  if (!stored) return undefined;
  try {
    const values = JSON.parse(stored) as DraftValues | null;
    if (!values) return undefined;
    const name = kind === "issue" ? values.title : values.name;
    return name?.trim() || `Untitled ${kind} draft`;
  } catch {
    return undefined;
  }
}

export async function recoverLegacyDraft<T extends DraftValues>(
  kind: Kind,
  values: T,
): Promise<{
  workspace?: WorkspaceRef;
  values: Partial<T>;
}> {
  const teamIds = kind === "issue" ? [values.teamId] : (values.teamIds ?? []);
  if (teamIds.length && teamIds.every((id): id is string => typeof id === "string" && uuid.test(id))) {
    const { entries } = await workspaces.snapshot();
    const run = workspaceQueue();
    const matches = await Promise.all(
      entries.map((workspace) =>
        run(async () => {
          try {
            const { linearClient } = await connectWorkspace(workspace);
            const teams = await Promise.all(teamIds.map((id) => linearClient.team(id)));
            return teams.every((team, index) => team?.id === teamIds[index]) ? workspace : undefined;
          } catch {
            return undefined;
          }
        }),
      ),
    );
    const verified = matches.filter((workspace) => workspace !== undefined);
    if (verified.length === 1) return { workspace: workspaceRef(verified[0]), values };
  }
  const text =
    kind === "issue"
      ? { title: values.title, description: values.description }
      : { name: values.name, description: values.description };
  return { values: text as Partial<T> };
}
