import { chain } from "lodash";

import { getNotifications, type NotificationResult } from "../api/getNotifications";
import { getInboxNotifications } from "../api/inboxNotifications";
import type { LinearClients } from "../api/linearClient";

import { useWorkspacePromise } from "./useWorkspacePromise";

function fetchNotifications(session: LinearClients, groupNotifications: boolean) {
  return groupNotifications ? getInboxNotifications(session) : getNotifications(session);
}

export default function useNotifications(groupNotifications = false) {
  const { data, error, isLoading, mutate } = useWorkspacePromise("fetchNotifications", fetchNotifications, [
    groupNotifications,
  ]);

  const { notifications, urlKey } = data || {};

  return {
    urlKey,
    ...partitionNotifications(notifications, groupNotifications),
    notificationsError: error,
    isLoadingNotifications: (!data && !error) || isLoading,
    mutateNotifications: mutate,
  };
}

export function partitionNotifications(notifications?: NotificationResult[], groupNotifications = false) {
  const now = new Date();
  // The inbox API decides whether a group is unread, independently of its representative's readAt.
  const [readNotifications, unreadNotifications] = groupNotifications
    ? [[], notifications ?? []]
    : chain(notifications)
        .filter((notification) => !notification.snoozedUntilAt || new Date(notification.snoozedUntilAt) < now)
        .partition((notification) => !!notification.readAt)
        .value();

  return { readNotifications, unreadNotifications };
}
