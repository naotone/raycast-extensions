import { ActionPanel, getPreferenceValues, Icon, List, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";

import { getCustomViews, type CustomViewResult } from "./api/getCustomViews";
import IssueListItem from "./components/IssueListItem";
import OpenInLinear from "./components/OpenInLinear";
import { SwitchWorkspaceAction, useWorkspace, WorkspacePush } from "./components/WorkspaceContext";
import { WorkspaceQueryList } from "./components/WorkspaceQueryList";
import { WorkspaceDropdown, WorkspaceReadView } from "./components/WorkspaceReadView";
import { getIcon } from "./helpers/icons";
import { useCustomViews, useCustomViewIssues } from "./hooks/useCustomViews";
import useMe from "./hooks/useMe";
import usePriorities from "./hooks/usePriorities";
import { issueRowIdentity } from "./workspaces/issueBranding";

function CustomViewIssues({ viewId, viewName }: { viewId: string; viewName: string }) {
  const { issues, issuesError, isLoadingIssues, mutateList } = useCustomViewIssues(viewId);
  const { priorities, isLoadingPriorities } = usePriorities();
  const { me, isLoadingMe } = useMe();

  useEffect(() => {
    if (issuesError) {
      showToast({ style: Toast.Style.Failure, title: "Failed to load issues", message: issuesError.message });
    }
  }, [issuesError]);

  const numberOfIssues = issues?.length === 1 ? "1 issue" : `${issues?.length ?? 0} issues`;

  return (
    <List
      navigationTitle={viewName}
      isLoading={isLoadingIssues || isLoadingPriorities || isLoadingMe}
      searchBarPlaceholder="Filter issues"
    >
      <List.Section title={viewName} subtitle={numberOfIssues}>
        {issues?.map((issue) => (
          <IssueListItem issue={issue} key={issue.id} mutateList={mutateList} priorities={priorities} me={me} />
        ))}
      </List.Section>
    </List>
  );
}

function CustomViewList({ query, setQuery }: { query: string; setQuery: (query: string) => void }) {
  const { workspace } = useWorkspace();
  const { customViews, customViewsError, isLoadingCustomViews } = useCustomViews();

  useEffect(() => {
    if (customViewsError) {
      showToast({
        style: Toast.Style.Failure,
        title: "Failed to load custom views",
        message: customViewsError.message,
      });
    }
  }, [customViewsError]);

  return (
    <List
      navigationTitle={`Search Custom Views • ${workspace.name}`}
      isLoading={isLoadingCustomViews}
      searchBarPlaceholder="Search custom views"
      searchText={query}
      onSearchTextChange={setQuery}
      filtering
      searchBarAccessory={<WorkspaceDropdown />}
    >
      <List.EmptyView
        title="No Custom Views Found"
        actions={
          <ActionPanel>
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />
      <CustomViewRows customViews={customViews} />
    </List>
  );
}

function CustomViewRows({ customViews }: { customViews?: CustomViewResult[] }) {
  const { workspace } = useWorkspace();
  const { primaryAction } = getPreferenceValues<Preferences>();
  return customViews?.map((view) => {
    const accessories: List.Item.Accessory[] = [];

    if (view.team) {
      accessories.push({ tag: view.team.name, tooltip: `Team: ${view.team.name}` });
    }

    if (view.shared) {
      accessories.push({ icon: Icon.TwoPeople, tooltip: "Shared view" });
    }

    return (
      <List.Item
        key={issueRowIdentity(workspace, view.id)}
        id={issueRowIdentity(workspace, view.id)}
        icon={getIcon({ icon: view.icon ?? undefined, color: view.color ?? undefined, fallbackIcon: Icon.Layers })}
        title={view.name}
        accessories={accessories}
        actions={
          <ActionPanel>
            {primaryAction === "openInLinear" ? <OpenInLinear title="Open View" url={view.url} /> : null}
            <WorkspacePush
              title="Show Issues"
              icon={Icon.List}
              target={<CustomViewIssues viewId={view.id} viewName={view.name} />}
            />
            {primaryAction === "openInLinear" ? null : <OpenInLinear title="Open View" url={view.url} />}
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />
    );
  });
}

export default function Command() {
  const [query, setQuery] = useState("");
  return (
    <WorkspaceReadView
      single={<CustomViewList {...{ query, setQuery }} />}
      multiple={(workspaces) => (
        <WorkspaceQueryList
          navigationTitle="Search Custom Views • All Workspaces"
          searchText={query}
          onSearchTextChange={setQuery}
          filtering
          emptyTitle="No Custom Views Found"
          query={{
            workspaces,
            key: "custom-views",
            load: async (session) => ({ data: await getCustomViews(session) }),
          }}
          render={(row) => <CustomViewRows customViews={row.data} />}
        />
      )}
    />
  );
}

export { CustomViewIssues };
