import { useCachedState } from "@raycast/utils";
import { useCallback, useRef } from "react";

import { useWorkspace } from "../components/WorkspaceContext";
import { workspaces, workspaceStateNamespace } from "../workspaces/connection";

export function useWorkspaceSetting<T>(name: string, initial: T) {
  const { workspace } = useWorkspace();
  const [value, setValue] = useCachedState(name, initial, { cacheNamespace: workspaceStateNamespace(workspace) });
  const revision = useRef(0);
  const save = useCallback(
    (next: T) => {
      const pending = ++revision.current;
      void workspaces.isConnected(workspace).then((connected) => {
        if (connected && pending === revision.current) setValue(() => next);
      });
    },
    [setValue, workspace],
  );
  return [value, save] as const;
}
