import { Notification } from "@linear/sdk";

import type { LinearClients } from "./linearClient";

export type UpdateNotificationPayload = {
  id: Notification["id"];
  readAt: Date | null;
};

export async function updateNotification(clients: LinearClients, payload: UpdateNotificationPayload) {
  const { graphQLClient } = clients;

  const { data } = await graphQLClient.rawRequest<
    { notificationUpdate: { success: boolean } },
    Record<string, unknown>
  >(
    `
      mutation {
        notificationUpdate(id: "${payload.id}", input: {readAt: ${
          payload.readAt ? `"${payload.readAt.toISOString()}"` : null
        }}) {
          success
        }
      }
    `,
  );

  if (!data?.notificationUpdate?.success) throw new Error("Linear did not update the notification.");
}
