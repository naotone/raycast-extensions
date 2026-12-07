import { ActionPanel, List } from "@raycast/api";

import { getCreatedIssues, getMyIssuesPage } from "./api/getIssues";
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

function CreatedIssues() {
  const { issues, isLoadingIssues, mutateList } = useIssues("getCreatedIssues", getCreatedIssues);
  const { priorities, isLoadingPriorities } = usePriorities();
  const { me, isLoadingMe } = useMe();

  return (
    <List
      isLoading={isLoadingIssues || isLoadingPriorities || isLoadingMe}
      searchBarPlaceholder="Filter by ID, title, status, assignee or priority"
      filtering={{ keepSectionOrder: true }}
    >
      <List.EmptyView
        title="No issues"
        description="There are no issues created by you."
        actions={
          <ActionPanel>
            <WorkspacePush title="Create Issue" target={<CreateIssueForm priorities={priorities} me={me} />} />
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />
      <StateIssueList mutateList={mutateList} issues={issues} priorities={priorities} me={me} />
    </List>
  );
}

export default function Command() {
  return (
    <WorkspaceReadView
      single={<CreatedIssues />}
      multiple={(workspaces) => (
        <WorkspaceQueryList
          navigationTitle="Created Issues • All Workspaces"
          emptyTitle="No Created Issues"
          query={{
            workspaces,
            key: "my-issues:created",
            load: (session, cursor) => getMyIssuesPage(session, "created", cursor),
            append: appendPageById,
          }}
          render={(row, mutate) => (
            <WorkspaceIssueRows
              issues={groupIssuesByState(row.data ?? []).flatMap((group) => group.issues)}
              mutate={mutate}
            />
          )}
          filtering={{ keepSectionOrder: true }}
        />
      )}
    />
  );
}
