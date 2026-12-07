import { checkReference, matchesWorkspace, type WorkspaceReference } from "./references";
import type { WorkspaceSnapshot } from "./workspaceStore";

export function chooseQuickWorkspace(
  snapshot: WorkspaceSnapshot,
  workspaceArgument?: string,
  reference?: WorkspaceReference,
) {
  const explicit = workspaceArgument?.trim().toLowerCase();
  if (explicit) {
    const matches = snapshot.entries.filter((workspace) => workspace.id === explicit || workspace.urlKey === explicit);
    if (matches.length !== 1) throw new Error("Choose a connected Linear workspace by its organization ID or URL key.");
    if (reference) checkReference(reference, matches[0]);
    return matches[0];
  }
  if (reference) {
    const matches = snapshot.entries.filter((workspace) => matchesWorkspace(reference, workspace));
    if (matches.length !== 1) throw new Error("The Linear reference belongs to an unknown or disconnected workspace.");
    return matches[0];
  }
  return snapshot.entries.length === 1 ? snapshot.entries[0] : undefined;
}

export function onceForQuickWrite() {
  let attempted = false;
  return async (submit: () => Promise<void>) => {
    if (attempted) return;
    attempted = true;
    await submit();
  };
}
