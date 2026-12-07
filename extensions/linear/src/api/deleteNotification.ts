import { Notification } from "@linear/sdk";

import type { LinearClients } from "./linearClient";

export async function deleteNotification(clients: LinearClients, id: Notification["id"]) {
  const { graphQLClient } = clients;

  const { data } = await graphQLClient.rawRequest<
    { notificationArchive: { success: boolean } },
    Record<string, unknown>
  >(
    `
      mutation {
        notificationArchive(id: "${id}") {
          success
        }
      }
    `,
  );

  return { success: data?.notificationArchive.success };
}
