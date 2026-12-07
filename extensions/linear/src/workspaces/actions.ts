import { Keyboard, launchCommand, LaunchType, type Toast } from "@raycast/api";

import { WorkspaceError, type WorkspaceRef } from "./workspaceStore";

export function launchWorkspaceManager(workspace?: WorkspaceRef) {
  return launchCommand({ name: "switch-workspace", type: LaunchType.UserInitiated, context: { workspace } });
}

export async function refreshNotificationMenu() {
  try {
    await launchCommand({ name: "unread-notifications", type: LaunchType.Background });
  } catch {
    // Raycast rejects launches of disabled commands.
  }
}

export function workspaceErrorAction(error: unknown): Toast.ActionOptions | undefined {
  if (!(error instanceof WorkspaceError)) return undefined;
  return {
    title: error.kind === "authentication" ? "Update API Key" : "Manage Linear Workspaces",
    shortcut: Keyboard.Shortcut.Common.OpenWith,
    onAction: () => launchWorkspaceManager(error.kind === "authentication" ? error.workspace : undefined),
  };
}
