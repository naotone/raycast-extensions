import type { LinearClients } from "./linearClient";

export async function deleteDocument(clients: LinearClients, documentId: string) {
  const { graphQLClient } = clients;

  const { data } = await graphQLClient.rawRequest<{ documentDelete: { success: boolean } }, Record<string, unknown>>(
    `
      mutation {
        documentDelete(id: "${documentId}") {
          success
        }
      }
    `,
  );

  return { success: data?.documentDelete.success };
}

export type DocUpdatePayload = Partial<{
  projectId: string;
  initiativeId: string;
}>;

export async function updateDocument(clients: LinearClients, documentId: string, payload: DocUpdatePayload) {
  const { graphQLClient } = clients;

  let docUpdateInput = `projectId: ${payload.projectId ? `"${payload.projectId}"` : null}`;
  docUpdateInput += `, initiativeId: ${payload.initiativeId ? `"${payload.initiativeId}"` : null}`;

  const { data } = await graphQLClient.rawRequest<{ documentUpdate: { success: boolean } }, Record<string, unknown>>(
    `
      mutation {
        documentUpdate(id: "${documentId}", input: {${docUpdateInput}}) {
          success
        }
      }
    `,
  );

  return { success: data?.documentUpdate.success };
}
