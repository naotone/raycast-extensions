import { Action, ActionPanel, Cache, Icon, List } from "@raycast/api";
import { usePromise, type MutatePromise } from "@raycast/utils";
import { useEffect, useMemo, useReducer, type ComponentProps, type ReactNode } from "react";

import { launchWorkspaceManager } from "../workspaces/actions";
import { connectWorkspace, queryCacheNamespace, type WorkspaceSession } from "../workspaces/connection";
import { createWorkspacePages, type Page, type WorkspacePage } from "../workspaces/workspacePages";
import { WorkspaceError, workspaceRef, type Workspace } from "../workspaces/workspaceStore";

import { SwitchWorkspaceAction, WorkspaceProvider } from "./WorkspaceContext";
import { WorkspaceDropdown } from "./WorkspaceReadView";

export type WorkspaceQuery<T> = {
  key: string;
  workspaces: Workspace[];
  load: (session: WorkspaceSession, cursor?: string) => Promise<Page<T>>;
  append?: (previous: T, next: T) => T;
};

export function useWorkspacePages<T>(
  { key, workspaces, load, append }: WorkspaceQuery<T>,
  prepareRefresh?: (readRows: () => WorkspacePage<T>[]) => (data: T) => boolean,
) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const controller = useMemo(
    () =>
      createWorkspacePages(
        workspaces,
        async (workspace, cursor, signal) => {
          const session = await connectWorkspace(workspace, signal);
          return load(session, cursor);
        },
        {
          append,
          onChange: redraw,
          readCache(workspace) {
            try {
              const value = new Cache({ namespace: queryCacheNamespace(workspace) }).get(key);
              return value ? (JSON.parse(value) as T) : undefined;
            } catch {
              return undefined;
            }
          },
          writeCache(workspace, data) {
            try {
              new Cache({ namespace: queryCacheNamespace(workspace) }).set(key, JSON.stringify(data));
            } catch {
              /* Cache is optional. */
            }
          },
        },
      ),
    [key, workspaces],
  );

  useEffect(() => {
    void controller.refreshAll();
    return controller.cancel;
  }, [controller]);

  function refresh(workspace: Workspace) {
    return controller.refresh(workspace, prepareRefresh?.(controller.rows));
  }

  function mutateFor(workspace: Workspace): MutatePromise<T | undefined> {
    return async (request, options) => {
      const data = controller.rows().find((row) => row.workspace.id === workspace.id)?.data;
      if (options?.optimisticUpdate) controller.update(workspace, options.optimisticUpdate(data));
      try {
        return await request;
      } catch (error) {
        const rollback = options?.rollbackOnError;
        if (options?.optimisticUpdate && rollback !== false)
          controller.update(workspace, typeof rollback === "function" ? rollback(data) : data);
        throw error;
      } finally {
        if (options?.shouldRevalidateAfter !== false) await refresh(workspace);
      }
    };
  }
  return { rows: controller.rows(), refresh, loadMore: controller.loadMore, mutateFor };
}

export function ReadWorkspaceSection({ workspace, children }: { workspace: Workspace; children: ReactNode }) {
  const { data, error } = usePromise(connectWorkspace, [workspace], { onError: () => {} });
  if (error) return <WorkspaceResultError workspace={workspace} error={error} />;
  return data?.workspace.credentialVersion === workspace.credentialVersion ? (
    <WorkspaceProvider session={data}>{children}</WorkspaceProvider>
  ) : null;
}

export function WorkspaceResultError({
  workspace,
  error,
  retry,
}: {
  workspace: Workspace;
  error: Error;
  retry?: () => void;
}) {
  const refreshKey = error instanceof WorkspaceError && error.kind === "authentication";
  return (
    <List.Item
      title={`Could Not Load ${workspace.name}`}
      subtitle={error.message}
      icon={Icon.Warning}
      actions={
        <ActionPanel>
          {refreshKey && (
            <Action
              title="Update API Key"
              icon={Icon.Key}
              onAction={() => launchWorkspaceManager(workspaceRef(workspace))}
            />
          )}
          {retry && <Action title="Retry Workspace" icon={Icon.ArrowClockwise} onAction={retry} />}
          <SwitchWorkspaceAction />
        </ActionPanel>
      }
    />
  );
}

export function WorkspaceQueryList<T>({
  query,
  render,
  renderLocal,
  emptyTitle,
  extraActions,
  wrapSections = true,
  ...props
}: ComponentProps<typeof List> & {
  query: WorkspaceQuery<T>;
  render: (row: WorkspacePage<T>, mutate: MutatePromise<T | undefined>) => ReactNode;
  renderLocal?: (workspace: Workspace) => ReactNode;
  emptyTitle: string;
  extraActions?: ReactNode;
  wrapSections?: boolean;
}) {
  const { rows, refresh, loadMore, mutateFor } = useWorkspacePages(query);
  return (
    <List
      {...props}
      isLoading={rows.some((row) => row.loading)}
      searchBarAccessory={props.searchBarAccessory ?? <WorkspaceDropdown />}
      pagination={
        query.append
          ? {
              pageSize: 20,
              hasMore: rows.some((row) => row.cursor && !row.loading && !row.error),
              onLoadMore: () => {
                void loadMore();
              },
            }
          : undefined
      }
    >
      <List.EmptyView
        title={emptyTitle}
        actions={
          <ActionPanel>
            {extraActions}
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />
      {rows.map((row) => {
        const { workspace } = row;
        const error = row.error && (
          <WorkspaceResultError
            workspace={workspace}
            error={row.error}
            retry={() => {
              void refresh(workspace);
            }}
          />
        );
        const result = row.data !== undefined && !(row.error instanceof WorkspaceError) && (
          <ReadWorkspaceSection workspace={workspace}>{render(row, mutateFor(workspace))}</ReadWorkspaceSection>
        );
        return wrapSections ? (
          <List.Section key={workspace.connectionId} title={workspace.name}>
            {renderLocal?.(workspace)}
            {error}
            {result}
          </List.Section>
        ) : (
          <WorkspaceResultGroup key={workspace.connectionId} workspace={workspace} error={error}>
            {result}
          </WorkspaceResultGroup>
        );
      })}
    </List>
  );
}

function WorkspaceResultGroup({
  workspace,
  error,
  children,
}: {
  workspace: Workspace;
  error?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {error && <List.Section title={workspace.name}>{error}</List.Section>}
      {children}
    </>
  );
}
