import { ActionPanel, List } from "@raycast/api";
import { useState } from "react";

import { getLastUpdatedIssues, searchIssues } from "./api/getIssues";
import IssueListItem from "./components/IssueListItem";
import { SwitchWorkspaceAction, useWorkspace } from "./components/WorkspaceContext";
import { WorkspaceIssueRows } from "./components/WorkspaceIssueRows";
import { WorkspaceQueryList } from "./components/WorkspaceQueryList";
import { WorkspaceDropdown, WorkspaceReadView } from "./components/WorkspaceReadView";
import useMe from "./hooks/useMe";
import usePriorities from "./hooks/usePriorities";
import useSearchIssues from "./hooks/useSearchIssues";
import { appendPageById } from "./workspaces/workspacePages";
import type { Workspace } from "./workspaces/workspaceStore";

type SearchProps = { query: string; setQuery: (query: string) => void };

function SearchIssues({ query, setQuery }: SearchProps) {
  const { workspace } = useWorkspace();

  const { isLoading, data, mutate, pagination } = useSearchIssues(query);
  const { priorities, isLoadingPriorities } = usePriorities();
  const { me, isLoadingMe } = useMe();

  const numberOfIssues = data?.length === 1 ? "1 issue" : `${data?.length} issues`;

  return (
    <List
      navigationTitle={`Search Issues • ${workspace.name}`}
      isLoading={isLoading || isLoadingPriorities || isLoadingMe}
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      searchBarPlaceholder="Search issues across projects"
      searchBarAccessory={<WorkspaceDropdown />}
      pagination={pagination}
    >
      <List.EmptyView
        title="No Issues Found"
        actions={
          <ActionPanel>
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />
      <List.Section title="Updated Recently" subtitle={numberOfIssues}>
        {data?.map((issue) => (
          <IssueListItem issue={issue} key={issue.id} mutateList={mutate} priorities={priorities} me={me} />
        ))}
      </List.Section>
    </List>
  );
}

function SearchAllIssues({ workspaces, query, setQuery }: SearchProps & { workspaces: Workspace[] }) {
  return (
    <WorkspaceQueryList
      navigationTitle="Search Issues • All Workspaces"
      searchBarPlaceholder="Search issues across workspaces"
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      filtering={false}
      emptyTitle="No Issues Found"
      query={{
        key: JSON.stringify(["all-issues", query]),
        workspaces,
        async load(session, cursor) {
          const { issues, pageInfo } = await (query
            ? searchIssues(session, query, cursor)
            : getLastUpdatedIssues(session, cursor));
          return { data: issues ?? [], cursor: pageInfo?.hasNextPage ? pageInfo.endCursor : undefined };
        },
        append: appendPageById,
      }}
      render={(row, mutate) => <WorkspaceIssueRows issues={row.data ?? []} mutate={mutate} />}
    />
  );
}

export default function Command() {
  const [query, setQuery] = useState("");
  return (
    <WorkspaceReadView
      single={<SearchIssues {...{ query, setQuery }} />}
      multiple={(workspaces) => <SearchAllIssues {...{ query, setQuery, workspaces }} />}
    />
  );
}
