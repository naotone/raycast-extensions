import { Action, ActionPanel, Form, Icon, open, Toast, showToast, Keyboard } from "@raycast/api";
import { useForm, FormValidation } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";

import { getAllTeams } from "../api/getTeams";
import { getErrorMessage } from "../helpers/errors";
import { isLinearInstalled } from "../helpers/isLinearInstalled";
import { projectStatusIcon } from "../helpers/projects";
import { getTeamIcon } from "../helpers/teams";
import { getUserIcon } from "../helpers/users";
import useProjectStatuses from "../hooks/useProjectStatuses";
import useUsers from "../hooks/useUsers";
import { useWorkspacePromise } from "../hooks/useWorkspacePromise";
import { useWorkspaceSetting } from "../hooks/useWorkspaceSetting";
import { workspaceErrorAction } from "../workspaces/actions";
import { workspaceDraftKey } from "../workspaces/drafts";

import { SwitchWorkspaceAction, useWorkspace } from "./WorkspaceContext";

export type CreateProjectValues = {
  teamIds: string[];
  name: string;
  description: string;
  leadId: string;
  memberIds: string[];
  startDate: Date | null;
  targetDate: Date | null;
  statusId: string;
};

export default function CreateProjectForm({
  draftValues,
  chooseForDraft,
  teamId,
  resumeDraft,
}: {
  draftValues?: Partial<CreateProjectValues>;
  chooseForDraft?: boolean;
  teamId?: string;
  resumeDraft?: boolean;
}) {
  const session = useWorkspace();
  const { linearClient } = session;
  const [defaults, saveDefaults] = useWorkspaceSetting<Partial<Pick<CreateProjectValues, "statusId" | "leadId">>>(
    "create-project-defaults",
    {},
  );
  const [savedDraft, saveDraft] = useWorkspaceSetting<CreateProjectValues | null>(workspaceDraftKey("project"), null);
  const draft = draftValues ?? (resumeDraft === false ? undefined : savedDraft);
  const ownsDraft = useRef(resumeDraft !== false);

  const { data: teamData, isLoading: isLoadingTeams } = useWorkspacePromise("project-team-options", getAllTeams, []);
  const { users, isLoadingUsers } = useUsers();

  const [leadQuery, setLeadQuery] = useState<string>("");
  const { users: leads, supportsUserTypeahead, isLoadingUsers: isLoadingLeads } = useUsers(leadQuery);
  const { states, isLoadingStates } = useProjectStatuses();

  const { handleSubmit, itemProps, values, focus, reset } = useForm<CreateProjectValues>({
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating project" });

      try {
        const { success, project } = await linearClient.createProject({
          teamIds: values.teamIds,
          name: values.name,
          description: values.description,
          statusId: values.statusId,
          ...(values.leadId ? { leadId: values.leadId } : {}),
          memberIds: values.memberIds,
          ...(values.startDate ? { startDate: values.startDate } : {}),
          ...(values.targetDate ? { targetDate: values.targetDate } : {}),
        });

        const projectResult = await project;

        if (success && projectResult) {
          saveDefaults({ statusId: values.statusId, leadId: values.leadId });
          saveDraft(null);
          toast.style = Toast.Style.Success;
          toast.title = `Created Project`;

          toast.primaryAction = {
            title: isLinearInstalled ? "Open Project in Linear" : "Open Project in Browser",
            shortcut: Keyboard.Shortcut.Common.OpenWith,
            onAction: () => {
              if (isLinearInstalled) {
                open(projectResult.url, "Linear");
              } else {
                open(projectResult.url);
              }
            },
          };

          reset({
            teamIds: [],
            name: "",
            description: "",
            leadId: "",
            memberIds: [],
            startDate: null,
            targetDate: null,
          });
          focus("teamIds");
        }
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to create project";
        toast.message = getErrorMessage(error);
        toast.primaryAction = workspaceErrorAction(error);
      }
    },
    validation: {
      teamIds: FormValidation.Required,
      name: FormValidation.Required,
    },
    initialValues: {
      teamIds: draft?.teamIds ?? (teamId ? [teamId] : []),
      name: draft?.name,
      description: draft?.description,
      statusId: draft?.statusId ?? (chooseForDraft ? undefined : defaults.statusId),
      leadId: draft?.leadId ?? (chooseForDraft ? undefined : defaults.leadId),
      memberIds: draft?.memberIds ?? [],
      startDate: draft?.startDate,
      targetDate: draft?.targetDate,
    },
  });

  useEffect(() => {
    if (values.name || values.description || values.startDate || values.targetDate) {
      ownsDraft.current = true;
      saveDraft(values);
    } else if (ownsDraft.current) saveDraft(null);
  }, [values, saveDraft]);

  return (
    <Form
      navigationTitle={`Create Project • ${session.workspace.name}`}
      isLoading={isLoadingTeams || isLoadingUsers || isLoadingLeads || isLoadingStates}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Project" onSubmit={handleSubmit} />
          <SwitchWorkspaceAction />
        </ActionPanel>
      }
    >
      <Form.TagPicker title="Team(s)" placeholder="Add team" {...itemProps.teamIds}>
        {teamData?.teams.map((team) => (
          <Form.TagPicker.Item
            key={team.id}
            value={team.id}
            title={team.name}
            icon={getTeamIcon(team, teamData.organization)}
          />
        ))}
      </Form.TagPicker>

      <Form.Separator />

      <Form.TextField title="Name" placeholder="Project name" {...itemProps.name} />

      <Form.TextArea
        title="Description"
        placeholder="Add some details (supports Markdown, e.g. **bold**)"
        {...itemProps.description}
      />

      <Form.Separator />

      <Form.Dropdown title="Status" {...itemProps.statusId}>
        {states?.map((status) => (
          <Form.Dropdown.Item
            key={status.id}
            value={status.id}
            title={status.name}
            icon={{ source: projectStatusIcon[status.type], tintColor: status.color }}
          />
        ))}
      </Form.Dropdown>

      <Form.Dropdown
        title="Lead"
        {...itemProps.leadId}
        {...(supportsUserTypeahead && { onSearchTextChange: setLeadQuery, throttle: true, isLoading: isLoadingLeads })}
      >
        <Form.Dropdown.Item title="Unassigned" value="" icon={Icon.Person} />

        {leads?.map((user) => {
          return <Form.Dropdown.Item title={user.name} value={user.id} key={user.id} icon={getUserIcon(user)} />;
        })}
      </Form.Dropdown>

      {users && users.length > 0 ? (
        <Form.TagPicker title="Members" placeholder="Add members" {...itemProps.memberIds}>
          {users?.map((user) => (
            <Form.TagPicker.Item key={user.id} value={user.id} title={user.name} icon={getUserIcon(user)} />
          ))}
        </Form.TagPicker>
      ) : null}

      <Form.DatePicker title="Start Date" type={Form.DatePicker.Type.Date} {...itemProps.startDate} />

      <Form.DatePicker title="Target Date" type={Form.DatePicker.Type.Date} {...itemProps.targetDate} />
    </Form>
  );
}
