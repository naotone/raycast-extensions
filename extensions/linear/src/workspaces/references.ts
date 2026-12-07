import { parseMentionURI } from "../helpers/mentions";

import type { WorkspaceIdentity } from "./workspaceStore";

export type ReferenceKind =
  | "issues"
  | "projects"
  | "users"
  | "teams"
  | "initiatives"
  | "documents"
  | "milestones"
  | "cycles"
  | "labels"
  | "comments"
  | "status-updates"
  | "releases"
  | "release-notes"
  | "release-pipelines";

export type WorkspaceReference = { workspaceId: string } | { urlKey: string };

const urlKinds: Record<string, ReferenceKind> = {
  issue: "issues",
  project: "projects",
  profiles: "users",
  team: "teams",
  initiative: "initiatives",
  document: "documents",
  cycle: "cycles",
};

export function parseReference(value: string, expected: ReferenceKind) {
  const text = value.trim();
  if (/^linear:\/\//i.test(text)) {
    const { workspaceId, kind, id } = parseMentionURI(text);
    if (kind !== expected) throw new Error(`This Linear reference does not identify ${expected}.`);
    return { workspace: { workspaceId }, id };
  }
  if (!/^https?:\/\/linear\.app(?:[/:?#]|$)/i.test(text)) return undefined;

  const url = new URL(text);
  const [, urlKey, kind, id] = url.pathname.split("/");
  if (
    url.origin !== "https://linear.app" ||
    url.username ||
    url.password ||
    !/^[\w-]+$/.test(urlKey) ||
    !/^[\w.-]+$/.test(id) ||
    urlKinds[kind] !== expected
  ) {
    throw new Error(`This Linear URL does not identify ${expected}. Use the resource ID.`);
  }
  return { workspace: { urlKey: urlKey.toLowerCase() }, id };
}

export function matchesWorkspace(reference: WorkspaceReference, workspace: WorkspaceIdentity) {
  return "workspaceId" in reference ? reference.workspaceId === workspace.id : reference.urlKey === workspace.urlKey;
}

export function checkReference(reference: WorkspaceReference, workspace: WorkspaceIdentity) {
  if (!matchesWorkspace(reference, workspace))
    throw new Error("The Linear reference belongs to a different workspace.");
}

export function referenceId(workspace: WorkspaceIdentity, value: string, kind: ReferenceKind) {
  const reference = parseReference(value, kind);
  if (!reference) return value;
  checkReference(reference.workspace, workspace);
  return reference.id;
}
