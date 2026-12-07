import { ActionPanel, Icon, List } from "@raycast/api";
import { useMemo, useState } from "react";

import { getActiveCycleIssues } from "./api/getIssues";
import { getTeamPage, type TeamResult } from "./api/getTeams";
import CreateIssueForm from "./components/CreateIssueForm";
import StateIssueList from "./components/StateIssueList";
import { SwitchWorkspaceAction, useWorkspace, WorkspacePush } from "./components/WorkspaceContext";
import { WorkspaceQueryList } from "./components/WorkspaceQueryList";
import { WorkspaceReadView } from "./components/WorkspaceReadView";
import { getTeamIcon } from "./helpers/teams";
import useIssues from "./hooks/useIssues";
import useMe from "./hooks/useMe";
import usePriorities from "./hooks/usePriorities";
import useTeams from "./hooks/useTeams";
import { useWorkspaceSetting } from "./hooks/useWorkspaceSetting";
import { issueRowIdentity } from "./workspaces/issueBranding";
import { appendPageById } from "./workspaces/workspacePages";
import type { Workspace } from "./workspaces/workspaceStore";

function ActiveCycle({ initialTeam }: { initialTeam?: TeamResult }) {
  const { workspace } = useWorkspace();
  const [teamQuery, setTeamQuery] = useState<string>("");
  const { teams, org, supportsTeamTypeahead, isLoadingTeams } = useTeams(teamQuery);
  const [selectedTeam, setSelectedTeam] = useWorkspaceSetting("active-cycle-team", "");
  const [chosenTeam, setChosenTeam] = useState(initialTeam?.id);
  const teamId = chosenTeam ?? (selectedTeam || teams?.[0]?.id);

  const { priorities, isLoadingPriorities } = usePriorities();
  const { me, isLoadingMe } = useMe();

  const availableTeams = useMemo(
    () =>
      initialTeam && !teams?.some(({ id }) => id === initialTeam.id) ? [initialTeam, ...(teams ?? [])] : (teams ?? []),
    [initialTeam, teams],
  );
  const team = availableTeams.find((team) => team.id === teamId);
  const cycleId = team?.activeCycle?.id;

  const { issues, isLoadingIssues, mutateList } = useIssues("getActiveCycleIssues", getActiveCycleIssues, [cycleId], {
    execute: !!cycleId && cycleId.trim().length > 0,
  });

  return (
    <List
      navigationTitle={`Active Cycle • ${workspace.name}`}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Change Team"
          onChange={(value) => {
            setChosenTeam(value);
            setSelectedTeam(value);
          }}
          value={teamId || "-"}
          {...(supportsTeamTypeahead && {
            throttle: true,
            onSearchTextChange: setTeamQuery,
            isLoading: isLoadingTeams,
          })}
        >
          {availableTeams.length === 0 && (
            <List.Dropdown.Item title="No team" value="-" key="-" icon={Icon.TwoPeople} />
          )}
          {availableTeams.map((team) => (
            <List.Dropdown.Item key={team.id} value={team.id} title={team.name} icon={getTeamIcon(team, org)} />
          ))}
        </List.Dropdown>
      }
      isLoading={isLoadingIssues || isLoadingTeams || isLoadingPriorities || isLoadingMe}
      searchBarPlaceholder="Filter by ID, title, status, assignee or priority"
      filtering={{ keepSectionOrder: true }}
    >
      <List.EmptyView
        title={cycleId ? "No issues" : "No active cycles"}
        description={cycleId ? "There are no issues in the active cycle." : "This team does not have active cycles."}
        actions={
          <ActionPanel>
            {cycleId && (
              <WorkspacePush
                title="Create Issue"
                target={
                  <CreateIssueForm
                    cycleId={cycleId}
                    teamId={teamId}
                    initialTeam={team}
                    priorities={priorities}
                    me={me}
                  />
                }
              />
            )}
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />
      <StateIssueList issues={issues} mutateList={mutateList} priorities={priorities} me={me} />
    </List>
  );
}

function ActiveCycleTeams({ workspaces }: { workspaces: Workspace[] }) {
  const [query, setQuery] = useState("");
  return (
    <WorkspaceQueryList
      navigationTitle="Active Cycle • Select a Team"
      searchBarPlaceholder="Search teams across workspaces"
      onSearchTextChange={setQuery}
      throttle
      emptyTitle="No Teams Found"
      query={{
        workspaces,
        key: JSON.stringify(["active-cycle-teams", query]),
        load: (session, cursor) => getTeamPage(session, query, cursor),
        append: (previous, next) => ({ ...next, teams: appendPageById(previous.teams, next.teams) }),
      }}
      render={({ workspace, data }) =>
        data?.teams.map((team) => (
          <List.Item
            key={issueRowIdentity(workspace, team.id)}
            id={issueRowIdentity(workspace, team.id)}
            title={team.name}
            subtitle={workspace.name}
            keywords={[team.key]}
            accessories={[{ text: team.activeCycle ? "Active Cycle" : "No Active Cycle" }]}
            icon={getTeamIcon(team, data.organization)}
            actions={
              <ActionPanel>
                <WorkspacePush title="Show Active Cycle" target={<ActiveCycle initialTeam={team} />} />
                <SwitchWorkspaceAction />
              </ActionPanel>
            }
          />
        ))
      }
    />
  );
}

export default function Command() {
  return (
    <WorkspaceReadView
      single={<ActiveCycle />}
      multiple={(workspaces) => <ActiveCycleTeams workspaces={workspaces} />}
    />
  );
}
