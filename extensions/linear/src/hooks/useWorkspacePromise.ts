import { environment, LaunchType, type Toast } from "@raycast/api";
import { showFailureToast, useCachedState, usePromise, type MutatePromise } from "@raycast/utils";
import type { PaginationOptions } from "@raycast/utils/dist/types";
import { useRef } from "react";

import { useWorkspace } from "../components/WorkspaceContext";
import { workspaceErrorAction } from "../workspaces/actions";
import { queryCacheNamespace, type WorkspaceSession } from "../workspaces/connection";
import { WorkspaceError } from "../workspaces/workspaceStore";

type Options<T> = {
  execute?: boolean;
  initialData?: T;
  keepPreviousData?: boolean;
  failureToastOptions?: Partial<Pick<Toast.Options, "title" | "primaryAction" | "message">>;
};
type Page<T> = { data: T[]; hasMore?: boolean; cursor?: string | null };

export function useWorkspacePromise<Args extends unknown[], Value>(
  name: string,
  fetch: (session: WorkspaceSession, ...args: Args) => Promise<Value>,
  args: Args,
  options: Options<Value> & { initialData: NonNullable<Value> },
): WorkspacePromise<Value> & { data: NonNullable<Value>; mutate: MutatePromise<NonNullable<Value>> };
export function useWorkspacePromise<Args extends unknown[], Value>(
  name: string,
  fetch: (session: WorkspaceSession, ...args: Args) => Promise<Value>,
  args: Args,
  options?: Options<Value>,
): WorkspacePromise<Value>;
export function useWorkspacePromise<Args extends unknown[], Item>(
  name: string,
  fetch: (session: WorkspaceSession, ...args: Args) => (page: PaginationOptions<Item[]>) => Promise<Page<Item>>,
  args: Args,
  options?: Options<Item[]>,
): WorkspacePromise<Item[]>;
export function useWorkspacePromise<Args extends unknown[], Value>(
  name: string,
  fetch: (
    session: WorkspaceSession,
    ...args: Args
  ) => Promise<Value> | ((page: PaginationOptions<Value>) => Promise<unknown>),
  args: Args,
  options?: Options<Value>,
): WorkspacePromise<Value> {
  const session = useWorkspace();
  const namespace = queryCacheNamespace(session.workspace);
  const key = JSON.stringify([namespace, name, ...args]);
  const [cached, setCached] = useCachedState<Value | null>(key, null, { cacheNamespace: namespace });
  const lastResultKey = useRef<string>(undefined);
  const lastResultNamespace = useRef<string>(undefined);
  const requestKey = useRef<string>(undefined);
  const result = usePromise(
    (key: string, ...args: Args) => {
      requestKey.current = key;
      return fetch(session, ...args) as Promise<Value>;
    },
    [key, ...args] as [string, ...Args],
    {
      execute: options?.execute,
      onData(value, pagination) {
        if (requestKey.current !== key) return;
        lastResultKey.current = key;
        lastResultNamespace.current = namespace;
        if (!pagination || pagination.page === 0) setCached(value ?? null);
      },
      onError(error) {
        if (requestKey.current !== key || environment.launchType === LaunchType.Background) return;
        void showFailureToast(error, {
          title: "Failed to load Linear data",
          ...options?.failureToastOptions,
          primaryAction: workspaceErrorAction(error) ?? options?.failureToastOptions?.primaryAction,
        });
      },
    },
  );

  const latest = lastResultKey.current === key ? result.data : undefined;
  const fallback = options?.keepPreviousData && lastResultNamespace.current === namespace ? result.data : undefined;
  const data =
    result.error instanceof WorkspaceError || options?.execute === false
      ? options?.initialData
      : (latest ?? cached ?? fallback ?? options?.initialData);

  const mutate: MutatePromise<Value | undefined> = (request, options) => {
    const update = options?.optimisticUpdate;
    if (!update) return result.mutate(request, { shouldRevalidateAfter: options?.shouldRevalidateAfter });
    lastResultKey.current = key;
    lastResultNamespace.current = namespace;
    const rollback = options?.rollbackOnError;
    return result.mutate(request, {
      optimisticUpdate: () => update(data) as Awaited<Value>,
      rollbackOnError:
        rollback === false
          ? false
          : (current) => (typeof rollback === "function" ? rollback(current) : data) as Awaited<Value>,
      shouldRevalidateAfter: options?.shouldRevalidateAfter,
    });
  };
  return { ...result, data, mutate };
}

type WorkspacePromise<Value> = {
  data?: Value;
  error?: Error;
  isLoading: boolean;
  mutate: MutatePromise<Value | undefined>;
  revalidate: () => Promise<Value>;
  pagination?: { pageSize: number; hasMore: boolean; onLoadMore: () => void };
};
