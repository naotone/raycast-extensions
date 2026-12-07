import type { LaunchProps } from "@raycast/api";

import { WorkspaceManager } from "./components/WorkspaceManager";
import type { WorkspaceRef } from "./workspaces/workspaceStore";

export default function Command({ launchContext }: LaunchProps<{ launchContext: { workspace?: WorkspaceRef } }>) {
  return <WorkspaceManager workspace={launchContext?.workspace} />;
}
