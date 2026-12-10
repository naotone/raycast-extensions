import { ActionPanel, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useContext, useState, type ComponentProps } from "react";

import { getRecentIssues, searchIssues, type IssueDateOrder, type IssueResult } from "./api/getIssues";
import { CombinedWorkspaceIssues } from "./components/CombinedWorkspaceIssues";
import IssueListItem from "./components/IssueListItem";
import { SwitchWorkspaceAction, useWorkspace, WorkspaceReadContext } from "./components/WorkspaceContext";
import { WorkspaceIssueRows } from "./components/WorkspaceIssueRows";
import { WorkspaceQueryList, type WorkspaceQuery } from "./components/WorkspaceQueryList";
import { WorkspaceReadView } from "./components/WorkspaceReadView";
import useMe from "./hooks/useMe";
import usePriorities from "./hooks/usePriorities";
import useSearchIssues from "./hooks/useSearchIssues";
import { appendPageById } from "./workspaces/workspacePages";
import type { Workspace } from "./workspaces/workspaceStore";

type SearchProps = {
  query: string;
  setQuery: (query: string) => void;
  searchBarAccessory: ComponentProps<typeof List>["searchBarAccessory"];
};
type AllIssuesView = "grouped" | IssueDateOrder;

const allIssuesViews = [
  { title: "Grouped by Workspace", value: "grouped" },
  { title: "Updated Recently", value: "updatedAt" },
  { title: "Created Recently", value: "createdAt" },
] as const;

function SearchIssuesDropdown({ view, setView }: { view: AllIssuesView; setView: (view: AllIssuesView) => void }) {
  const read = useContext(WorkspaceReadContext);
  if (!read || read.entries.length < 2) return null;
  return (
    <List.Dropdown
      tooltip="Select Workspace or View"
      value={read.scope === "all" ? view : read.scope}
      onChange={(value) => {
        const selected = allIssuesViews.find((option) => option.value === value);
        if (selected) setView(selected.value);
        read.setScope(selected ? "all" : value);
      }}
    >
      <List.Dropdown.Section title="All Workspaces">
        {allIssuesViews.map(({ title, value }) => (
          <List.Dropdown.Item key={value} title={title} value={value} />
        ))}
      </List.Dropdown.Section>
      <List.Dropdown.Section title="Single Workspace">
        {read.entries.map(({ name, connectionId }) => (
          <List.Dropdown.Item key={connectionId} title={name} value={connectionId} />
        ))}
      </List.Dropdown.Section>
    </List.Dropdown>
  );
}

function SearchIssues({ query, setQuery, searchBarAccessory }: SearchProps) {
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
      searchBarAccessory={searchBarAccessory}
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

function SearchAllIssues({
  workspaces,
  query,
  setQuery,
  searchBarAccessory,
  view,
}: SearchProps & { workspaces: Workspace[]; view: AllIssuesView }) {
  const orderBy = view === "grouped" ? undefined : view;
  const pages: WorkspaceQuery<IssueResult[]> = {
    key: JSON.stringify(orderBy ? ["all-issues", query, orderBy] : ["all-issues", query]),
    workspaces,
    async load(session, cursor) {
      const { issues, pageInfo } = await (query
        ? searchIssues(session, query, cursor, undefined, undefined, orderBy)
        : getRecentIssues(session, cursor, orderBy));
      return { data: issues ?? [], cursor: pageInfo?.hasNextPage ? pageInfo.endCursor : undefined };
    },
    append: appendPageById,
  };
  const props = {
    navigationTitle: "Search Issues • All Workspaces",
    searchBarPlaceholder: "Search issues across workspaces",
    searchText: query,
    onSearchTextChange: setQuery,
    throttle: true,
    filtering: false,
    searchBarAccessory,
    query: pages,
  };
  if (orderBy) return <CombinedWorkspaceIssues {...props} orderBy={orderBy} />;
  return (
    <WorkspaceQueryList
      {...props}
      emptyTitle="No Issues Found"
      render={(row, mutate) => <WorkspaceIssueRows issues={row.data ?? []} mutate={mutate} />}
    />
  );
}

export default function Command() {
  const [query, setQuery] = useState("");
  const [view, setView] = useCachedState<AllIssuesView>("search-issues:all-workspaces-view", "grouped");
  const searchBarAccessory = <SearchIssuesDropdown view={view} setView={setView} />;
  const props = { query, setQuery, searchBarAccessory };
  return (
    <WorkspaceReadView
      single={<SearchIssues {...props} />}
      multiple={(workspaces) => <SearchAllIssues {...props} workspaces={workspaces} view={view} />}
    />
  );
}
