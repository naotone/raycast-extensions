import { Action, ActionPanel, Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { getErrorMessage } from "../helpers/errors";
import { checkLinearApp } from "../helpers/isLinearInstalled";
import { launchWorkspaceManager, refreshNotificationMenu } from "../workspaces/actions";
import { openWorkspace, workspaces } from "../workspaces/connection";
import { WorkspaceError, workspaceRef, type WorkspaceRef } from "../workspaces/workspaceStore";

import { WorkspaceProvider } from "./WorkspaceContext";
import { WorkspaceKeyForm, WorkspaceList } from "./WorkspaceManager";

function PickWorkspace({ forDraft, onPick }: { forDraft: boolean; onPick: (ref: WorkspaceRef) => void }) {
  const { data, isLoading, revalidate } = usePromise(workspaces.snapshot);
  return (
    <WorkspaceList
      snapshot={data}
      isLoading={isLoading}
      title={forDraft ? "Choose a Workspace for This Draft" : "Select a Linear Workspace"}
      onChange={() => {
        void revalidate();
      }}
      onPick={async (workspace) => {
        if (!forDraft) {
          await workspaces.select(workspace);
          await refreshNotificationMenu();
        }
        onPick(workspaceRef(workspace));
      }}
    />
  );
}

export default function View({
  children,
  workspace,
  chooseForDraft = false,
}: {
  children: ReactNode;
  workspace?: WorkspaceRef;
  chooseForDraft?: boolean;
}) {
  const [chosen, setChosen] = useState(workspace);
  const pinned = useRef(workspace);
  const awaitingChoice = chooseForDraft && !chosen;
  const { data, error, isLoading, revalidate } = usePromise(
    async (ref: WorkspaceRef | undefined) => openWorkspace({ ref: ref ?? pinned.current }),
    [chosen],
    {
      execute: !awaitingChoice,
      onError: () => {},
      onData: ({ workspace }) => {
        pinned.current = workspaceRef(workspace);
      },
    },
  );
  useEffect(() => {
    void checkLinearApp();
  }, []);

  if (awaitingChoice || (error instanceof WorkspaceError && error.kind === "selection")) {
    return <PickWorkspace forDraft={awaitingChoice} onPick={setChosen} />;
  }
  if (error instanceof WorkspaceError && error.kind === "setup") {
    return <WorkspaceKeyForm onSaved={(workspace) => setChosen(workspaceRef(workspace))} />;
  }
  if (error) {
    return (
      <Detail
        navigationTitle="Linear Workspace"
        markdown={getErrorMessage(error)}
        actions={
          <ActionPanel>
            <Action title="Retry Workspace" onAction={() => revalidate()} />
            <Action
              title={
                error instanceof WorkspaceError && error.kind === "authentication"
                  ? "Update API Key"
                  : "Manage Linear Workspaces"
              }
              onAction={() =>
                launchWorkspaceManager(
                  error instanceof WorkspaceError && error.kind === "authentication" ? error.workspace : undefined,
                )
              }
            />
          </ActionPanel>
        }
      />
    );
  }
  if (!data || isLoading) return <Detail isLoading navigationTitle="Connecting to Linear" />;
  return (
    <WorkspaceProvider key={data.workspace.credentialVersion} session={data}>
      {children}
    </WorkspaceProvider>
  );
}
