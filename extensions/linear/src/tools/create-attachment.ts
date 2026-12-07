import { uploadFile } from "../api/attachments";

import { resolveIssue } from "./linearUtils";
import { serializeAttachment } from "./serializers";
import { withLinear } from "./withLinear";

interface Input {
  /** Linear organization ID from list-workspaces. Required when multiple workspaces are connected. */
  workspaceId?: string;
  /** Connection ID from list-workspaces, search-workspaces, or the resource. */
  workspaceConnectionId?: string;
  issue: string;
  /** Absolute path to the local file to upload */
  filePath: string;
  title?: string;
  subtitle?: string;
}

const execute = withLinear({ write: true, references: { issue: "issues" } })(async (input: Input, session) => {
  const issue = await resolveIssue(session, input.issue);
  const file = await uploadFile(session, input.filePath);
  const result = await session.linearClient.createAttachment({
    issueId: issue.id,
    url: file.assetUrl,
    title: input.title ?? file.name,
    subtitle: input.subtitle,
  });
  if (!result.success || !result.attachment) throw new Error("Failed to create attachment.");
  return serializeAttachment(await result.attachment);
});

export default function createAttachment(input: Input) {
  return execute(input);
}
