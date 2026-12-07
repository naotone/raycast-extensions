import { Detail, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { checkLinearApp } from "../helpers/isLinearInstalled";
import { workspaces } from "../workspaces/connection";
import { readWorkspaces } from "../workspaces/readScope";
import { workspaceRef, type Workspace } from "../workspaces/workspaceStore";

import View from "./View";
import { WorkspaceReadContext } from "./WorkspaceContext";
import { WorkspaceKeyForm } from "./WorkspaceManager";

export function WorkspaceReadView({
  single,
  multiple,
}: {
  single: ReactNode;
  multiple: (workspaces: Workspace[]) => ReactNode;
}) {
  const [filter, setScope] = useState<string>();
  const { data, error, revalidate } = usePromise(workspaces.snapshot);
  const workspacesInScope = useMemo(() => (data ? readWorkspaces(data, filter) : []), [data, filter]);
  useEffect(() => {
    if (workspacesInScope.length > 1) void checkLinearApp();
  }, [workspacesInScope.length]);
  if (!data) return <Detail isLoading={!error} markdown={error?.message} navigationTitle="Connecting to Linear" />;
  if (!data.entries.length)
    return (
      <WorkspaceKeyForm
        onSaved={async () => {
          await revalidate();
        }}
      />
    );
  const workspace = workspacesInScope[0];
  const scope = workspacesInScope.length === 1 ? workspace.connectionId : "all";
  return (
    <WorkspaceReadContext.Provider value={{ entries: data.entries, scope, setScope }}>
      {workspacesInScope.length === 1 ? (
        <View key={workspace.credentialVersion} workspace={workspaceRef(workspace)}>
          {single}
        </View>
      ) : (
        multiple(workspacesInScope.length ? workspacesInScope : data.entries)
      )}
    </WorkspaceReadContext.Provider>
  );
}

export function WorkspaceDropdown() {
  const read = useContext(WorkspaceReadContext);
  if (!read || read.entries.length < 2) return null;
  return (
    <List.Dropdown tooltip="Filter by Workspace" value={read.scope} onChange={read.setScope}>
      <List.Dropdown.Item title="All Workspaces" value="all" />
      {read.entries.map((workspace) => (
        <List.Dropdown.Item key={workspace.connectionId} title={workspace.name} value={workspace.connectionId} />
      ))}
    </List.Dropdown>
  );
}
