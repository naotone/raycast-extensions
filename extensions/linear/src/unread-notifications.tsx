import {
  getApplications,
  MenuBarExtra,
  open,
  launchCommand,
  LaunchType,
  getPreferenceValues,
  Icon,
  openCommandPreferences,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";

import type { NotificationResult } from "./api/getNotifications";
import { getNotificationURL } from "./helpers/notifications";
import { getUserIcon } from "./helpers/users";
import { launchWorkspaceManager } from "./workspaces/actions";
import {
  loadNotificationMenus,
  markWorkspaceNotificationsAsRead,
  notificationCount,
} from "./workspaces/notificationMenu";
import { WorkspaceError, workspaceRef } from "./workspaces/workspaceStore";

const preferences = getPreferenceValues<Preferences.UnreadNotifications>();
const logo = { source: { dark: "dark/linear.svg", light: "light/linear.svg" } };
type Groups = Awaited<ReturnType<typeof loadNotificationMenus>>;

function openNotificationView(group?: Groups[number]) {
  return launchCommand({
    name: "notifications",
    type: LaunchType.UserInitiated,
    context: group ? { workspace: workspaceRef(group.workspace) } : undefined,
  });
}

async function openInLinear(url: string) {
  const applications = await getApplications();
  await open(
    url,
    applications.find((app) => app.bundleId === "com.linear"),
  );
}

function truncate(text: string, limit: number) {
  return text.length > limit ? text.slice(0, limit).trim() + "…" : text;
}

export default function Command() {
  const { data, error, isLoading, mutate } = usePromise(loadNotificationMenus, [preferences.groupNotifications], {
    onError: () => {},
  });
  const groups = data ?? [];
  const { count, partial } = notificationCount(
    groups.map((group) => ({ count: group.error ? undefined : group.notifications.length })),
  );
  if (!preferences.alwaysShow && !isLoading && data?.length && !partial && !count) return null;
  const caption = partial ? (count ? `${count} • Partial` : "Partial") : count ? String(count) : undefined;

  async function markRead(group: Groups[number], notifications: NotificationResult[]) {
    if (!group.session) return;
    try {
      await markWorkspaceNotificationsAsRead(group.session, notifications, preferences.groupNotifications);
      const ids = new Set(notifications.map(({ id }) => id));
      await mutate(undefined, {
        shouldRevalidateAfter: false,
        optimisticUpdate: (current) =>
          (current ?? groups).map((item) =>
            item.workspace.connectionId === group.workspace.connectionId
              ? { ...item, notifications: item.notifications.filter(({ id }) => !ids.has(id)) }
              : item,
          ),
      });
    } catch (error) {
      await showHUD(error instanceof Error ? error.message : String(error));
      await mutate();
    }
  }

  return (
    <MenuBarExtra title={caption} icon={logo} isLoading={isLoading}>
      {error && <MenuBarExtra.Item title={error.message} />}
      {groups.map((group) => {
        const { workspace, notifications } = group;
        const inbox = `https://linear.app/${group.urlKey ?? workspace.urlKey}/inbox`;
        const needsKey = group.error instanceof WorkspaceError && group.error.kind === "authentication";
        return (
          <MenuBarExtra.Section key={workspace.connectionId} title={workspace.name}>
            {group.error ? (
              <>
                <MenuBarExtra.Item title={`Could Not Load ${workspace.name}`} subtitle={group.error.message} />
                {needsKey ? (
                  <MenuBarExtra.Item
                    title={`Update API Key for ${workspace.name}`}
                    icon={Icon.Key}
                    onAction={() => launchWorkspaceManager(workspaceRef(workspace))}
                  />
                ) : (
                  <MenuBarExtra.Item title="Retry Notifications" icon={Icon.ArrowClockwise} onAction={() => mutate()} />
                )}
              </>
            ) : (
              <>
                <MenuBarExtra.Item
                  title={`Open ${workspace.name} Inbox`}
                  icon="linear-app-icon.png"
                  onAction={() => openInLinear(inbox)}
                />
                <MenuBarExtra.Item
                  title={`View Notifications in ${workspace.name}`}
                  icon={Icon.Eye}
                  onAction={() => openNotificationView(group)}
                />
                {notifications.length ? (
                  <MenuBarExtra.Item
                    title={`Mark All as Read in ${workspace.name}`}
                    icon={Icon.CheckCircle}
                    onAction={() => markRead(group, notifications)}
                  />
                ) : (
                  <MenuBarExtra.Item title="No Unread Notifications" />
                )}
                {notifications.map((notification) => {
                  const title = truncate(notification.subtitle, 30);
                  const icon = notification.actor ? getUserIcon(notification.actor) : "linear-app-icon.png";
                  const tooltip = `${workspace.name} • ${notification.subtitle}: ${notification.title}`;
                  return (
                    <MenuBarExtra.Item
                      key={notification.id}
                      title={title}
                      subtitle={truncate(notification.title, 20)}
                      icon={icon}
                      tooltip={tooltip}
                      onAction={async () => {
                        await openInLinear(getNotificationURL(notification) ?? inbox);
                        await markRead(group, [notification]);
                      }}
                      alternate={
                        <MenuBarExtra.Item
                          title={title}
                          subtitle="Mark as Read"
                          icon={icon}
                          tooltip={tooltip}
                          onAction={() => markRead(group, [notification])}
                        />
                      }
                    />
                  );
                })}
              </>
            )}
          </MenuBarExtra.Section>
        );
      })}
      <MenuBarExtra.Section>
        {!!groups.length && (
          <MenuBarExtra.Item
            title="View Notifications in Raycast"
            icon={Icon.Eye}
            onAction={() => openNotificationView()}
          />
        )}
        <MenuBarExtra.Item
          title="Manage Linear Workspaces"
          icon={Icon.Gear}
          onAction={() => launchWorkspaceManager()}
        />
        <MenuBarExtra.Item
          title="Configure Command"
          icon={Icon.Gear}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "," }, Windows: { modifiers: ["ctrl"], key: "," } }}
          onAction={openCommandPreferences}
          alternate={
            <MenuBarExtra.Item title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
          }
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
