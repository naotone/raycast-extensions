import { Action, ActionPanel, Icon, useNavigation } from "@raycast/api";
import { createContext, useContext, type ComponentProps, type ReactNode } from "react";

import { launchWorkspaceManager } from "../workspaces/actions";
import type { WorkspaceSession } from "../workspaces/connection";
import type { Workspace } from "../workspaces/workspaceStore";

const WorkspaceContext = createContext<WorkspaceSession | null>(null);

export const WorkspaceReadContext = createContext<{
  entries: Workspace[];
  scope: string;
  setScope: (scope: string) => void;
} | null>(null);

export function WorkspaceProvider({ session, children }: { session: WorkspaceSession; children: ReactNode }) {
  return <WorkspaceContext.Provider value={session}>{children}</WorkspaceContext.Provider>;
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
