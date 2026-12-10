import { randomUUID } from "node:crypto";

import { LinearError } from "@linear/sdk";

export type WorkspaceIdentity = {
  id: string;
  name: string;
  urlKey: string;
  viewerId: string;
  viewerName: string;
  logoUrl?: string | null;
};

export type WorkspaceRef = { id: string; connectionId: string };
export type Workspace = WorkspaceIdentity & WorkspaceRef & { credentialVersion: string; needsKey: boolean };
export type WorkspaceReadMode = "all" | "single";
export type WorkspaceSnapshot = { entries: Workspace[]; active?: Workspace; readMode?: WorkspaceReadMode };

type ErrorKind = "setup" | "selection" | "disconnected" | "changed" | "authentication";

export class WorkspaceError extends LinearError {
  constructor(
    readonly kind: ErrorKind,
    message: string,
    readonly workspace?: WorkspaceRef,
  ) {
    super();
    this.name = "WorkspaceError";
    this.message = message;
  }
}

export function workspaceRef({ id, connectionId }: Workspace): WorkspaceRef {
  return { id, connectionId };
}

export function sameConnection(left: WorkspaceRef, right: WorkspaceRef) {
  return left.id === right.id && left.connectionId === right.connectionId;
}

export function needsKey(workspace: Workspace) {
  return new WorkspaceError(
    "authentication",
    `${workspace.name}: Update the API key in Manage Linear Workspaces.`,
    workspaceRef(workspace),
  );
}

