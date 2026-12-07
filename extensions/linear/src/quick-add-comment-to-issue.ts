import {
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  open,
  Toast,
  showToast,
  showHUD,
  Keyboard,
} from "@raycast/api";

import { resolveIssue } from "./tools/linearUtils";
import { workspaceErrorAction } from "./workspaces/actions";
import type { WorkspaceSession } from "./workspaces/connection";
import { runQuickWrite } from "./workspaces/quickWrite";
import { referenceId } from "./workspaces/references";
import { WorkspaceError } from "./workspaces/workspaceStore";

type QuickCommentArguments = Pick<Arguments.QuickAddCommentToIssue, "issueId" | "comment"> &
  Partial<Pick<Arguments.QuickAddCommentToIssue, "workspace">>;

export default function command({ arguments: args }: { arguments: QuickCommentArguments }) {
  const { shouldCloseMainWindow } = getPreferenceValues<Preferences.QuickAddCommentToIssue>();
  return runQuickWrite(
    { kind: "comment", issueId: args.issueId, comment: args.comment },
    args.workspace,
    shouldCloseMainWindow,
    (session) => submitQuickComment(session, args, shouldCloseMainWindow),
  );
}

export async function submitQuickComment(
  session: WorkspaceSession,
  args: { issueId: string; comment: string },
  shouldCloseMainWindow: boolean,
) {
  const { issueId, comment } = args;
  let toast: Toast | undefined;

  try {
    toast = await showToast({ style: Toast.Style.Animated, title: `Adding comment in ${session.workspace.name}` });
    const progressToast = toast;

    if (shouldCloseMainWindow) {
      await closeMainWindow();
    }

    const issue = await resolveIssue(session, referenceId(session.workspace, issueId, "issues"));
    const payload = await session.linearClient.createComment({
      body: comment,
      issueId: issue.id,
    });

    const newComment = await payload.comment;

    if (!payload.success || !newComment) {
      throw Error("Something went wrong");
    }

    const successTitle = `${session.workspace.name} • Commented on ${issue.identifier}`;

    if (shouldCloseMainWindow) {
      await showHUD(successTitle);
    } else {
      toast.style = Toast.Style.Success;
      toast.title = successTitle;
      if (newComment) {
        toast.primaryAction = {
          title: "Open Comment",
          shortcut: Keyboard.Shortcut.Common.OpenWith,
          onAction: async () => {
            await open(newComment.url);
            await progressToast.hide();
          },
        };
      }
    }
    return true;
  } catch (e) {
    const failureTitle = `Failed adding comment to ${issueId}`;
    const message = e instanceof Error ? e.message : String(e);

    if (shouldCloseMainWindow && !(e instanceof WorkspaceError)) {
      await showHUD(`${failureTitle} • ${message}`);
    } else {
      toast ??= await showToast({ style: Toast.Style.Failure, title: failureTitle });
      toast.style = Toast.Style.Failure;
      toast.title = failureTitle;
      toast.message = message;
      toast.primaryAction = workspaceErrorAction(e) ?? {
        title: "Copy Error Log",
        shortcut: Keyboard.Shortcut.Common.Copy,
        onAction: () => Clipboard.copy(e instanceof Error ? (e.stack ?? e.message) : String(e)),
      };
    }
    return false;
  }
}
