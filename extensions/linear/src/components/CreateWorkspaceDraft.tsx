import { Action, ActionPanel, Cache, Detail, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState, type ReactNode } from "react";

import { getTeamPage, type TeamResult } from "../api/getTeams";
import { getTeamIcon } from "../helpers/teams";
import { workspaces, workspaceStateNamespace } from "../workspaces/connection";
import { recoverLegacyDraft, workspaceDraftKey, workspaceDraftName } from "../workspaces/drafts";
import { issueRowIdentity } from "../workspaces/issueBranding";
import { appendPageById } from "../workspaces/workspacePages";
import { workspaceRef } from "../workspaces/workspaceStore";

import View from "./View";
import { WorkspaceQueryList } from "./WorkspaceQueryList";

type Draft = { teamId?: string; teamIds?: string[]; title?: string; name?: string; description?: string };

export function CreateWorkspaceDraft<T extends Draft>({
  kind,
  draftValues,
  children,
}: {
  kind: "issue" | "project";
  draftValues?: T;
  children: (draftValues?: Partial<T>, chooseForDraft?: boolean, team?: TeamResult, resumeDraft?: boolean) => ReactNode;
}) {
  const [query, setQuery] = useState("");
  const snapshot = usePromise(workspaces.snapshot);
  const { data, error, isLoading } = usePromise(
    async (values: T | undefined) => values && recoverLegacyDraft(kind, values),
    [draftValues],
    { execute: !!draftValues },
  );
  if (draftValues && (isLoading || !data)) {
    return <Detail isLoading={!error} markdown={error?.message} navigationTitle="Restore Linear Draft" />;
  }
  if (!draftValues && !snapshot.data) {
    return (
      <Detail isLoading={!snapshot.error} markdown={snapshot.error?.message} navigationTitle="Connecting to Linear" />
    );
  }
  const entries = snapshot.data?.entries ?? [];
  if (!draftValues && entries.length > 1) {
    return (
      <WorkspaceQueryList
        navigationTitle={kind === "issue" ? "Create Issue • Select Team" : "Create Project • Select Team"}
        searchBarPlaceholder="Search teams or resume a draft"
        onSearchTextChange={setQuery}
        throttle
        emptyTitle="No Teams Found"
        query={{
          workspaces: entries,
          key: JSON.stringify(["create-teams", query]),
          load: (session, cursor) => getTeamPage(session, query, cursor),
          append: (previous, next) => ({ ...next, teams: appendPageById(previous.teams, next.teams) }),
        }}
        renderLocal={(workspace) => {
          const draft = workspaceDraftName(
            kind,
            new Cache({ namespace: workspaceStateNamespace(workspace) }).get(workspaceDraftKey(kind)),
          );
          const ref = workspaceRef(workspace);
          return (
            draft && (
              <List.Item
                id={`${workspace.connectionId}:draft`}
                title={draft}
                subtitle={`Draft • ${workspace.name}`}
                icon={Icon.Pencil}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Resume Draft"
                      target={<View workspace={ref}>{children(undefined, false, undefined, true)}</View>}
                    />
                  </ActionPanel>
                }
              />
            )
          );
        }}
        render={({ workspace, data }) =>
          data?.teams.map((team) => (
            <List.Item
              id={issueRowIdentity(workspace, team.id)}
              key={team.id}
              title={team.name}
              subtitle={workspace.name}
              icon={getTeamIcon(team, data.organization)}
              keywords={[team.key]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title={kind === "issue" ? "Create Issue in Team" : "Create Project in Team"}
                    target={<View workspace={workspaceRef(workspace)}>{children(undefined, false, team, false)}</View>}
                  />
                </ActionPanel>
              }
            />
          ))
        }
      />
    );
  }
  const chooseForDraft = !!data && !data.workspace;
  return (
    <View
      workspace={data?.workspace ?? (!draftValues && entries[0] ? workspaceRef(entries[0]) : undefined)}
      chooseForDraft={chooseForDraft}
    >
      {children(data?.values, chooseForDraft)}
    </View>
  );
}
