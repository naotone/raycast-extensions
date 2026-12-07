import { Clipboard, closeMainWindow, getPreferenceValues, open, Toast, showToast, Keyboard } from "@raycast/api";

import { workspaceErrorAction } from "./workspaces/actions";
import { workspaces, type WorkspaceSession } from "./workspaces/connection";
import { runQuickWrite } from "./workspaces/quickWrite";

type QuickIssueArguments = Pick<Arguments.CreateIssueForMyself, "title"> &
  Partial<Pick<Arguments.CreateIssueForMyself, "description" | "workspace">>;

export default function command({ arguments: args }: { arguments: QuickIssueArguments }) {
  const { shouldCloseMainWindow } = getPreferenceValues<Preferences.CreateIssueForMyself>();
  return runQuickWrite(
    { kind: "issue", title: args.title, description: args.description },
    args.workspace,
    shouldCloseMainWindow,
    (session) => submitIssueForMyself(session, args, shouldCloseMainWindow),
  );
}

export async function submitIssueForMyself(
  session: WorkspaceSession,
  args: { title: string; description?: string },
  shouldCloseMainWindow: boolean,
) {
  let toast: Toast | undefined;

  try {
    const { workspace, linearClient } = session;
    toast = await showToast({ style: Toast.Style.Animated, title: `Creating issue in ${workspace.name}` });
    const progressToast = toast;

    const { teamKey, statusName } = await workspaces.quickIssuePreferences(workspace);

    if (shouldCloseMainWindow) {
      await closeMainWindow();
    }

    const viewer = await linearClient.viewer;
    let teamId: string | undefined;

    if (teamKey) {
      const key = teamKey.trim().toUpperCase();
      const { nodes } = await linearClient.teams({ filter: { key: { eq: key } } });
      teamId = nodes[0]?.id;
      if (!teamId) throw new Error(`Team "${key}" was not found in ${workspace.name}.`);
    }

    if (!teamId) {
      const { nodes } = await viewer.teams({ first: 1 });
      teamId = nodes[0]?.id;
    }

    if (!teamId) {
      throw Error("No team found");
    }

    let stateId: string | undefined;

    if (statusName) {
      const states = await linearClient.workflowStates({
        filter: {
          team: { id: { eq: teamId } },
          name: { eq: statusName },
        },
      });

      const state = states.nodes[0];

      if (!state) {
        throw Error(`Status "${statusName}" not found`);
      }

      stateId = state.id;
    }

    const payload = await linearClient.createIssue({
      teamId: teamId,
      title: args.title,
      description: args.description,
      assigneeId: viewer.id,
      stateId: stateId,
    });

    const issue = await payload.issue;
    if (!payload.success || !issue) {
      throw Error("Something went wrong");
    }

    toast.style = Toast.Style.Success;
    toast.title = `${workspace.name} • Created ${issue.identifier}`;
    toast.primaryAction = {
      title: "Open Issue",
      shortcut: Keyboard.Shortcut.Common.OpenWith,
      onAction: async () => {
        await open(issue.url);
        await progressToast.hide();
      },
    };

    toast.secondaryAction = {
      title: "Copy Issue ID",
      shortcut: Keyboard.Shortcut.Common.Copy,
      onAction: () => Clipboard.copy(issue.identifier),
    };
    return true;
  } catch (e) {
    toast ??= await showToast({ style: Toast.Style.Failure, title: "Failed creating issue" });
    toast.style = Toast.Style.Failure;
    toast.title = "Failed creating issue";
    toast.message = e instanceof Error ? e.message : String(e);
    toast.primaryAction = workspaceErrorAction(e) ?? {
      title: "Copy Error Log",
      shortcut: Keyboard.Shortcut.Common.Copy,
      onAction: () => Clipboard.copy(e instanceof Error ? (e.stack ?? e.message) : String(e)),
    };
    return false;
  }
}
