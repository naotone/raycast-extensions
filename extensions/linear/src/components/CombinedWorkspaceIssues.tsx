import type { IssuePriorityValue, User } from "@linear/sdk";
import { ActionPanel, List } from "@raycast/api";
import { usePromise, type MutatePromise } from "@raycast/utils";
import { useEffect, useMemo, type ComponentProps } from "react";

import type { IssueDateOrder, IssueResult } from "../api/getIssues";
import { connectWorkspace } from "../workspaces/connection";
import { issueRowIdentity } from "../workspaces/issueBranding";
import { mergeWorkspaceIssuePages, preserveVisibleIssueRange } from "../workspaces/searchOrder";
import type { Workspace } from "../workspaces/workspaceStore";

import IssueListItem from "./IssueListItem";
import { SwitchWorkspaceAction, WorkspaceProvider } from "./WorkspaceContext";
import { useWorkspacePages, WorkspaceResultError, type WorkspaceQuery } from "./WorkspaceQueryList";

type IssueMetadata = { version: string; me?: User; priorities?: IssuePriorityValue[] };
type WorkspaceLoad = {
  session: ReturnType<typeof connectWorkspace>;
  metadata?: { queryKey: string; revision: number; result: Promise<IssueMetadata | undefined> };
};

function createWorkspaceLoads() {
  const loads = new WeakMap<Workspace, WorkspaceLoad>();

  function getLoad(workspace: Workspace) {
    const existing = loads.get(workspace);
    if (existing) return existing;
    const load: WorkspaceLoad = {
      session: connectWorkspace(workspace).catch((error) => {
        loads.delete(workspace);
        throw error;
      }),
    };
    loads.set(workspace, load);
    return load;
  }

  return {
    session: (workspace: Workspace) => getLoad(workspace).session,
    metadata(workspace: Workspace, queryKey: string, revision: number) {
      const load = getLoad(workspace);
      const previous = load.metadata;
      if (previous?.queryKey === queryKey && previous.revision === revision) return previous.result;

      const result: Promise<IssueMetadata | undefined> = load.session.then(
        async ({ linearClient }) => {
          const cached = await previous?.result;
          if (load.metadata?.result !== result) return cached;
          const [viewer, priorities] = await Promise.allSettled([
            cached?.me ?? linearClient.viewer,
            cached?.priorities ?? linearClient.issuePriorityValues,
          ]);
          return {
            version: workspace.credentialVersion,
            me: viewer.status === "fulfilled" ? viewer.value : undefined,
            priorities: priorities.status === "fulfilled" ? priorities.value : undefined,
          };
        },
        () => undefined,
      );
      load.metadata = { queryKey, revision, result };
      return result;
    },
  };
}

function CombinedIssueRow({
  workspace,
  issue,
  loadWorkspace,
  mutate,
  orderBy,
  queryKey,
  revision,
}: {
  workspace: Workspace;
  issue: IssueResult;
  loadWorkspace: ReturnType<typeof createWorkspaceLoads>;
  mutate: MutatePromise<IssueResult[] | undefined>;
  orderBy: IssueDateOrder;
  queryKey: string;
  revision: number;
}) {
  const { data: session } = usePromise(loadWorkspace.session, [workspace], { onError: () => {} });
  const { data: metadata } = usePromise(loadWorkspace.metadata, [workspace, queryKey, revision]);
  if (session?.workspace.credentialVersion !== workspace.credentialVersion) return null;
  const current = metadata?.version === workspace.credentialVersion ? metadata : undefined;
  return (
    <WorkspaceProvider session={session}>
      <IssueListItem
        issue={issue}
        showWorkspaceName
        orderBy={orderBy}
        mutateList={mutate}
        priorities={current?.priorities}
        me={current?.me}
      />
    </WorkspaceProvider>
  );
}

export function CombinedWorkspaceIssues({
  query,
  orderBy,
  ...props
}: ComponentProps<typeof List> & { query: WorkspaceQuery<IssueResult[]>; orderBy: IssueDateOrder }) {
  const { rows, refresh, loadMore, mutateFor } = useWorkspacePages(query, (readRows) =>
    preserveVisibleIssueRange(readRows, orderBy),
  );
  const { issues, next } = mergeWorkspaceIssuePages(rows, orderBy);
  const loadWorkspace = useMemo(createWorkspaceLoads, []);

  useEffect(() => {
    if (!issues.length && next.length) void loadMore(next);
  }, [issues.length, loadMore, next]);

  return (
    <List
      {...props}
      isLoading={rows.some((row) => row.loading)}
      pagination={{ pageSize: 20, hasMore: next.length > 0, onLoadMore: () => void loadMore(next) }}
    >
      <List.EmptyView
        title="No Issues Found"
        actions={
          <ActionPanel>
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />
      <List.Section title={orderBy === "createdAt" ? "Created Recently" : "Updated Recently"}>
        {issues.map(({ workspace, issue, revision }) => (
          <CombinedIssueRow
            key={issueRowIdentity(workspace, issue.id)}
            workspace={workspace}
            issue={issue}
            loadWorkspace={loadWorkspace}
            mutate={mutateFor(workspace)}
            orderBy={orderBy}
            queryKey={query.key}
            revision={revision}
          />
        ))}
      </List.Section>
      {rows.map(
        ({ workspace, error }) =>
          error && (
            <List.Section key={workspace.connectionId} title={workspace.name}>
              <WorkspaceResultError workspace={workspace} error={error} retry={() => void refresh(workspace)} />
            </List.Section>
          ),
      )}
    </List>
  );
}