type Preferences = { teamKey?: string; statusName?: string };
type Storage = {
  allItems(): Promise<Record<string, unknown>>;
  getItem<T extends string | boolean>(key: string): Promise<T | undefined>;
  setItem(key: string, value: string | boolean): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const metadataPrefix = "workspace:metadata:";
const activeKey = "workspace:active";
const readModeKey = "workspace:read-mode";
const orderKey = "workspace:display-order";
const metadataKey = (id: string) => `${metadataPrefix}${id}`;
const credentialKey = (version: string) => `workspace:key:${version}`;
const logoKey = (version: string) => `workspace:logo:${version}`;
const revokedKey = (version: string) => `workspace:revoked:${version}`;
const preferencesKey = (workspace: WorkspaceRef) => `workspace:quick-issue:${workspace.connectionId}`;

function decode<T>(value: unknown): T | undefined {
  return typeof value === "string" ? (JSON.parse(value) as T) : undefined;
}

function readOrder(value: unknown) {
  try {
    const order = decode<unknown>(value);
    return Array.isArray(order) ? order.filter((id): id is string => typeof id === "string") : undefined;
  } catch {
    return undefined;
  }
}

export function createWorkspaceStore(
  storage: Storage,
  verify: (apiKey: string) => Promise<WorkspaceIdentity>,
  clearCache: (workspace: Workspace, disconnect: boolean) => void,
) {
  let changes: Promise<unknown> = Promise.resolve();

  function change<T>(operation: () => Promise<T>) {
    const result = changes.then(operation);
    changes = result.catch(() => {});
    return result;
  }

  async function snapshot(): Promise<WorkspaceSnapshot> {
    const items = await storage.allItems();
    const entries = Object.entries(items)
      .filter(([key]) => key.startsWith(metadataPrefix))
      .flatMap(([, raw]) => {
        const workspace = decode<Workspace>(raw);
        if (!workspace) return [];
        const version = workspace.credentialVersion;
        const logoUrl = decode<string | null>(items[logoKey(version)]);
        return [
          {
            ...workspace,
            logoUrl: logoUrl === undefined ? workspace.logoUrl : logoUrl,
            needsKey: !items[credentialKey(version)] || !!items[revokedKey(version)],
          },
        ];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    const order = readOrder(items[orderKey]);
    if (order) {
      const rank = new Map(order.map((id, index) => [id, index]));
      entries.sort((a, b) => (rank.get(a.connectionId) ?? order.length) - (rank.get(b.connectionId) ?? order.length));
    }
    const selected = decode<WorkspaceRef>(items[activeKey]);
    const readMode = items[readModeKey];
    return {
      entries,
      active: selected && entries.find((workspace) => sameConnection(workspace, selected)),
      ...(readMode === "all" || readMode === "single" ? { readMode } : {}),
    };
  }

  async function readMetadata(id: string) {
    return decode<Workspace>(await storage.getItem(metadataKey(id)));
  }

  async function current(ref: WorkspaceRef) {
    const workspace = await readMetadata(ref.id);
    if (!workspace || !sameConnection(workspace, ref)) {
      throw new WorkspaceError(
        "disconnected",
        "This Linear workspace was disconnected. Select a connected workspace.",
        ref,
      );
    }
    return workspace;
  }

  async function assertCurrent(workspace: Workspace) {
    if ((await current(workspace)).credentialVersion !== workspace.credentialVersion) {
      throw new WorkspaceError(
        "changed",
        `${workspace.name}: The API key was updated. Reopen the command.`,
        workspaceRef(workspace),
      );
    }
  }

  async function isConnected(ref: WorkspaceRef) {
    const workspace = await readMetadata(ref.id);
    return !!workspace && sameConnection(workspace, ref);
  }

  async function getApiKey(workspace: Workspace) {
    await assertCurrent(workspace);
    const [apiKey, revoked] = await Promise.all([
      storage.getItem<string>(credentialKey(workspace.credentialVersion)),
      storage.getItem<boolean>(revokedKey(workspace.credentialVersion)),
    ]);
    if (!apiKey || revoked) throw needsKey(workspace);
    return apiKey;
  }

  async function deleteCredential(workspace: Workspace) {
    await storage.removeItem(credentialKey(workspace.credentialVersion));
    await storage.removeItem(revokedKey(workspace.credentialVersion));
  }

  async function register(value: string, replacement?: Workspace, signal?: AbortSignal): Promise<Workspace> {
    signal?.throwIfAborted();
    const apiKey = value.trim();
    if (!apiKey || /\s/.test(apiKey)) throw new Error("Enter a Linear personal API key.");
    const identity = await verify(apiKey);
    if (replacement && identity.id !== replacement.id) throw new Error("This key belongs to a different workspace.");
    if (replacement && identity.viewerId !== replacement.viewerId)
      throw new Error("This key belongs to a different user.");

    return change(async () => {
      const { entries } = await snapshot();
      const existing = entries.find(({ id }) => id === identity.id);
      if (replacement) await assertCurrent(replacement);
      else if (existing) throw new Error(`${existing.name} is already connected. Use Update API Key.`);

      const workspace: Workspace = {
        ...identity,
        connectionId: replacement?.connectionId ?? randomUUID(),
        credentialVersion: randomUUID(),
        needsKey: false,
      };
      const key = credentialKey(workspace.credentialVersion);
      signal?.throwIfAborted();
      await storage.setItem(key, apiKey);
      try {
        signal?.throwIfAborted();
        const order = replacement ? undefined : readOrder(await storage.getItem(orderKey));
        signal?.throwIfAborted();
        if (order) await storage.setItem(orderKey, JSON.stringify([...order, workspace.connectionId]));
        signal?.throwIfAborted();
        await storage.setItem(metadataKey(workspace.id), JSON.stringify(workspace));
      } catch (error) {
        await storage.removeItem(key);
        throw error;
      }
      if (!entries.length) await storage.setItem(activeKey, JSON.stringify(workspaceRef(workspace)));
      if (replacement) {
        await deleteCredential(replacement);
        await storage.removeItem(logoKey(replacement.credentialVersion));
        clearCache(replacement, false);
      }
      return workspace;
    });
  }

  function select(ref: WorkspaceRef) {
    return change(async () => {
      const workspace = await current(ref);
      await storage.setItem(activeKey, JSON.stringify(workspaceRef(workspace)));
      return workspace;
    });
  }

  function setReadMode(readMode: WorkspaceReadMode) {
    return change(() => storage.setItem(readModeKey, readMode));
  }

  function move(ref: WorkspaceRef, direction: -1 | 1) {
    return change(async () => {
      await current(ref);
      const { entries } = await snapshot();
      const index = entries.findIndex((workspace) => sameConnection(workspace, ref));
      const next = index + direction;
      if (index < 0 || next < 0 || next >= entries.length) return;

      const order = entries.map(({ connectionId }) => connectionId);
      const [id] = order.splice(index, 1);
      order.splice(next, 0, id);
      await storage.setItem(orderKey, JSON.stringify(order));
    });
  }

  function saveLogo(workspace: Workspace, logoUrl: string | null) {
    return change(async () => {
      const version = workspace.credentialVersion;
      if ((await readMetadata(workspace.id))?.credentialVersion !== version) return;
      const key = logoKey(version);
      // Other commands may replace the connection during this write.
      await storage.setItem(key, JSON.stringify(logoUrl));
      if ((await readMetadata(workspace.id))?.credentialVersion !== version) await storage.removeItem(key);
    });
  }

  function disconnect(ref: WorkspaceRef) {
    return change(async () => {
      const workspace = await current(ref);
      await deleteCredential(workspace);
      await storage.removeItem(preferencesKey(workspace));
      await storage.removeItem(metadataKey(ref.id));
      await storage.removeItem(logoKey(workspace.credentialVersion));
      clearCache(workspace, true);
    });
  }

  function revoke(workspace: Workspace) {
    return change(async () => {
      try {
        await assertCurrent(workspace);
      } catch (error) {
        if (error instanceof WorkspaceError) return;
        throw error;
      }
      await storage.setItem(revokedKey(workspace.credentialVersion), true);
      clearCache(workspace, false);
    });
  }

  async function quickIssuePreferences(workspace: WorkspaceRef): Promise<Preferences> {
    return decode<Preferences>(await storage.getItem(preferencesKey(workspace))) ?? {};
  }

  function setQuickIssuePreferences(workspace: WorkspaceRef, preferences: Preferences) {
    return change(async () => {
      await current(workspace);
      await storage.setItem(preferencesKey(workspace), JSON.stringify(preferences));
    });
  }

  return {
    snapshot,
    register,
    select,
    setReadMode,
    move,
    saveLogo,
    disconnect,
    revoke,
    getApiKey,
    isConnected,
    quickIssuePreferences,
    setQuickIssuePreferences,
  };
}
