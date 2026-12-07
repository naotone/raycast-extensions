import { ActionPanel, Action, List, showToast, Toast, Icon, Keyboard, type LaunchProps } from "@raycast/api";
import { format } from "date-fns";

import { deleteNotification as linearDeleteNotification } from "./api/deleteNotification";
import { getNotificationPage, type NotificationResult } from "./api/getNotifications";
import { updateNotification } from "./api/updateNotification";
import IssueDetail from "./components/IssueDetail";
import OpenInLinear from "./components/OpenInLinear";
import View from "./components/View";
import { SwitchWorkspaceAction, useWorkspace, useWorkspaceBrand, WorkspacePush } from "./components/WorkspaceContext";
import { WorkspaceQueryList } from "./components/WorkspaceQueryList";
import { WorkspaceReadView } from "./components/WorkspaceReadView";
import { getBotIcon } from "./helpers/bots";
import { getErrorMessage } from "./helpers/errors";
import { getNotificationIcon, getNotificationURL } from "./helpers/notifications";
import { getUserIcon } from "./helpers/users";
import useMe from "./hooks/useMe";
import useNotifications, { partitionNotifications } from "./hooks/useNotifications";
import usePriorities from "./hooks/usePriorities";
import { refreshNotificationMenu, workspaceErrorAction } from "./workspaces/actions";
import { issueRowIdentity } from "./workspaces/issueBranding";
import { markWorkspaceNotificationsAsRead } from "./workspaces/notificationMenu";
import { appendPageById } from "./workspaces/workspacePages";
import type { WorkspaceRef } from "./workspaces/workspaceStore";

