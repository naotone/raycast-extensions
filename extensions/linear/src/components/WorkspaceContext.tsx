import { Action, ActionPanel, Icon, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { createContext, useContext, type ComponentProps, type ReactNode } from "react";

import { launchWorkspaceManager } from "../workspaces/actions";
import type { WorkspaceSession } from "../workspaces/connection";
import { loadWorkspaceImages, readCachedWorkspaceImages } from "../workspaces/workspaceLogo";
import type { Workspace } from "../workspaces/workspaceStore";

const WorkspaceContext = createContext<WorkspaceSession | null>(null);
type WorkspaceImageSet = Awaited<ReturnType<typeof loadWorkspaceImages>>;
const WorkspaceImages = createContext<WorkspaceImageSet | undefined>(undefined);
const workspaceImages = new WeakMap<Workspace, { images: WorkspaceImageSet; request?: Promise<WorkspaceImageSet> }>();

export const WorkspaceReadContext = createContext<{
  entries: Workspace[];
  scope: string;
  setScope: (scope: string) => void;
} | null>(null);

export function WorkspaceProvider({ session, children }: { session: WorkspaceSession; children: ReactNode }) {
  const { workspace } = session;
  const version = workspace.credentialVersion;
  const entry = workspaceImages.get(workspace) ?? { images: readCachedWorkspaceImages(workspace) };
  workspaceImages.set(workspace, entry);
  const { data } = usePromise(
    async (key: string) => {
      entry.request ??= loadWorkspaceImages(session).then((images) => {
        entry.images = images;
        return images;
      });
      return { version: key, images: await entry.request };
    },
    [version],
  );
  return (
    <WorkspaceContext.Provider value={session}>
      <WorkspaceImages.Provider value={data?.version === version ? data.images : entry.images}>
        {children}
      </WorkspaceImages.Provider>
    </WorkspaceContext.Provider>
  );
}

export function useWorkspaceBrand() {
  const { workspace } = useWorkspace();
  const { logo, fallback } = useContext(WorkspaceImages) ?? {};
  const imageUrl = logo ?? fallback;
  return {
    workspace,
    imageUrl,
    icon: imageUrl ? { source: imageUrl, fallback: (logo ? fallback : undefined) ?? Icon.Building } : Icon.Building,
  };
}

export function useWorkspace() {
  const session = useContext(WorkspaceContext);
  if (!session) throw new Error("This view has no Linear workspace.");
  return session;
}

export function WorkspacePush({ target, ...props }: ComponentProps<typeof Action.Push>) {
  const session = useWorkspace();
  return <Action.Push {...props} target={<WorkspaceProvider session={session}>{target}</WorkspaceProvider>} />;
}

export function useWorkspaceNavigation() {
  const session = useWorkspace();
  const { push, pop } = useNavigation();
  return {
    pop,
    push: (target: ReactNode, onPop?: () => void) =>
      push(<WorkspaceProvider session={session}>{target}</WorkspaceProvider>, onPop),
  };
}

export function SwitchWorkspaceAction() {
  const read = useContext(WorkspaceReadContext);
  return (
    <>
      {read && read.entries.length > 1 && (
        <ActionPanel.Submenu title="Filter by Workspace" icon={Icon.Filter}>
          <Action
            title="All Workspaces"
            icon={Icon.Globe}
            autoFocus={read.scope === "all"}
            onAction={() => read.setScope("all")}
          />
          {read.entries.map(({ connectionId, name }) => (
            <Action
              key={connectionId}
              title={name}
              icon={Icon.Building}
              autoFocus={read.scope === connectionId}
              onAction={() => read.setScope(connectionId)}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      <Action title="Manage Linear Workspaces" icon={Icon.Gear} onAction={() => launchWorkspaceManager()} />
    </>
  );
}
