import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";

import { getErrorMessage } from "../helpers/errors";
import { refreshNotificationMenu } from "../workspaces/actions";
import { workspaces } from "../workspaces/connection";
import {
  sameConnection,
  type Workspace,
  type WorkspaceRef,
  type WorkspaceSnapshot,
} from "../workspaces/workspaceStore";

type KeyFormProps = { replacement?: Workspace; onSaved: (workspace: Workspace) => void | Promise<void> };

export function WorkspaceKeyForm({ replacement, onSaved }: KeyFormProps) {
  const [error, setError] = useState<string>();
  const [isLoading, setLoading] = useState(false);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  const title = replacement ? `Update API Key • ${replacement.name}` : "Add Linear Workspace";
  return (
    <Form
      navigationTitle={title}
      isLoading={isLoading}
      enableDrafts={false}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={replacement ? "Verify and Update API Key" : "Verify and Add Workspace"}
            onSubmit={async ({ apiKey }: { apiKey: string }) => {
              if (pending.current) return;
              const request = new AbortController();
              pending.current = request;
              setLoading(true);
              setError(undefined);
              try {
                const workspace = await workspaces.register(apiKey, replacement, request.signal);
                await showToast(Toast.Style.Success, workspace.name, `Connected as ${workspace.viewerName}`);
                await refreshNotificationMenu();
                if (!request.signal.aborted) await onSaved(workspace);
              } catch (error) {
                if (!request.signal.aborted) setError(getErrorMessage(error));
              } finally {
                pending.current = null;
                if (!request.signal.aborted) setLoading(false);
              }
            }}
          />
          <Action.OpenInBrowser
            title="Open Linear API Key Settings"
            url="https://linear.app/settings/account/security"
          />
        </ActionPanel>
      }
    >
      <Form.PasswordField
        id="apiKey"
        title="Personal API Key"
        autoFocus
        storeValue={false}
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

function QuickIssueSettings({ workspace, onSaved }: { workspace: Workspace; onSaved: () => void }) {
  const { data, isLoading } = usePromise(workspaces.quickIssuePreferences, [workspace]);
  return (
    <Form
      navigationTitle={`Quick Issue Defaults • ${workspace.name}`}
      isLoading={isLoading}
      actions={
        data ? (
          <ActionPanel>
            <Action.SubmitForm
              title="Save Quick Issue Defaults"
              onSubmit={async ({ teamKey, statusName }: { teamKey: string; statusName: string }) => {
                await workspaces.setQuickIssuePreferences(workspace, {
                  teamKey: teamKey.trim().toUpperCase() || undefined,
                  statusName: statusName.trim() || undefined,
                });
                await showToast(Toast.Style.Success, `Saved defaults for ${workspace.name}`);
                onSaved();
              }}
            />
          </ActionPanel>
        ) : undefined
      }
    >
      {data ? (
        <>
          <Form.TextField
            id="teamKey"
            title="Preferred Team Key"
            defaultValue={data.teamKey}
            placeholder="First team"
          />
          <Form.TextField
            id="statusName"
            title="Preferred Status Name"
            defaultValue={data.statusName}
            placeholder="Linear’s default status"
          />
        </>
      ) : null}
    </Form>
  );
}

type WorkspaceListProps = {
  snapshot?: WorkspaceSnapshot;
  isLoading?: boolean;
  onChange: () => void;
  onPick: (workspace: Workspace) => void | Promise<void>;
  title?: string;
  useAll?: () => void | Promise<void>;
  onMove?: (workspace: Workspace, direction: -1 | 1) => void | Promise<void>;
};

export function WorkspaceList({
  snapshot,
  isLoading,
  onChange,
  onPick,
  title = "Manage Linear Workspaces",
  useAll,
  onMove,
}: WorkspaceListProps) {
  const { pop } = useNavigation();
  const [selection, setSelection] = useState<string>();
  function onSaved() {
    onChange();
    pop();
  }

  async function move(workspace: Workspace, direction: -1 | 1) {
    setSelection(workspace.connectionId);
    await onMove?.(workspace, direction);
  }

  const add = <Action.Push title="Add Workspace" icon={Icon.Plus} target={<WorkspaceKeyForm onSaved={onSaved} />} />;
  const entries = snapshot?.entries ?? [];
  return (
    <List
      navigationTitle={title}
      isLoading={isLoading}
      searchBarPlaceholder="Search connected workspaces"
      selectedItemId={onMove ? selection : undefined}
      onSelectionChange={onMove ? (id) => setSelection(id ?? undefined) : undefined}
    >
      <List.EmptyView title="No Linear Workspaces" actions={<ActionPanel>{add}</ActionPanel>} />
      {useAll && snapshot && snapshot.entries.length > 1 && (
        <List.Item
          id="all-workspaces"
          title="All Workspaces"
          icon={Icon.Globe}
          accessories={snapshot.readMode !== "single" ? [{ text: "Default" }] : []}
          actions={
            <ActionPanel>
              <Action title="Use All Workspaces for Reads" onAction={useAll} />
              {add}
            </ActionPanel>
          }
        />
      )}
      {entries.map((workspace, index) => {
        const selected = snapshot?.active?.id === workspace.id;
        const update = (
          <Action.Push
            title="Update API Key"
            icon={Icon.Key}
            target={<WorkspaceKeyForm replacement={workspace} onSaved={onSaved} />}
          />
        );
        return (
          <List.Item
            id={workspace.connectionId}
            key={workspace.connectionId}
            title={workspace.name}
            subtitle={workspace.viewerName}
            icon={selected && snapshot?.readMode === "single" ? Icon.CheckCircle : "linear-app-icon.png"}
            accessories={
              workspace.needsKey
                ? [{ text: "Update API key", icon: Icon.Warning }]
                : selected
                  ? [{ text: snapshot?.readMode === "single" ? "Default" : "Last Selected" }]
                  : []
            }
            actions={
              <ActionPanel>
                {workspace.needsKey ? (
                  update
                ) : (
                  <Action title="Use Workspace" icon={Icon.Check} onAction={() => onPick(workspace)} />
                )}
                {add}
                {onMove && index > 0 && (
                  <Action title="Move Workspace Higher" icon={Icon.ArrowUp} onAction={() => move(workspace, -1)} />
                )}
                {onMove && index < entries.length - 1 && (
                  <Action title="Move Workspace Lower" icon={Icon.ArrowDown} onAction={() => move(workspace, 1)} />
                )}
                {workspace.needsKey ? null : update}
                <Action.Push
                  title="Set Quick Issue Defaults"
                  icon={Icon.Gear}
                  target={<QuickIssueSettings workspace={workspace} onSaved={pop} />}
                />
                <Action.CopyToClipboard title="Copy Workspace ID" content={workspace.id} />
                <Action
                  title="Disconnect Workspace"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      !(await confirmAlert({
                        title: `Disconnect ${workspace.name}?`,
                        message: "This removes the key, drafts, and saved settings for this workspace from Raycast.",
                        primaryAction: { title: "Disconnect", style: Alert.ActionStyle.Destructive },
                      }))
                    )
                      return;
                    await workspaces.disconnect(workspace);
                    onChange();
                    await refreshNotificationMenu();
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
      <List.Item id="add-workspace" title="Add Workspace" icon={Icon.Plus} actions={<ActionPanel>{add}</ActionPanel>} />
    </List>
  );
}

export function WorkspaceManager({ workspace }: { workspace?: WorkspaceRef }) {
  const [updateRef, setUpdateRef] = useState(workspace);
  const { data, isLoading, revalidate } = usePromise(workspaces.snapshot);
  const onChange = () => {
    void revalidate();
  };
  const replacement = data?.entries.find((entry) => updateRef && sameConnection(entry, updateRef));
  if (replacement) {
    return (
      <WorkspaceKeyForm
        replacement={replacement}
        onSaved={() => {
          setUpdateRef(undefined);
          onChange();
        }}
      />
    );
  }
  return (
    <WorkspaceList
      snapshot={data}
      isLoading={isLoading}
      onChange={onChange}
      onMove={async (workspace, direction) => {
        try {
          await workspaces.move(workspace, direction);
          await revalidate();
          await refreshNotificationMenu();
        } catch (error) {
          await showToast(Toast.Style.Failure, "Could Not Reorder Workspaces", getErrorMessage(error));
        }
      }}
      useAll={async () => {
        await workspaces.setReadMode("all");
        onChange();
        await refreshNotificationMenu();
      }}
      onPick={async (workspace) => {
        await workspaces.select(workspace);
        await workspaces.setReadMode("single");
        onChange();
        await refreshNotificationMenu();
      }}
    />
  );
}