function NotificationSections({
  urlKey,
  readNotifications,
  unreadNotifications,
  mutateNotifications,
  combined,
}: Pick<
  ReturnType<typeof useNotifications>,
  "urlKey" | "readNotifications" | "unreadNotifications" | "mutateNotifications"
> & { combined?: boolean }) {
  const session = useWorkspace();
  const { workspace, icon } = useWorkspaceBrand();

  const { priorities } = usePriorities();
  const { me } = useMe();

  const inboxUrl = `https://linear.app/${urlKey ?? session.workspace.urlKey}/inbox`;

  const sections = [
    { title: "Unread", notifications: unreadNotifications },
    { title: "Read", notifications: readNotifications },
  ];

  async function markAsRead(notification: NotificationResult) {
    try {
      await showToast({ style: Toast.Style.Animated, title: "Marking as read" });

      await mutateNotifications(updateNotification(session, { id: notification.id, readAt: new Date() }), {
        optimisticUpdate(data) {
          if (!data) {
            return data;
          }
          return {
            ...data,
            notifications: data?.notifications?.map((x) =>
              x.id === notification.id ? { ...x, readAt: new Date() } : x,
            ),
          };
        },
        rollbackOnError(data) {
          if (!data) {
            return data;
          }
          return {
            ...data,
            notifications: data?.notifications?.map((x) =>
              x.id === notification.id ? { ...x, readAt: notification.readAt } : x,
            ),
          };
        },
        shouldRevalidateAfter: true,
      });

      await showToast({ style: Toast.Style.Success, title: "Marked as read" });
      await refreshNotificationMenu();
    } catch (error) {
      showToast({
        style: Toast.Style.Failure,
        title: "Failed to mark notification as read",
        message: getErrorMessage(error),
        primaryAction: workspaceErrorAction(error),
      });
    }
  }

  async function markAsUnread(notification: NotificationResult) {
    try {
      await showToast({ style: Toast.Style.Animated, title: "Marking as unread" });

      await mutateNotifications(updateNotification(session, { id: notification.id, readAt: null }), {
        optimisticUpdate(data) {
          if (!data) {
            return data;
          }
          return {
            ...data,
            notifications: data?.notifications?.map((x) =>
              x.id === notification.id ? { ...x, readAt: undefined } : x,
            ),
          };
        },
        rollbackOnError(data) {
          if (!data) {
            return data;
          }
          return {
            ...data,
            notifications: data?.notifications?.map((x) =>
              x.id === notification.id ? { ...x, readAt: notification.readAt } : x,
            ),
          };
        },
        shouldRevalidateAfter: true,
      });

      await showToast({ style: Toast.Style.Success, title: "Marked as unread" });
      await refreshNotificationMenu();
    } catch (error) {
      showToast({
        style: Toast.Style.Failure,
        title: "Failed to mark notification as unread",
        message: getErrorMessage(error),
        primaryAction: workspaceErrorAction(error),
      });
    }
  }

  async function deleteNotification(notification: NotificationResult) {
    try {
      await showToast({ style: Toast.Style.Animated, title: "Deleting notification" });

      await mutateNotifications(linearDeleteNotification(session, notification.id), {
        optimisticUpdate(data) {
          if (!data) {
            return data;
          }
          return {
            ...data,
            notifications: data?.notifications?.filter((x) => x.id !== notification.id),
          };
        },
        rollbackOnError(data) {
          if (!data) {
            return data;
          }
          return {
            ...data,
            notifications: data?.notifications?.concat([notification]),
          };
        },
      });

      await showToast({ style: Toast.Style.Success, title: "Deleted notification" });
      await refreshNotificationMenu();
    } catch (error) {
      showToast({
        style: Toast.Style.Failure,
        title: "Failed to delete notification",
        message: getErrorMessage(error),
        primaryAction: workspaceErrorAction(error),
      });
    }
  }

  async function markAllAsRead() {
    if (unreadNotifications.length === 0) {
      await showToast({ style: Toast.Style.Success, title: "No unread notifications" });
      return;
    }

    try {
      await showToast({
        style: Toast.Style.Animated,
        title: `Marking ${unreadNotifications.length} notification${unreadNotifications.length === 1 ? "" : "s"} as read`,
      });

      const readAt = new Date();

      await mutateNotifications(markWorkspaceNotificationsAsRead(session, unreadNotifications), {
        optimisticUpdate(data) {
          if (!data) {
            return data;
          }
          return {
            ...data,
            notifications: data?.notifications?.map((x) => (x.readAt ? x : { ...x, readAt })),
          };
        },
        rollbackOnError(data) {
          if (!data) {
            return data;
          }
          return {
            ...data,
            notifications: data?.notifications?.map((x) => {
              const original = unreadNotifications.find((n) => n.id === x.id);
              return original ? { ...x, readAt: original.readAt } : x;
            }),
          };
        },
        shouldRevalidateAfter: true,
      });

      await showToast({ style: Toast.Style.Success, title: "Marked all as read" });
      await refreshNotificationMenu();
    } catch (error) {
      showToast({
        style: Toast.Style.Failure,
        title: "Failed to mark all as read",
        message: getErrorMessage(error),
        primaryAction: workspaceErrorAction(error),
      });
    }
  }

  return (
    <>
      {sections.map(({ title, notifications }) => {
        const numberOfNotifications =
          notifications.length === 1 ? "1 notification" : `${notifications.length} notifications`;

        return (
          <List.Section
            title={combined ? `${workspace.name} • ${title}` : title}
            subtitle={numberOfNotifications}
            key={title}
          >
            {notifications.map((notification) => {
              const createdAt = new Date(notification.createdAt);

              const displayName = notification.actor
                ? notification.actor.displayName
                : notification.botActor
                  ? notification.botActor.name
                  : "Linear";

              const keywords = [displayName || "Linear"];

              if (notification.issue) {
                keywords.push(...notification.issue.identifier.split("-"));
                keywords.push(notification.issue.title);
              }

              const url = getNotificationURL(notification);

              // Use Linear API's subtitle and title for consistent display
              // Truncate to ensure accessories (date, icon) are never squeezed
              const truncate = (text: string, maxLength: number) => {
                const ellipsis = text.length > maxLength ? "…" : "";
                return text.substring(0, maxLength).trim() + ellipsis;
              };

              const notificationTitle = truncate(notification.title, 60);
              const notificationSubtitle = truncate(notification.subtitle, 80);

              return (
                <List.Item
                  title={notificationTitle}
                  subtitle={notificationSubtitle}
                  key={issueRowIdentity(workspace, notification.id)}
                  id={issueRowIdentity(workspace, notification.id)}
                  keywords={keywords}
                  icon={
                    notification.issue
                      ? { value: icon, tooltip: workspace.name }
                      : notification.actor
                        ? getUserIcon(notification.actor)
                        : notification.botActor
                          ? getBotIcon(notification.botActor)
                          : "linear-app-icon.png"
                  }
                  accessories={[
                    ...(notification.issue && notification.actor
                      ? [{ icon: getUserIcon(notification.actor), tooltip: notification.actor.displayName }]
                      : []),
                    {
                      date: createdAt,
                      tooltip: `${format(createdAt, "EEEE d MMMM yyyy 'at' HH:mm")}`,
                    },
                    {
                      icon: getNotificationIcon(notification),
                    },
                  ]}
                  actions={
                    <ActionPanel>
                      {notification.readAt ? (
                        <Action
                          title="Mark as Unread"
                          icon={Icon.Dot}
                          onAction={() => markAsUnread(notification)}
                          shortcut={{
                            macOS: { modifiers: ["cmd"], key: "u" },
                            Windows: { modifiers: ["ctrl"], key: "u" },
                          }}
                        />
                      ) : (
                        <Action
                          title="Mark as Read"
                          icon={Icon.Checkmark}
                          onAction={() => markAsRead(notification)}
                          shortcut={{
                            macOS: { modifiers: ["cmd"], key: "u" },
                            Windows: { modifiers: ["ctrl"], key: "u" },
                          }}
                        />
                      )}
                      {unreadNotifications.length > 0 ? (
                        <Action
                          title={`Mark All as Read in ${workspace.name}`}
                          icon={Icon.CheckCircle}
                          shortcut={{
                            macOS: { modifiers: ["cmd", "shift"], key: "u" },
                            Windows: { modifiers: ["ctrl", "shift"], key: "u" },
                          }}
                          onAction={markAllAsRead}
                        />
                      ) : null}
                      {url ? <OpenInLinear url={url} /> : null}
                      <ActionPanel.Section>
                        {notification.issue ? (
                          <WorkspacePush
                            title="Open Issue in Raycast"
                            target={<IssueDetail issue={notification.issue} priorities={priorities} me={me} />}
                            icon={Icon.RaycastLogoNeg}
                            shortcut={Keyboard.Shortcut.Common.OpenWith}
                          />
                        ) : null}

                        {urlKey ? (
                          <OpenInLinear title="Open Inbox" url={inboxUrl} shortcut={Keyboard.Shortcut.Common.Open} />
                        ) : null}

                        <Action
                          title="Delete Notification"
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          shortcut={Keyboard.Shortcut.Common.Remove}
                          onAction={() => deleteNotification(notification)}
                        />
                      </ActionPanel.Section>

                      {url ? (
                        <ActionPanel.Section>
                          <Action.CopyToClipboard
                            icon={Icon.Clipboard}
                            content={url}
                            title="Copy URL"
                            shortcut={Keyboard.Shortcut.Common.CopyPath}
                          />
                        </ActionPanel.Section>
                      ) : null}

                      <ActionPanel.Section>
                        <Action
                          title="Refresh"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={() => mutateNotifications()}
                        />
                        <SwitchWorkspaceAction />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </>
  );
}

function Notifications() {
  const { workspace } = useWorkspace();
  const inbox = useNotifications();
  return (
    <List navigationTitle={`Notifications • ${workspace.name}`} isLoading={inbox.isLoadingNotifications}>
      <List.EmptyView
        title="Inbox"
        description="You don't have any notifications."
        actions={
          <ActionPanel>
            <SwitchWorkspaceAction />
          </ActionPanel>
        }
      />
      <NotificationSections {...inbox} />
    </List>
  );
}

export default function Command({ launchContext }: LaunchProps<{ launchContext: { workspace?: WorkspaceRef } }>) {
  if (launchContext?.workspace)
    return (
      <View workspace={launchContext.workspace}>
        <Notifications />
      </View>
    );
  return (
    <WorkspaceReadView
      single={<Notifications />}
      multiple={(workspaces) => (
        <WorkspaceQueryList
          navigationTitle="Notifications • All Workspaces"
          emptyTitle="No Notifications"
          wrapSections={false}
          query={{
            workspaces,
            key: "all-notifications",
            load: getNotificationPage,
            append: (previous, next) => ({
              ...next,
              notifications: appendPageById(previous.notifications ?? [], next.notifications ?? []),
            }),
          }}
          render={(row, mutateNotifications) => (
            <NotificationSections
              urlKey={row.data?.urlKey}
              {...partitionNotifications(row.data?.notifications)}
              mutateNotifications={mutateNotifications}
              combined
            />
          )}
        />
      )}
    />
  );
}
