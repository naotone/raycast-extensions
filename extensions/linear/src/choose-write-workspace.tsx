import { Action, ActionPanel, Icon, List, showToast, Toast, type LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";

import { submitIssueForMyself } from "./create-issue-for-myself";
import { submitQuickComment } from "./quick-add-comment-to-issue";
import { launchWorkspaceManager, workspaceErrorAction } from "./workspaces/actions";
import { connectWorkspace, workspaces } from "./workspaces/connection";
import type { QuickWriteContext } from "./workspaces/quickWrite";
import { onceForQuickWrite } from "./workspaces/quickWriteTarget";
import { sameConnection, workspaceRef } from "./workspaces/workspaceStore";

export default function Command({ launchContext }: LaunchProps<{ launchContext: QuickWriteContext }>) {
  const { data, isLoading } = usePromise(workspaces.snapshot);
  const once = useRef(onceForQuickWrite());
  const [status, setStatus] = useState<"choosing" | "submitting" | "succeeded" | "failed">("choosing");
  const request = launchContext?.request;
  const rows =
    data?.entries.filter((workspace) => launchContext?.candidates.some((ref) => sameConnection(workspace, ref))) ?? [];
  const topic = request?.kind === "issue" ? request.title : request?.issueId;
  return (
    <List
      navigationTitle={topic ? `Choose Workspace • ${topic}` : "Choose Workspace for Quick Action"}
      isLoading={isLoading || status === "submitting"}
    >
      <List.EmptyView
        title={request ? "No Connected Workspaces for This Action" : "Start a Linear Quick Action First"}
      />
      {status === "choosing" &&
        request &&
        rows.map((workspace) => (
          <List.Item
            key={workspace.connectionId}
            title={workspace.name}
            subtitle={workspace.viewerName}
            icon={workspace.needsKey ? Icon.Warning : Icon.Building}
            accessories={[{ text: workspace.urlKey }]}
            actions={
              <ActionPanel>
                {workspace.needsKey ? (
                  <Action
                    title="Update API Key"
                    icon={Icon.Key}
                    onAction={() => launchWorkspaceManager(workspaceRef(workspace))}
                  />
                ) : (
                  <Action
                    title={
                      request.kind === "issue"
                        ? `Create Issue in ${workspace.name}`
                        : `Add Comment in ${workspace.name}`
                    }
                    onAction={() =>
                      once.current(async () => {
                        setStatus("submitting");
                        try {
                          const session = await connectWorkspace(workspace);
                          const succeeded =
                            request.kind === "issue"
                              ? await submitIssueForMyself(session, request, launchContext.close)
                              : await submitQuickComment(session, request, launchContext.close);
                          setStatus(succeeded ? "succeeded" : "failed");
                        } catch (error) {
                          setStatus("failed");
                          await showToast({
                            style: Toast.Style.Failure,
                            title: "Could Not Run Linear Action",
                            message: error instanceof Error ? error.message : String(error),
                            primaryAction: workspaceErrorAction(error),
                          });
                        }
                      })
                    }
                  />
                )}
              </ActionPanel>
            }
          />
        ))}
      {status === "submitting" && <List.Item title="Submitting Quick Action" subtitle={topic} icon={Icon.Hourglass} />}
      {status === "succeeded" && <List.Item title="Quick Action Completed" subtitle={topic} icon={Icon.CheckCircle} />}
      {status === "failed" && (
        <List.Item title="Could Not Complete Quick Action" subtitle={topic} icon={Icon.Warning} />
      )}
    </List>
  );
}
