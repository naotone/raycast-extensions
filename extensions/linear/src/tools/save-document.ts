import {
  applyPatch,
  ContentPatch,
  resolveCycle,
  resolveDocument,
  resolveInitiative,
  resolveIssue,
  resolveProject,
  resolveTeam,
} from "./linearUtils";
import { serializeDocument } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  id?: string;
  title?: string;
  content?: string;
  patch?: {
    op: "replace" | "insert_before" | "insert_after" | "prepend" | "append" | "replace_range";
    old_string?: string;
    new_string?: string;
    replace_all?: boolean;
    anchor?: string;
    text?: string;
    from?: string;
    to?: string;
  }[];
  project?: string;
  issue?: string;
  initiative?: string;
  cycle?: string;
  team?: string;
  icon?: string;
  color?: string;
}

const execute = withLinear({
  write: true,
  references: {
    id: "documents",
    project: "projects",
    issue: "issues",
    initiative: "initiatives",
    cycle: "cycles",
    team: "teams",
  },
})(async (input: Input, session) => {
  if (input.content !== undefined && input.patch) throw new Error("Pass content or patch, not both.");
  const parentCount = [input.project, input.issue, input.initiative, input.cycle, input.team && !input.cycle].filter(
    Boolean,
  ).length;
  if (!input.id && parentCount !== 1) throw new Error("New documents require exactly one parent.");
  const document = input.id ? await resolveDocument(session, input.id) : undefined;
  const content = input.patch ? applyPatch(document?.content ?? "", input.patch as ContentPatch[]) : input.content;
  const parent = {
    projectId: input.project ? (await resolveProject(session, input.project)).id : undefined,
    issueId: input.issue ? (await resolveIssue(session, input.issue)).id : undefined,
    initiativeId: input.initiative ? (await resolveInitiative(session, input.initiative)).id : undefined,
    cycleId: input.cycle ? (await resolveCycle(session, input.cycle, input.team)).id : undefined,
    teamId: input.team && !input.cycle ? (await resolveTeam(session, input.team)).id : undefined,
  };
  if (document) {
    const result = await session.linearClient.updateDocument(document.id, {
      title: input.title,
      content,
      icon: input.icon,
      color: input.color,
      ...parent,
    });
    const updated = result.success ? await result.document : undefined;
    if (!updated) throw new Error("Failed to update document.");
    return serializeDocument(updated);
  }
  if (!input.title) throw new Error("title is required when creating a document.");
  const result = await session.linearClient.createDocument({
    title: input.title,
    content,
    icon: input.icon,
    color: input.color,
    ...parent,
  });
  const created = result.success ? await result.document : undefined;
  if (!created) throw new Error("Failed to create document.");
  return serializeDocument(created);
});

export default function saveDocument(input: Input) {
  return execute(input);
}
