import { rmSync } from "node:fs";
import { join } from "node:path";

import { Cache, environment, LocalStorage } from "@raycast/api";

import { createLinearClients, type LinearClients } from "../api/linearClient";

import { readWorkspaces } from "./readScope";
import { checkReference, matchesWorkspace, type WorkspaceReference } from "./references";
import {
  createWorkspaceStore,
  needsKey,
  sameConnection,
  WorkspaceError,
  type Workspace,
  type WorkspaceRef,
} from "./workspaceStore";

export function queryCacheNamespace(workspace: Workspace) {
  return `linear-data-${workspace.credentialVersion}`;
}

export function workspaceStateNamespace(workspace: WorkspaceRef) {
  return `linear-state-${workspace.connectionId}`;
}

export const workspaces = createWorkspaceStore(
  LocalStorage,
  async (apiKey) => {
    const { graphQLClient } = createLinearClients(apiKey, environment.extensionName);
    const { data } = await graphQLClient.rawRequest<
      {
        organization: { id: string; name: string; urlKey: string; logoUrl?: string | null };
        viewer: { id: string; name: string };
      },
      Record<string, never>
    >("query VerifyWorkspace { organization { id name urlKey logoUrl } viewer { id name } }");
    const { organization, viewer } = data ?? {};
    if (!organization?.id || !organization.name || !organization.urlKey || !viewer?.id || !viewer.name) {
      throw new Error("Linear did not return a workspace and user for this key.");
    }
    return {
      id: organization.id.toLowerCase(),
      name: organization.name,
      urlKey: organization.urlKey.toLowerCase(),
      viewerId: viewer.id,
      viewerName: viewer.name,
      logoUrl: organization.logoUrl ?? null,
    };
  },
  (workspace, disconnect) => {
    new Cache({ namespace: queryCacheNamespace(workspace) }).clear();
    if (disconnect) {
      new Cache({ namespace: workspaceStateNamespace(workspace) }).clear();
      if (environment.supportPath) rmSync(workspaceLogoDirectory(workspace), { recursive: true, force: true });
    }
  },
);

export type WorkspaceSession = LinearClients & { workspace: Workspace };

export type WorkspaceTarget = {
  workspaceId?: string;
  ref?: WorkspaceRef;
  explicitForMultiple?: boolean;
  singleRead?: boolean;
  references?: WorkspaceReference[];
};

export function workspaceLogoDirectory(workspace: WorkspaceRef) {
  return join(environment.supportPath, "workspace-logos", workspace.connectionId);
}

export async function connectWorkspace(workspace: Workspace, signal?: AbortSignal): Promise<WorkspaceSession> {
  const apiKey = await workspaces.getApiKey(workspace);
  const clients = createLinearClients(
    apiKey,
    environment.extensionName,
    {
      beforeRequest: async () => {
        await workspaces.getApiKey(workspace);
      },
      afterRead: async () => {
        await workspaces.getApiKey(workspace);
      },
      invalidKey: async () => {
        await workspaces.revoke(workspace);
        return needsKey(workspace);
      },
    },
    signal,
  );
  return { workspace, ...clients };
}

export async function openWorkspace({
  workspaceId,
  ref,
  explicitForMultiple,
  singleRead,
  references = [],
}: WorkspaceTarget = {}) {
  const snapshot = await workspaces.snapshot();
  const { entries, active } = snapshot;
  if (workspaceId !== undefined && !workspaceId.trim()) throw new Error("Provide a Linear workspaceId.");
  if (explicitForMultiple && entries.length > 1 && workspaceId === undefined) {
    throw new Error("Provide a workspaceId for this Linear write. Use list-workspaces to find the intended workspace.");
  }
  if (singleRead && readWorkspaces(snapshot).length > 1 && !workspaceId && !ref && !references.length) {
    throw new Error(
      "Provide a workspaceId for this tool or use search-workspaces to find the resource across workspaces.",
    );
  }
  const explicit = workspaceId?.trim().toLowerCase() ?? ref?.id;
  const reference = references[0];
  const workspace = explicit
    ? entries.find(({ id }) => id === explicit)
    : reference
      ? entries.find((workspace) => matchesWorkspace(reference, workspace))
      : (active ?? ((singleRead || explicitForMultiple) && entries.length === 1 ? entries[0] : undefined));
  if (!workspace || (ref && !sameConnection(workspace, ref))) {
    if (explicit || reference)
      throw new WorkspaceError(
        "disconnected",
        "This Linear workspace is disconnected or unknown. Select a connected workspace.",
        ref,
      );
    if (!entries.length) throw new WorkspaceError("setup", "Add a Linear workspace in Manage Linear Workspaces.");
    throw new WorkspaceError("selection", "Select a Linear workspace in Manage Linear Workspaces.");
  }
  for (const reference of references) checkReference(reference, workspace);
  return connectWorkspace(workspace);
}
