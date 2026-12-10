import type { Workspace } from "./workspaceStore";

export type Page<T> = { data: T; cursor?: string };
export type WorkspacePage<T> = {
  workspace: Workspace;
  data?: T;
  cursor?: string;
  revision: number;
  loading: boolean;
  error?: Error;
};

export function workspaceQueue(concurrency = 3) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async function run<T>(operation: () => Promise<T>) {
    if (running >= concurrency) await new Promise<void>((resolve) => waiting.push(resolve));
    else running++;
    try {
      return await operation();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}

export function createWorkspacePages<T>(
  workspaces: Workspace[],
  load: (workspace: Workspace, cursor: string | undefined, signal: AbortSignal) => Promise<Page<T>>,
  options: {
    onChange: () => void;
    append?: (current: T, next: T) => T;
    readCache?: (workspace: Workspace) => T | undefined;
    writeCache?: (workspace: Workspace, data: T) => void;
  },
) {
  const queue = workspaceQueue();
  const pending = new Map<string, AbortController>();
  const entries = new Map<string, WorkspacePage<T>>(
    workspaces.map((workspace) => [
      workspace.id,
      {
        workspace,
        data: workspace.needsKey ? undefined : options.readCache?.(workspace),
        revision: 0,
        loading: true,
      },
    ]),
  );
  let active = true;

  function entriesWithPages() {
    return [...entries.values()];
  }

  function edit(workspace: Workspace, update: Partial<WorkspacePage<T>>) {
    const current = entries.get(workspace.id);
    if (!current || !active) return;
    entries.set(workspace.id, { ...current, ...update });
    options.onChange();
  }

  async function fetchPage(row: WorkspacePage<T>, cursor?: string, refreshUntil?: (data: T) => boolean) {
    const { workspace } = row;
    pending.get(workspace.id)?.abort();
    const request = new AbortController();
    pending.set(workspace.id, request);
    edit(workspace, { loading: true, error: refreshUntil ? row.error : undefined });
    const visited = new Set<string>();
    async function loadPage(after?: string) {
      if (after) visited.add(after);
      const page = await queue(async () => {
        request.signal.throwIfAborted();
        return load(workspace, after, request.signal);
      });
      request.signal.throwIfAborted();
      if (page.cursor && visited.has(page.cursor)) throw new Error("Linear did not return the next page.");
      return page;
    }
    try {
      const first = await loadPage(cursor);
      let data = cursor && row.data !== undefined && options.append ? options.append(row.data, first.data) : first.data;
      let next = first.cursor;
      while (next && options.append && refreshUntil && !refreshUntil(data)) {
        const page = await loadPage(next);
        data = options.append(data, page.data);
        next = page.cursor;
      }
      request.signal.throwIfAborted();
      if (!cursor) options.writeCache?.(workspace, first.data);
      edit(workspace, { data, cursor: next, revision: row.revision + 1, loading: false, error: undefined });
    } catch (error) {
      if (request.signal.aborted) return;
      edit(workspace, { loading: false, error: error instanceof Error ? error : new Error(String(error)) });
    } finally {
      if (pending.get(workspace.id) === request) pending.delete(workspace.id);
    }
  }

  return {
    rows: entriesWithPages,
    async refreshAll() {
      active = true;
      await Promise.all(entriesWithPages().map((row) => fetchPage(row)));
    },
    async refresh(workspace: Workspace, refreshUntil?: (data: T) => boolean) {
      const row = entries.get(workspace.id);
      if (row && active) await fetchPage(row, undefined, refreshUntil);
    },
    async loadMore(connectionIds?: readonly string[]) {
      if (!active) return;
      await Promise.all(
        entriesWithPages()
          .filter(
            (row) =>
              row.cursor &&
              !row.loading &&
              !row.error &&
              (!connectionIds || connectionIds.includes(row.workspace.connectionId)),
          )
          .map((row) => fetchPage(row, row.cursor)),
      );
    },
    update(workspace: Workspace, data: T | undefined) {
      edit(workspace, { data });
    },
    cancel() {
      active = false;
      for (const request of pending.values()) request.abort();
    },
  };
}

export function appendPageById<T extends { id: string }>(previous: T[], next: T[]) {
  const seen = new Set(previous.map(({ id }) => id));
  return [
    ...previous,
    ...next.filter(({ id }) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }),
  ];
}
