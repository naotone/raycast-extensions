import type { User } from "@linear/sdk";

import type { IssueResult } from "../api/getIssues";
import type { MentionProjectResult } from "../api/getProjects";
import type { Plain } from "../tools/serializers";

export function getUserMentionFilter(query: string) {
  const words = query.trim().split(/\s+/).filter(Boolean);
  return {
    active: { eq: true },
    app: { eq: false },
    ...(words.length
      ? {
          and: words.map((word) => ({
            or: [
              { name: { containsIgnoreCase: word } },
              { displayName: { containsIgnoreCase: word } },
              { email: { containsIgnoreCase: word } },
            ],
          })),
        }
      : {}),
  };
}

type MentionUser = Pick<User, "id" | "name" | "displayName" | "email" | "title" | "avatarUrl">;

/**
 * A user row as Linear's own mention menu shows it: the name and the avatar, else initials. The
 * search still matches email, so typing one finds the person without the row repeating it.
 */
export function toUserMentions<T extends MentionUser>(
  workspaceId: string,
  users: readonly T[],
  icon: (user: T) => string,
) {
  return users.slice(0, 50).map((user) => ({
    title: user.displayName?.trim() || user.name || user.email,
    uri: mentionURI(workspaceId, "users", user.id),
    icon: icon(user),
  }));
}

type MentionIssue = Pick<IssueResult, "id" | "identifier" | "title" | "state" | "project" | "assignee">;

/**
 * An issue row: its title, its identifier beside it, and its status as the icon in its state's
 * color. Project and assignee reach AI through the issue read, not the row.
 */
export function toIssueMentions<T extends MentionIssue>(
  workspaceId: string,
  issues: readonly T[],
  icon: (issue: T) => string,
) {
  return issues.slice(0, 50).map((issue) => ({
    title: issue.title,
    description: issue.identifier,
    uri: mentionURI(workspaceId, "issues", issue.id),
    icon: icon(issue),
  }));
}

/** Projects still in play: not completed or canceled. */
export const ACTIVE_PROJECT_MENTION_FILTER = { status: { type: { nin: ["completed", "canceled"] } } };

/** Active projects you lead or are a member of, which the empty Projects search lists first. */
export const MY_PROJECT_MENTION_FILTER = {
  and: [
    ACTIVE_PROJECT_MENTION_FILTER,
    { or: [{ lead: { isMe: { eq: true } } }, { members: { some: { isMe: { eq: true } } } }] },
  ],
};

/**
 * Every project whose name contains each query word, whatever its status or team, so a finished
 * project can still be referenced by name.
 */
export function getProjectMentionFilter(query: string) {
  const words = query.trim().split(/\s+/).filter(Boolean);
  return { and: words.map((word) => ({ name: { containsIgnoreCase: word } })) };
}

/** Your projects first, then the others, each keeping its own order, without repeats. */
export function mergeMentionProjects<T extends { id: string }>(mine: readonly T[], others: readonly T[]) {
  const seen = new Set<string>();
  return [...mine, ...others].filter((project) => {
    if (seen.has(project.id)) return false;
    seen.add(project.id);
    return true;
  });
}

/** A project row: its name, its status, and its own icon in its own color, as Linear shows it. */
export function toProjectMentions(
  workspaceId: string,
  projects: readonly MentionProjectResult[],
  icon: (project: MentionProjectResult) => string,
) {
  return projects.slice(0, 50).map((project) => ({
    title: project.name,
    uri: mentionURI(workspaceId, "projects", project.id),
    description: project.status?.name ?? "",
    icon: icon(project),
  }));
}

const HEX_COLOR = /^#[0-9a-f]{3,8}$/i;

/** A Linear color when it is a hex color, the only form an SVG attribute safely takes. */
export function hexIconColor(color: string | null | undefined) {
  return color && HEX_COLOR.test(color) ? color.toLowerCase() : undefined;
}

/**
 * Paints a single-color Linear icon (a project's icon, an issue's status) in one color, as Linear
 * tints it: every fill, stroke, and `--icon-color` becomes the color, and `none` stays transparent.
 */
export function tintIconSvg(svg: string, color: string) {
  return svg
    .replace(/\b(fill|stroke)="(?!none")[^"]*"/gi, `$1="${color}"`)
    .replace(/--icon-color:\s*#[0-9a-f]{3,8}/gi, `--icon-color: ${color}`);
}

type ResourceKind = "users" | "issues" | "projects";
type Readers = Record<ResourceKind, (id: string) => Promise<{ [key: string]: Plain }>>;

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const scopedMention = new RegExp(`^linear://workspaces/(${uuid})/(users|issues|projects)/(${uuid})$`, "i");
const legacyMention = new RegExp(`^linear://(users|issues|projects)/${uuid}$`, "i");

export function mentionURI(workspaceId: string, kind: ResourceKind, id: string) {
  return `linear://workspaces/${workspaceId}/${kind}/${id}`;
}

export function parseMentionURI(uri: string) {
  const match = scopedMention.exec(uri);
  if (legacyMention.test(uri)) throw new Error("This Linear mention has no workspace. Select the resource again.");
  if (!match) throw new Error("Invalid Linear resource URI.");
  return {
    workspaceId: match[1].toLowerCase(),
    kind: match[2].toLowerCase() as ResourceKind,
    id: match[3].toLowerCase(),
  };
}

export async function readMentionResource(
  uri: string,
  readers: Readers,
  connection?: { workspaceName: string; workspaceConnectionId: string },
) {
  const { kind, id, workspaceId } = parseMentionURI(uri);
  const data = await readers[kind](id);
  if (data.id !== id) throw new Error("This Linear resource is no longer available.");
  if (kind === "users" && (data.active !== true || data.app || data.archivedAt)) {
    throw new Error("This Linear user is no longer available.");
  }
  return { text: JSON.stringify({ ...data, workspaceId, ...connection }, null, 2), mimeType: "application/json" };
}
