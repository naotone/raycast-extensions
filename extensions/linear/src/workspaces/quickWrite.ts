import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";

import { launchWorkspaceManager, workspaceErrorAction } from "./actions";
import { connectWorkspace, workspaces, type WorkspaceSession } from "./connection";
import { chooseQuickWorkspace } from "./quickWriteTarget";
import { parseReference } from "./references";
import { workspaceRef, type WorkspaceRef } from "./workspaceStore";

export type QuickWrite =
  | { kind: "issue"; title: string; description?: string }
  | { kind: "comment"; issueId: string; comment: string };

export type QuickWriteContext = { request: QuickWrite; candidates: WorkspaceRef[]; close: boolean };

export async function runQuickWrite(
  request: QuickWrite,
  workspaceArgument: string | undefined,
  close: boolean,
  submit: (session: WorkspaceSession) => Promise<boolean>,
) {
  try {
    const snapshot = await workspaces.snapshot();
    const reference = request.kind === "comment" ? parseReference(request.issueId, "issues")?.workspace : undefined;
    const workspace = chooseQuickWorkspace(snapshot, workspaceArgument, reference);
    if (workspace) {
      await submit(await connectWorkspace(workspace));
    } else if (snapshot.entries.length) {
      await launchCommand({
        name: "choose-write-workspace",
        type: LaunchType.UserInitiated,
        context: {
          request,
          candidates: snapshot.entries.map(workspaceRef),
          close,
        } satisfies QuickWriteContext,
      });
    } else {
      await launchWorkspaceManager();
    }
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could Not Choose Linear Workspace",
      message: error instanceof Error ? error.message : String(error),
      primaryAction: workspaceErrorAction(error),
    });
  }
}
