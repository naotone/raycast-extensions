import { getNotifications, type NotificationResult } from "../api/getNotifications";
import { getInboxNotifications } from "../api/inboxNotifications";
import { markInboxNotificationAsRead } from "../api/inboxNotifications";
import { updateNotification } from "../api/updateNotification";

import { connectWorkspace, workspaces, type WorkspaceSession } from "./connection";
import { readWorkspaces } from "./readScope";
import { workspaceQueue } from "./workspacePages";
import type { Workspace } from "./workspaceStore";

export function unreadNotifications(notifications: NotificationResult[] = [], grouped: boolean) {
  const now = new Date();
  return grouped
    ? notifications
    : notifications.filter((n) => !n.readAt && (!n.snoozedUntilAt || new Date(n.snoozedUntilAt) < now));
}

type MenuGroup = {
  workspace: Workspace;
  session?: WorkspaceSession;
  notifications: NotificationResult[];
  urlKey?: string;
  error?: Error;
};

export async function loadNotificationMenus(grouped: boolean) {
  const run = workspaceQueue();
  for (;;) {
    const snapshot = await workspaces.snapshot();
    const entries = readWorkspaces(snapshot);
    const groups = await Promise.all(
      entries.map((workspace) =>
        run(async (): Promise<MenuGroup> => {
          try {
            const session = await connectWorkspace(workspace);
            const { notifications, urlKey } = await (grouped
              ? getInboxNotifications(session)
              : getNotifications(session));
            return { workspace, session, notifications: unreadNotifications(notifications, grouped), urlKey };
          } catch (error) {
            return { workspace, notifications: [], error: error instanceof Error ? error : new Error(String(error)) };
          }
        }),
      ),
    );
    const versions = (entries: Workspace[]) => JSON.stringify(entries.map((workspace) => workspace.credentialVersion));
    if (versions(entries) === versions(readWorkspaces(await workspaces.snapshot()))) return groups;
  }
}

export function notificationCount(groups: { count?: number }[]) {
  return {
    count: groups.reduce((total, group) => total + (group.count ?? 0), 0),
    partial: groups.some((group) => group.count === undefined),
  };
}

export async function markWorkspaceNotificationsAsRead(
  session: WorkspaceSession,
  notifications: NotificationResult[],
  grouped = false,
) {
  const run = workspaceQueue();
  const readAt = new Date();
  const results = await Promise.allSettled(
    notifications.map(({ id }) =>
      run(() => (grouped ? markInboxNotificationAsRead(session, id) : updateNotification(session, { id, readAt }))),
    ),
  );
  const failure = results.find((result) => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
}
