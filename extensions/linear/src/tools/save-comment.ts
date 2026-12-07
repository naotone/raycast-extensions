import { appendFileAttachments } from "../api/attachments";

import { findExact, resolveDocument, resolveInitiative, resolveIssue, resolveProject, tryGet } from "./linearUtils";
import { serializeComment } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  body: string;
  /** Absolute local file paths to upload and append to the comment body as links. */
  attachmentPaths?: string[];
  id?: string;
  parentId?: string;
  issueId?: string;
  projectId?: string;
  initiativeId?: string;
  documentId?: string;
  milestoneId?: string;
  statusUpdateId?: string;
  statusUpdateType?: "project" | "initiative";
}

const execute = withLinear({
  write: true,
  references: {
    id: "comments",
    parentId: "comments",
    issueId: "issues",
    projectId: "projects",
    initiativeId: "initiatives",
    documentId: "documents",
    milestoneId: "milestones",
    statusUpdateId: "status-updates",
  },
})(async (input: Input, session) => {
  const linearClient = session.linearClient;
  // Upload attachments only once the target is validated and resolved, so a rejected comment leaves no orphaned uploads.
  const body = () => appendFileAttachments(session, input.body, input.attachmentPaths);

  if ((input.id || input.parentId) && input.statusUpdateType) {
    throw new Error("statusUpdateType is only valid with statusUpdateId");
  }

  if (input.id) {
    const comment = await linearClient.comment({ id: input.id });
    const payload = await linearClient.updateComment(comment.id, { body: await body() });
    return serializeComment(await payload.comment!);
  }

  if (input.parentId) {
    const parent = await linearClient.comment({ id: input.parentId });
    const payload = await linearClient.createComment({ body: await body(), parentId: parent.id });
    return serializeComment(await payload.comment!);
  }

  const parents = [
    input.issueId,
    input.projectId,
    input.initiativeId,
    input.documentId,
    input.milestoneId,
    input.statusUpdateId,
  ].filter(Boolean);
  if (parents.length !== 1) {
    throw new Error("Provide exactly one comment parent");
  }

  let payload;
  if (input.issueId) {
    const issue = await resolveIssue(session, input.issueId);
    payload = await linearClient.createComment({ body: await body(), issueId: issue.id });
  } else if (input.projectId) {
    const project = await resolveProject(session, input.projectId);
    payload = await linearClient.createComment({ body: await body(), projectId: project.id });
  } else if (input.initiativeId) {
    const initiative = await resolveInitiative(session, input.initiativeId);
    payload = await linearClient.createComment({ body: await body(), initiativeId: initiative.id });
  } else if (input.documentId) {
    const document = await resolveDocument(session, input.documentId);
    if (!document.documentContentId) throw new Error(`Document "${input.documentId}" has no commentable content.`);
    payload = await linearClient.createComment({ body: await body(), documentContentId: document.documentContentId });
  } else if (input.milestoneId) {
    const milestone = findExact(
      (await linearClient.projectMilestones({ first: 250 })).nodes,
      input.milestoneId,
      "project milestone",
    );
    if (!milestone.documentContent) throw new Error(`Milestone "${input.milestoneId}" has no commentable content.`);
    payload = await linearClient.createComment({
      body: await body(),
      documentContentId: milestone.documentContent.id,
    });
  } else {
    const updateId = input.statusUpdateId!;
    if (input.statusUpdateType === "project") {
      const update = await linearClient.projectUpdate(updateId);
      payload = await linearClient.createComment({ body: await body(), projectUpdateId: update.id });
    } else if (input.statusUpdateType === "initiative") {
      const update = await linearClient.initiativeUpdate(updateId);
      payload = await linearClient.createComment({ body: await body(), initiativeUpdateId: update.id });
    } else {
      const projectUpdate = await tryGet(() => linearClient.projectUpdate(updateId));
      if (projectUpdate) {
        payload = await linearClient.createComment({ body: await body(), projectUpdateId: projectUpdate.id });
      } else {
        const initiativeUpdate = await linearClient.initiativeUpdate(updateId);
        payload = await linearClient.createComment({ body: await body(), initiativeUpdateId: initiativeUpdate.id });
      }
    }
  }

  return serializeComment(await payload.comment!);
});

export default function saveComment(input: Input) {
  return execute(input);
}
