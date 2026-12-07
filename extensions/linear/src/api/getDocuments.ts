import { Document, Initiative, Project, User } from "@linear/sdk";
import { sortBy } from "lodash";

import type { LinearClients } from "./linearClient";

export type DocumentResult = Pick<
  Document,
  "id" | "url" | "color" | "createdAt" | "sortOrder" | "title" | "updatedAt" | "icon"
> & {
  project?: Pick<Project, "id" | "name" | "icon" | "color">;
} & {
  creator: Pick<User, "displayName" | "avatarUrl" | "email"> | null;
} & {
  initiative?: Pick<Initiative, "id" | "name" | "color" | "icon">;
};

type DocList = {
  documents: { nodes: DocumentResult[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } };
};

const docFragment = `
  id
  url
  icon
  color
  createdAt
  sortOrder
  title
  updatedAt
  project {
    id
    name
    icon
    color
  }
  initiative {
    id
    name
    color
    icon
  }
  creator {
    displayName
    avatarUrl
    email
  }
`;

export type DocumentEntity = { projectId: string } | { initiativeId: string };

export async function getDocumentPage(
  clients: LinearClients,
  query: string = "",
  entity: DocumentEntity = { projectId: "" },
  after?: string,
  first?: number,
) {
  const { graphQLClient } = clients;

  const searchProject = "projectId" in entity && entity.projectId.length > 0;
  const searchInitiative = "initiativeId" in entity && entity.initiativeId.length > 0;
  const schema = `nodes { ${docFragment} } pageInfo { hasNextPage endCursor }`;

  const input = searchProject
    ? `
      query($query: String!, $projectId: ID!, $after: String, $first: Int) {
        documents(orderBy: updatedAt, after: $after, first: $first, filter: { and: [
          { title: { containsIgnoreCase: $query } },
          { project: { id: { eq: $projectId } } }
        ] }) { ${schema} } }
    `
    : searchInitiative
      ? `
      query($query: String!, $initiativeId: ID!, $after: String, $first: Int) {
        documents(orderBy: updatedAt, after: $after, first: $first, filter: { and: [
          { title: { containsIgnoreCase: $query } },
          { initiative: { id: { eq: $initiativeId } } }
        ] }) { ${schema} } }
    `
      : `
      query($query: String!, $after: String, $first: Int) { documents(orderBy: updatedAt, after: $after, first: $first, filter: { title: { containsIgnoreCase: $query } }) { ${schema} } }
    `;

  const variables =
    searchProject || searchInitiative
      ? { query: query.trim(), after, first, ...entity }
      : { query: query.trim(), after, first };

  const { data } = await graphQLClient.rawRequest<DocList, Record<string, unknown>>(input, variables);

  const docs = sortBy(data?.documents.nodes ?? [], (doc) => doc.sortOrder ?? Infinity);
  const hasMoreDocs = !!data?.documents.pageInfo.hasNextPage;

  return { docs, hasMoreDocs, nextCursor: hasMoreDocs ? (data?.documents.pageInfo.endCursor ?? undefined) : undefined };
}

export async function getDocuments(clients: LinearClients, query?: string, entity?: DocumentEntity) {
  const { docs, hasMoreDocs } = await getDocumentPage(clients, query, entity);
  return { docs, hasMoreDocs };
}
