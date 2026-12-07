import { ActionPanel, getPreferenceValues, Icon, List } from "@raycast/api";
import type { MutatePromise } from "@raycast/utils";
import { format } from "date-fns";
import { ComponentProps, ReactElement } from "react";

import { getFavorites } from "./api/favorites";
import type { IssueResult } from "./api/getIssues";
import OpenInLinear from "./components/OpenInLinear";
import { SwitchWorkspaceAction, useWorkspace } from "./components/WorkspaceContext";
import { WorkspacePush } from "./components/WorkspaceContext";
import { WorkspaceIssueRows } from "./components/WorkspaceIssueRows";
import { WorkspaceQueryList } from "./components/WorkspaceQueryList";
import { WorkspaceReadView } from "./components/WorkspaceReadView";
import { formatCycle } from "./helpers/cycles";
import { getLabelOpenProps } from "./helpers/favorites";
import { getIcon } from "./helpers/icons";
import { getInitiativeIcon } from "./helpers/initiatives";
import { getProjectIcon } from "./helpers/projects";
import { getUserIcon } from "./helpers/users";
import { useWorkspacePromise } from "./hooks/useWorkspacePromise";
import { CustomViewIssues } from "./search-custom-views";
import { issueRowIdentity } from "./workspaces/issueBranding";

type FavoritesData = Awaited<ReturnType<typeof getFavorites>>;

function FavoriteRows({ data, mutate }: { data?: FavoritesData; mutate: MutatePromise<FavoritesData | undefined> }) {
  const { workspace } = useWorkspace();
  const { primaryAction } = getPreferenceValues<Preferences>();

  const favorites = data?.favorites ?? [];
  const urlKey = data?.organization?.urlKey;

  const baseLinearUrl = `https://linear.app/${urlKey}`;
  const mutateIssues: MutatePromise<IssueResult[] | undefined> = (request) => mutate(request);

  return favorites.map(
    ({ id, type, url, customView, cycle, document, issue, label, project, initiative, user, updatedAt }) => {
      let props: Pick<List.Item.Props, "icon" | "title"> | null = null;
      let openInLinearProps: ComponentProps<typeof OpenInLinear> | null = null;
      let customAction: ReactElement | null = null;

      if (type === "customView" && customView) {
        props = {
          icon: getIcon({
            icon: customView.icon ?? undefined,
            color: customView.color ?? undefined,
            fallbackIcon: Icon.Layers,
          }),
          title: customView.name,
        };

        const openView = <OpenInLinear title="Open View" url={baseLinearUrl + `/view/${customView.id}`} />;

        customAction = (
          <ActionPanel>
            {primaryAction === "openInLinear" ? openView : null}
            <WorkspacePush
              title="Show Issues"
              icon={Icon.List}
              target={<CustomViewIssues viewId={customView.id} viewName={customView.name} />}
            />
            {primaryAction === "openInLinear" ? null : openView}
          </ActionPanel>
        );
      }

      if (type === "cycle" && cycle) {
        const formattedCycle = formatCycle(cycle);
        props = {
          icon: { source: formattedCycle.icon },
          title: formattedCycle.title,
        };

        openInLinearProps = {
          title: "Open Cycle",
          url: baseLinearUrl + `/team/${cycle.team.key}/cycle/${cycle.number}`,
        };
      }

      if (type === "document" && document) {
        props = {
          icon: { source: Icon.Document, tintColor: document.color },
          title: document.title,
        };

        openInLinearProps = {
          title: "Open Document",
          url: baseLinearUrl + `/document/${document.id}`,
        };
      }

      if (type === "issue" && issue)
        return <WorkspaceIssueRows key={issueRowIdentity(workspace, id)} issues={[issue]} mutate={mutateIssues} />;

      if (type === "label" && label) {
        props = {
          icon: { source: Icon.Dot, tintColor: label.color },
          title: label.name,
        };

        openInLinearProps = getLabelOpenProps(url);
      }

      if (type === "project" && project) {
        props = {
          icon: getProjectIcon(project),
          title: project.name,
        };

        openInLinearProps = {
          title: "Open Project",
          url: project.url,
        };
      }

      if (type === "initiative" && initiative) {
        props = {
          icon: getInitiativeIcon(initiative),
          title: initiative.name,
        };

        openInLinearProps = {
          title: "Open Initiative",
          url: baseLinearUrl + `/initiative/${initiative.id}`,
        };
      }

      if (type === "user" && user) {
        props = {
          icon: getUserIcon(user),
          title: user.name,
        };

        openInLinearProps = {
          title: "Open User",
          url: user.url,
        };
      }

      if (props) {
        const updated = new Date(updatedAt);
        const actions = customAction ? (
          customAction
        ) : openInLinearProps ? (
          <ActionPanel>
            <OpenInLinear {...openInLinearProps} />
            <SwitchWorkspaceAction />
          </ActionPanel>
        ) : undefined;
        return (
          <List.Item
            id={issueRowIdentity(workspace, id)}
            key={issueRowIdentity(workspace, id)}
            {...props}
            {...(actions ? { actions } : {})}
            accessories={[
              {
                date: updated,
                tooltip: `Updated: ${format(updated, "EEEE d MMMM yyyy 'at' HH:mm")}`,
              },
            ]}
          />
        );
      }
    },
  );
}

function Favorites() {
  const { data, isLoading, mutate } = useWorkspacePromise("favorites-with-issue-details", getFavorites, []);
  return (
    <List isLoading={isLoading}>
      <List.EmptyView
        title="No Favorites"
        actions={
          <ActionPanel>
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />
      <FavoriteRows data={data} mutate={mutate} />
    </List>
  );
}

export default function Command() {
  return (
    <WorkspaceReadView
      single={<Favorites />}
      multiple={(workspaces) => (
        <WorkspaceQueryList
          navigationTitle="Favorites • All Workspaces"
          emptyTitle="No Favorites"
          query={{ workspaces, key: "favorites", load: async (session) => ({ data: await getFavorites(session) }) }}
          render={(row, mutate) => <FavoriteRows data={row.data} mutate={mutate} />}
        />
      )}
    />
  );
}
