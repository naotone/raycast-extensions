import { ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";

import { getMyIssuesByView, getMyIssuesPage, MyIssuesView } from "./api/getIssues";
import CreateIssueForm from "./components/CreateIssueForm";
import StateIssueList, { groupIssuesByState } from "./components/StateIssueList";
import { SwitchWorkspaceAction, WorkspacePush } from "./components/WorkspaceContext";
import { WorkspaceIssueRows } from "./components/WorkspaceIssueRows";
import { WorkspaceQueryList } from "./components/WorkspaceQueryList";
import { WorkspaceReadView } from "./components/WorkspaceReadView";
import useIssues from "./hooks/useIssues";
import useMe from "./hooks/useMe";
import usePriorities from "./hooks/usePriorities";
import { appendPageById } from "./workspaces/workspacePages";
import type { Workspace } from "./workspaces/workspaceStore";

const views: { id: MyIssuesView; title: string; icon: Icon; emptyDescription: string }[] = [
  {
    id: "assigned",
    title: "Assigned",
    icon: Icon.Person,
    emptyDescription: "There are no issues assigned to you.",
  },
  {
    id: "created",
    title: "Created",
    icon: Icon.PlusCircle,
    emptyDescription: "There are no issues created by you.",
  },
  {
    id: "subscribed",
    title: "Subscribed",
    icon: Icon.Bell,
    emptyDescription: "There are no issues you are subscribed to.",
  },
];

type ViewProps = { view: MyIssuesView; setView: (view: MyIssuesView) => void };

function MyIssues({ view, setView }: ViewProps) {
  const { issues, isLoadingIssues, mutateList } = useIssues("getMyIssuesByView", getMyIssuesByView, [view]);
  const { priorities, isLoadingPriorities } = usePriorities();
  const { me, isLoadingMe } = useMe();

  const selectedView = views.find(({ id }) => id === view) ?? views[0];

  return (
    <List
      isLoading={isLoadingIssues || isLoadingPriorities || isLoadingMe}
      searchBarPlaceholder="Filter by ID, title, status, assignee or priority"
      filtering={{ keepSectionOrder: true }}
      searchBarAccessory={
        <List.Dropdown tooltip="Change View" value={view} onChange={(value) => setView(value as MyIssuesView)}>
          {views.map(({ id, title, icon }) => (
            <List.Dropdown.Item key={id} value={id} title={title} icon={icon} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title="No issues"
        description={selectedView.emptyDescription}
        actions={
          <ActionPanel>
            <WorkspacePush
              title="Create Issue"
              target={
                <CreateIssueForm
                  assigneeId={view === "assigned" ? me?.id : undefined}
                  priorities={priorities}
                  me={me}
                />
              }
            />
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />

      <StateIssueList mutateList={mutateList} issues={issues} priorities={priorities} me={me} />
    </List>
  );
}

function MyIssuesAcrossWorkspaces({ workspaces, view, setView }: ViewProps & { workspaces: Workspace[] }) {
  return (
    <WorkspaceQueryList
      navigationTitle="My Issues • All Workspaces"
      emptyTitle="No Issues Found"
      searchBarPlaceholder="Filter by ID, title, status, assignee or priority"
      filtering={{ keepSectionOrder: true }}
      searchBarAccessory={
        <List.Dropdown tooltip="Change View" value={view} onChange={(value) => setView(value as MyIssuesView)}>
          {views.map(({ id, title, icon }) => (
            <List.Dropdown.Item key={id} value={id} title={title} icon={icon} />
          ))}
        </List.Dropdown>
      }
      query={{
        workspaces,
        key: `my-issues:${view}`,
        load: (session, cursor) => getMyIssuesPage(session, view, cursor),
        append: appendPageById,
      }}
      render={(row, mutate) => (
        <WorkspaceIssueRows
          issues={groupIssuesByState(row.data ?? []).flatMap((group) => group.issues)}
          mutate={mutate}
        />
      )}
    />
  );
}

export default function Command() {
  const [view, setView] = useState<MyIssuesView>("assigned");
  return (
    <WorkspaceReadView
      single={<MyIssues {...{ view, setView }} />}
      multiple={(workspaces) => <MyIssuesAcrossWorkspaces {...{ view, setView, workspaces }} />}
    />
  );
}
