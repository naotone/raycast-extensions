import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../src", import.meta.url));
const require = createRequire(import.meta.url);
const organizationA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const organizationB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const issueA = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const issueB = "bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb";
const teamA = "aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa";
const teamB = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";

const accounts = {
  "test-key-a": { id: organizationA, name: "Alpha", urlKey: "alpha", issueId: issueA, teamId: teamA, viewerId: "viewer-a" },
  "test-key-b": { id: organizationB, name: "Beta", urlKey: "beta", issueId: issueB, teamId: teamB, viewerId: "viewer-b" },
  "test-key-a-other-user": { id: organizationA, name: "Alpha", urlKey: "alpha", viewerId: "other-viewer" },
  "test-key-a-read": { id: organizationA, name: "Alpha", urlKey: "alpha", issueId: issueA, teamId: teamA, viewerId: "viewer-a" },
};

type Request = { query: string; variables?: Record<string, unknown> };
type RecordedRequest = Request & { key: string; extension: string | null; expiration: string | null };
type WorkspaceAPI = typeof import("../src/workspaces/connection.ts");

function fixture(t: TestContext) {
  const items = new Map<string, string | boolean>();
  const caches = new Map<string, Map<string, string>>();
  const revokedKeys = new Set<string>();
  const calls: RecordedRequest[] = [];
  const launchCalls: unknown[] = [];
  const toasts: Record<string, unknown>[] = [];
  const intercept = {
    beforeResponse: async (_call: RecordedRequest): Promise<Response | void> => {},
    afterStorageRead: async (_key: string) => {},
  };
  const logos = new Map<string, string>();
  const images = new Map<string, () => Response>();
  const supportPath = mkdtempSync(join(tmpdir(), "linear-workspaces-"));
  t.after(() => rmSync(supportPath, { recursive: true, force: true }));

  t.mock.method(globalThis, "fetch", async (url: string | URL, request: RequestInit) => {
    if (images.has(String(url))) {
      assert.equal(new Headers(request.headers).get("Authorization"), null);
      return images.get(String(url))!();
    }
    assert.equal(url, "https://api.linear.app/graphql");
    const headers = new Headers(request.headers);
    const key = headers.get("Authorization") ?? "";
    const body = JSON.parse(String(request.body)) as Request;
    const call = {
      ...body,
      key,
      extension: headers.get("linear-raycast-extension-name"),
      expiration: headers.get("public-file-urls-expire-in"),
    };
    calls.push(call);
    const response = await intercept.beforeResponse(call);
    if (response) return response;

    const account = accounts[key as keyof typeof accounts];
    if (!account || revokedKeys.has(key)) {
      return Response.json({ errors: [{ message: `Invalid API key ${key}`, extensions: { type: "authentication error" } }] }, { status: 401 });
    }
    const { query, variables } = body;
    if (/\bmutation\b/.test(query) && key.endsWith("-read")) {
      return Response.json({ errors: [{ message: "Missing write permission", extensions: { code: "FORBIDDEN" } }] }, { status: 403 });
    }
    const issue = {
      id: "issueId" in account ? account.issueId : undefined,
      identifier: "ENG-1",
      sharedAccess: { sharedWithUsers: [] },
      reactions: [],
      state: { id: "state-"+account.urlKey },
      team: "teamId" in account ? { id: account.teamId } : undefined,
      title: `${account.name} issue`,
      url: `https://linear.app/${account.urlKey}/issue/ENG-1`,
    };
    if (query.includes("query MyWorkspaceIssues")) {
      const field = query.includes("assignedIssues(") ? "assignedIssues" : "createdIssues";
      const hasNextPage = key === "test-key-a" && !variables?.after;
      return Response.json({ data: { viewer: { [field]: {
        nodes: [variables?.after ? { ...issue, id: "next-alpha-issue" } : issue],
        pageInfo: { hasNextPage, endCursor: hasNextPage ? "alpha-next" : null },
      } } } });
    }
    if (/\bviewer\s*\{/.test(query)) {
      return Response.json({
        data: {
          viewer: { id: account.viewerId, name: `${account.name} User` },
          organization: { ...account, logoUrl: logos.get(account.id) ?? null },
        },
      });
    }
    if (query.includes("query WorkspaceLogo")) {
      return Response.json({ data: { organization: { id: account.id, logoUrl: logos.get(account.id) ?? null } } });
    }
    if (/\bquery organization\b/i.test(query)) return Response.json({ data: { organization: account } });
    if (/\bquery issue\b/i.test(query)) return Response.json({ data: { issue } });
    if (/\bissue\(id: \$issueId\)/.test(query)) {
      assert.equal(variables?.issueId, issue.id);
      return Response.json({ data: { issue: { ...issue, description: `${account.name} detail` } } });
    }
    if (/\bquery workflowState\b/i.test(query)) {
      return Response.json({ data: { workflowState: { id: "state-" + account.urlKey, name: "Todo", type: "unstarted" } } });
    }
    if (/\bquery teams\b/i.test(query)) {
      return Response.json({ data: { teams: { nodes: "teamId" in account ? [{ id: account.teamId, key: "ENG", name: "Engineering" }] : [], pageInfo: { hasNextPage: false } } } });
    }
    if (/\bquery workflowStates\b/i.test(query)) {
      return Response.json({ data: { workflowStates: { nodes: [{ id: "state-" + account.urlKey, name: "Todo", type: "unstarted" }], pageInfo: { hasNextPage: false } } } });
    }
    if (/\bissueCreate\(/.test(query)) return Response.json({ data: { issueCreate: { success: true, issue } } });
    if (/\bsearchIssues\(/.test(query)) {
      return Response.json({ data: { searchIssues: { nodes: [issue], pageInfo: { hasNextPage: false, endCursor: null } } } });
    }
    if (/\bquery issue_labels\b/i.test(query)) {
      return Response.json({ data: { issue: { labels: { nodes: [], pageInfo: { hasNextPage: false } } } } });
    }
    if (/\bquery comment\b/i.test(query)) {
      return Response.json({ data: { comment: { id: "new-comment", url: issue.url, reactions: [] } } });
    }
    if (/\bissueDelete\(/.test(query)) return Response.json({ data: { issueDelete: { success: true } } });
    if (/\bissueUpdate\(/.test(query)) return Response.json({ data: { issueUpdate: { success: true } } });
    if (/\bcommentCreate\(/.test(query)) {
      return Response.json({ data: { commentCreate: { success: true, comment: { id: "new-comment", url: issue.url, reactions: [] } } } });
    }
    if (/\binboxNotificationUpdate\(/.test(query)) {
      return Response.json({ data: { inboxNotificationUpdate: { success: true } } });
    }
    if (/\binboxNotifications\(/.test(query)) {
      return Response.json({ data: {
        inboxNotifications: { nodes: [{ id: account.id, title: account.name }], pageInfo: { hasNextPage: false, endCursor: null } },
        organization: account,
      } });
    }
    if (/ScopedTest/.test(query)) return Response.json({ data: { organization: account } });
    if (/\bquery team\b/i.test(query)) {
      const id = "teamId" in account && Object.values(variables ?? {}).includes(account.teamId) ? account.teamId : null;
      return Response.json({ data: { team: id ? { id, name: "Engineering", key: "ENG" } : null } });
    }
    assert.fail(`Unexpected query ${query}`);
  });

  const mockRaycast = {
    LocalStorage: {
      allItems: async () => Object.fromEntries(items),
      getItem: async (key: string) => {
        const value = items.get(key);
        await intercept.afterStorageRead(key);
        return value;
      },
      setItem: async (key: string, value: string | boolean) => { items.set(key, value); },
      removeItem: async (key: string) => { items.delete(key); },
    },
    Cache: class {
      private data: Map<string, string>;
      constructor({ namespace }: { namespace: string }) {
        this.data = caches.get(namespace) ?? new Map();
        caches.set(namespace, this.data);
      }
      get(key: string) { return this.data.get(key); }
      set(key: string, value: string) { this.data.set(key, value); }
      remove(key: string) { this.data.delete(key); }
      clear() { this.data.clear(); }
    },
    Toast: { Style: { Animated: "animated", Success: "success", Failure: "failure" } },
    showToast: async (options: Record<string, unknown>) => {
      toasts.push(options);
      return options;
    },
    Keyboard: { Shortcut: { Common: {} } },
    Action: { Style: { Destructive: "destructive" } },
    LaunchType: { UserInitiated: "userInitiated", Background: "background" },
    launchCommand: async (props: unknown) => { launchCalls.push(props); },
    getPreferenceValues: () => ({}),
    environment: { extensionName: "linear-multi-workspace", supportPath },
  };

  function runtime(overrides: Record<string, unknown> = {}) {
    const modules = new Map<string, Record<string, unknown>>();
    return function load<T>(file: string): T {
      const stem = resolve(root, file);
      const path = /\.tsx?$/.test(file) ? stem : [`${stem}.ts`, `${stem}.tsx`].find(existsSync);
      assert.ok(path, file);
      const cached = modules.get(path);
      if (cached) return cached as T;
      const exports = {};
      modules.set(path, exports);
      const source = readFileSync(path, "utf8");
      const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
      });
      new Function("require", "exports", outputText)((name: string) => {
        if (Object.hasOwn(overrides, name)) return overrides[name];
        if (name === "@raycast/api") return mockRaycast;
        if (name.startsWith(".")) return load(resolve(path, "..", name));
        return require(name);
      }, exports);
      return exports as T;
    };
  }

  const load = runtime();
  const api = load<WorkspaceAPI>("workspaces/connection");
  return { api, calls, items, caches, revokedKeys, intercept, launchCalls, toasts, load, runtime, logos, images };
}

test("registers and restores verified workspaces, keeping keys out of metadata", async (t) => {
  const { api, items, runtime } = fixture(t);
  assert.deepEqual((await api.workspaces.snapshot()).entries, []);
  await assert.rejects(api.openWorkspace(), /Add a Linear workspace/);
  await assert.rejects(api.workspaces.register("bad-key"), (error: Error) => !error.message.includes("bad-key"));
  assert.equal(items.size, 0);
  const alpha = await api.workspaces.register(" test-key-a ");
  const beta = await api.workspaces.register("test-key-b");
  await assert.rejects(api.workspaces.register("test-key-a"), /already connected/);
  await assert.rejects(api.workspaces.register("test-key-b", alpha), /different workspace/);
  await assert.rejects(api.workspaces.register("test-key-a-other-user", alpha), /different user/);
  const restored = runtime()<WorkspaceAPI>("workspaces/connection");
  const snapshot = await restored.workspaces.snapshot();
  assert.equal(snapshot.active?.id, alpha.id);
  assert.deepEqual(snapshot.entries.map(({ name, viewerName }) => [name, viewerName]), [["Alpha", "Alpha User"], ["Beta", "Beta User"]]);
  assert.doesNotMatch(JSON.stringify(snapshot), /test-key/);
  await restored.workspaces.select(beta);
  assert.equal((await api.openWorkspace()).workspace.id, organizationB);
});

test("managed workspace order is shared and survives key rotation, new connections and reconnects", async (t) => {
  const { api, intercept, runtime } = fixture(t);
  const beta = await api.workspaces.register("test-key-b");
  const alpha = await api.workspaces.register("test-key-a");
  const names = async () => (await api.workspaces.snapshot()).entries.map(({ name }) => name);
  assert.deepEqual(await names(), ["Alpha", "Beta"]);
  await api.workspaces.select(alpha);
  await api.workspaces.setReadMode("single");
  await api.workspaces.move(beta, -1);

  const restored = runtime();
  const reader = restored<WorkspaceAPI>("workspaces/connection");
  const { default: listWorkspaces } = restored<typeof import("../src/tools/list-workspaces.ts")>("tools/list-workspaces");
  const snapshot = await reader.workspaces.snapshot();
  assert.deepEqual(snapshot.entries.map(({ connectionId }) => connectionId), [beta.connectionId, alpha.connectionId]);
  assert.deepEqual((await listWorkspaces()).workspaces.map(({ name }) => name), ["Beta", "Alpha"]);
  assert.equal(snapshot.active?.connectionId, alpha.connectionId);
  assert.equal(snapshot.readMode, "single");

  const replacement = await api.workspaces.register("test-key-a-read", alpha);
  assert.equal(replacement.connectionId, alpha.connectionId);
  assert.deepEqual(await names(), ["Beta", "Alpha"]);
  intercept.beforeResponse = async ({ key, query }) => {
    if (query.includes("VerifyWorkspace") && (key === "test-key-z" || key === "test-key-c")) {
      return Response.json({ data: {
        organization: { id: `org-${key}`, name: key === "test-key-z" ? "Zulu" : "Charlie", urlKey: key },
        viewer: { id: `viewer-${key}`, name: "Viewer" },
      } });
    }
  };
  await api.workspaces.register("test-key-z");
  await api.workspaces.register("test-key-c");
  assert.deepEqual(await names(), ["Beta", "Alpha", "Zulu", "Charlie"]);
  await api.workspaces.disconnect(beta);
  const reconnected = await api.workspaces.register("test-key-b");
  assert.notEqual(reconnected.connectionId, beta.connectionId);
  assert.deepEqual(await names(), ["Alpha", "Zulu", "Charlie", "Beta"]);
  await assert.rejects(api.workspaces.move(beta, -1), /disconnected/);
});

test("issue browsing and term search pass the selected date order and their own cursors to Linear", async (t) => {
  const { api, calls, intercept, load } = fixture(t);
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const { getRecentIssues, searchIssues } = load<typeof import("../src/api/getIssues.ts")>("api/getIssues");
  intercept.beforeResponse = async ({ query }) => {
    if (query.includes("issues(first:")) return Response.json({ data: { issues: { nodes: [], pageInfo: { hasNextPage: false } } } });
  };

  await getRecentIssues(await api.connectWorkspace(alpha), "alpha-page", "createdAt");
  await searchIssues(await api.connectWorkspace(beta), "ENG-1", "beta-page", undefined, undefined, "updatedAt");
  await searchIssues(await api.connectWorkspace(beta), "ENG-1");
  const [recent, ordered, grouped] = calls.slice(-3);
  assert.match(recent.query, /orderBy:\s*\$orderBy/);
  assert.match(ordered.query, /orderBy:\s*\$orderBy/);
  assert.match(ordered.query, /\bcreatedAt\b/);
  assert.deepEqual([recent, ordered, grouped].map(({ key, variables }) => [key, variables?.after, variables?.orderBy]), [
    ["test-key-a", "alpha-page", "createdAt"],
    ["test-key-b", "beta-page", "updatedAt"],
    ["test-key-b", undefined, undefined],
  ]);
});

test("canceling a pending registration leaves the current connection and credentials alone", async (t) => {
  const { api, items, intercept } = fixture(t);
  const alpha = await api.workspaces.register("test-key-a");
  const original = new Map(items);
  const waiting = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  intercept.beforeResponse = async ({ key }) => {
    if (key === "test-key-b") {
      started.resolve();
      await waiting.promise;
    }
  };
  const controller = new AbortController();
  const registration = api.workspaces.register("test-key-b", undefined, controller.signal);
  await started.promise;
  controller.abort();
  waiting.resolve();
  await assert.rejects(registration, { name: "AbortError" });
  assert.deepEqual(items, original);
  assert.equal((await api.workspaces.snapshot()).active?.connectionId, alpha.connectionId);
});

test("delayed SDK reads and direct GraphQL requests use the captured workspace", async (t) => {
  const { api, calls, intercept } = fixture(t);
  await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const alphaSession = await api.openWorkspace();
  const paused = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  intercept.beforeResponse = async ({ key, query }) => {
    if (key === "test-key-a" && /\bquery issue\b/i.test(query)) {
      started.resolve();
      await paused.promise;
    }
  };
  const alphaIssue = alphaSession.linearClient.issue("ENG-1");
  await started.promise;
  await api.workspaces.select(beta);
  const betaSession = await api.openWorkspace();
  const betaIssue = await betaSession.linearClient.issue("ENG-1");
  const { data } = await betaSession.graphQLClient.rawRequest<{ organization: { id: string } }, Record<string, never>>(
    "query ScopedTest { organization { id } }", {}, { Authorization: "test-key-a" },
  );
  paused.resolve();
  assert.equal((await alphaIssue).id, issueA);
  assert.equal(betaIssue.id, issueB);
  assert.equal(data?.organization.id, organizationB);
  assert.deepEqual(calls.filter(({ query }) => /query issue\b|ScopedTest/i.test(query)).map(({ key, extension, expiration }) => [key, extension, expiration]), [
    ["test-key-a", "linear-multi-workspace", "60"], ["test-key-b", "linear-multi-workspace", "60"], ["test-key-b", "linear-multi-workspace", "60"],
  ]);
});

test("rotating, denying, revoking and disconnecting a key leaves the other workspace intact", async (t) => {
  const { api, calls, items, revokedKeys } = fixture(t);
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const original = await api.openWorkspace({ workspaceId: alpha.id });
  const replacement = await api.workspaces.register("test-key-a-read", alpha);
  assert.equal(replacement.connectionId, alpha.connectionId);
  assert.notEqual(replacement.credentialVersion, alpha.credentialVersion);
  assert.ok(![...items.values()].includes("test-key-a"));
  await assert.rejects(original.linearClient.issue("ENG-1"), /key was updated/i);
  const readOnly = await api.openWorkspace();
  await assert.rejects(readOnly.linearClient.deleteIssue(issueA), /permission/i);
  assert.equal((await readOnly.linearClient.issue("ENG-1")).id, issueA);
  revokedKeys.add("test-key-a-read");
  await assert.rejects(readOnly.linearClient.issue("ENG-1"), (error: Error) => /Alpha.*update/i.test(error.message) && !error.message.includes("test-key"));
  const before = calls.length;
  await assert.rejects(api.openWorkspace(), /Alpha.*update/i);
  assert.equal(calls.length, before);
  assert.equal((await (await api.openWorkspace({ workspaceId: beta.id })).linearClient.issue("ENG-1")).id, issueB);
  await api.workspaces.disconnect(replacement);
  assert.ok(![...items.values()].includes("test-key-a-read"));
  assert.equal((await api.workspaces.snapshot()).active, undefined);
  await assert.rejects(api.openWorkspace(), /Select a Linear workspace/);
  await assert.rejects(readOnly.linearClient.deleteIssue(issueA), /disconnected/);
});

test("a logo refresh cannot undo a key replacement or disconnect in another command", async (t) => {
  const { api, items, runtime, intercept } = fixture(t);
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const reader = runtime()<WorkspaceAPI>("workspaces/connection");
  const logo = "https://logos.example/alpha.png";

  async function pauseLogoSave(workspace: typeof alpha) {
    const read = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    intercept.afterStorageRead = async (key) => {
      if (key !== `workspace:metadata:${alpha.id}`) return;
      intercept.afterStorageRead = async () => {};
      read.resolve();
      await resume.promise;
    };
    const save = reader.workspaces.saveLogo(workspace, logo);
    await read.promise;
    return async () => {
      resume.resolve();
      await save;
    };
  }

  const finishBeforeRotation = await pauseLogoSave(alpha);
  const replacement = await api.workspaces.register("test-key-a-read", alpha);
  await finishBeforeRotation();
  const { entries: [rotated] } = await api.workspaces.snapshot();
  assert.equal(rotated.credentialVersion, replacement.credentialVersion);
  assert.equal(await api.workspaces.getApiKey(rotated), "test-key-a-read");
  assert.equal(rotated.logoUrl, replacement.logoUrl);

  const finishBeforeDisconnect = await pauseLogoSave(replacement);
  await api.workspaces.disconnect(replacement);
  await finishBeforeDisconnect();
  assert.deepEqual((await api.workspaces.snapshot()).entries.map(({ id }) => id), [beta.id]);
  assert.equal(await api.workspaces.getApiKey(beta), "test-key-b");
  assert.ok(![...items.values()].some((value) => typeof value === "string" && value.includes(logo)));
});

test("search cache never shows Alpha in Beta when both use the same search text", async (t) => {
  const { api, intercept, runtime, caches } = fixture(t);
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  let session = await api.openWorkspace();
  const completions: Promise<unknown>[] = [];
  type Page = { data: unknown[] };
  const load = runtime({
    "../components/WorkspaceContext": { useWorkspace: () => session },
    react: { useRef: (current: unknown) => ({ current }) },
    "@raycast/utils": {
      useCachedState: (key: string, initial: unknown, { cacheNamespace }: { cacheNamespace: string }) => {
        const cache = caches.get(cacheNamespace) ?? new Map();
        caches.set(cacheNamespace, cache);
        return [cache.has(key) ? JSON.parse(cache.get(key)!) : initial, (value: unknown) => cache.set(key, JSON.stringify(value))];
      },
      usePromise: (
        fn: (...args: string[]) => (page: { page: number }) => Promise<Page>,
        args: string[],
        options: { onData: (data: unknown, page: { page: number }) => void },
      ) => {
        const page = { page: 0 };
        completions.push(fn(...args)(page).then(({ data }) => options.onData(data, page)));
        return { data: undefined, isLoading: true };
      },
    },
  });
  const { default: useSearchIssues } = load<typeof import("../src/hooks/useSearchIssues.ts")>("hooks/useSearchIssues");
  assert.equal(useSearchIssues("ENG-1").data, undefined);
  await completions[0];
  const waiting = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  intercept.beforeResponse = async ({ key, query }) => {
    if (key === "test-key-a" && query.includes("searchIssues(")) {
      started.resolve();
      await waiting.promise;
    }
  };
  assert.equal(useSearchIssues("ENG-1").data?.[0].id, issueA);
  await started.promise;
  await api.workspaces.select(beta);
  session = await api.openWorkspace();
  assert.equal(useSearchIssues("ENG-1").data, undefined);
  await completions[2];
  waiting.resolve();
  await completions[1];
  assert.equal(useSearchIssues("ENG-1").data?.[0].id, issueB);
  await Promise.all(completions);
  assert.deepEqual([...caches.keys()].sort(), [api.queryCacheNamespace(alpha), api.queryCacheNamespace(beta)].sort());
});

test("workspace drafts and defaults survive key replacement and are purged on disconnect", async (t) => {
  const { api, caches, load } = fixture(t);
  const { workspaceDraftName } = load<typeof import("../src/workspaces/drafts.ts")>("workspaces/drafts");
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const alphaDraft = JSON.stringify({ title: "Alpha Draft", teamId: teamA });
  const betaDraft = JSON.stringify({ title: "Beta Draft", teamId: teamB });
  const settingsKey = "create-issue-draft";
  caches.set(api.workspaceStateNamespace(alpha), new Map([[settingsKey, alphaDraft]]));
  caches.set(api.workspaceStateNamespace(beta), new Map([[settingsKey, betaDraft]]));
  assert.deepEqual((await api.workspaces.snapshot()).entries.map((workspace) => [
    workspace.name, workspaceDraftName("issue", caches.get(api.workspaceStateNamespace(workspace))?.get(settingsKey)),
  ]), [["Alpha", "Alpha Draft"], ["Beta", "Beta Draft"]]);
  caches.set(api.queryCacheNamespace(alpha), new Map([["search", issueA]]));
  caches.set(api.queryCacheNamespace(beta), new Map([["search", issueB]]));
  await api.workspaces.setQuickIssuePreferences(alpha, { teamKey: "ENG", statusName: "Todo" });
  await api.workspaces.select(beta);
  assert.equal(caches.get(api.workspaceStateNamespace((await api.openWorkspace()).workspace))?.get(settingsKey), betaDraft);
  const replacement = await api.workspaces.register("test-key-a-read", alpha);
  assert.equal(caches.get(api.workspaceStateNamespace(replacement))?.get(settingsKey), alphaDraft);
  assert.equal(caches.get(api.queryCacheNamespace(alpha))?.size, 0);
  assert.deepEqual(await api.workspaces.quickIssuePreferences(replacement), { teamKey: "ENG", statusName: "Todo" });
  await api.workspaces.disconnect(replacement);
  assert.equal(caches.get(api.workspaceStateNamespace(alpha))?.size, 0);
  assert.equal(caches.get(api.queryCacheNamespace(beta))?.get("search"), issueB);
  assert.deepEqual(await api.workspaces.quickIssuePreferences(replacement), {});
  await api.workspaces.register("test-key-a");
  await assert.rejects(api.openWorkspace({ ref: alpha }), /disconnected or unknown/);
});

test("menu refresh drops a delayed previous workspace while its existing actions stay pinned", async (t) => {
  const { api, load, calls, intercept } = fixture(t);
  const inbox = load<typeof import("../src/api/inboxNotifications.ts")>("api/inboxNotifications");
  const { loadNotificationMenus } = load<typeof import("../src/workspaces/notificationMenu.ts")>("workspaces/notificationMenu");
  await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  await api.workspaces.setReadMode("single");
  const alphaSession = await api.openWorkspace();
  const paused = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  intercept.beforeResponse = async ({ key, query }) => {
    if (key === "test-key-a" && query.includes("query UnreadInbox")) {
      started.resolve();
      await paused.promise;
    }
  };
  const menu = loadNotificationMenus(true);
  await started.promise;
  await api.workspaces.select(beta);
  paused.resolve();
  const [displayed] = await menu;
  assert.equal(displayed.workspace.id, organizationB);
  assert.equal(displayed.notifications[0].title, "Beta");
  await inbox.markInboxNotificationAsRead(alphaSession, "from-alpha-menu");
  assert.equal(calls.at(-1)?.key, "test-key-a");
  assert.deepEqual(calls.at(-1)?.variables, { id: "from-alpha-menu" });
});

test("no-view comment resolves ENG-1 on the workspace chosen when the command starts", async (t) => {
  const { api, calls, intercept, load } = fixture(t);
  const { default: quickComment } = load<typeof import("../src/quick-add-comment-to-issue.ts")>("quick-add-comment-to-issue");
  await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const paused = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  intercept.beforeResponse = async ({ query }) => {
    if (/\bquery issue\b/i.test(query)) {
      started.resolve();
      await paused.promise;
    }
  };
  const run = quickComment({ arguments: { issueId: "ENG-1", comment: "For Alpha", workspace: organizationA } });
  await started.promise;
  await api.workspaces.select(beta);
  paused.resolve();
  await run;
  const mutation = calls.find(({ query }) => query.includes("commentCreate("));
  assert.equal(mutation?.key, "test-key-a");
  assert.deepEqual(mutation?.variables, { input: { issueId: issueA, body: "For Alpha" } });
});

test("quick issue creation uses the initial workspace and its team and status preferences", async (t) => {
  const { api, calls, intercept, load, launchCalls, toasts } = fixture(t);
  const { default: quickIssue } = load<typeof import("../src/create-issue-for-myself.ts")>("create-issue-for-myself");
  const args = { arguments: { title: "For Alpha", description: "Test body" } };
  await quickIssue(args);
  assert.deepEqual(launchCalls[0], { name: "switch-workspace", type: "userInitiated", context: { workspace: undefined } });
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  await api.workspaces.setQuickIssuePreferences(alpha, { teamKey: "ENG", statusName: "Todo" });
  const waiting = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  intercept.beforeResponse = async ({ query }) => {
    if (/\bquery teams\b/i.test(query)) {
      started.resolve();
      await waiting.promise;
    }
  };
  const run = quickIssue({ arguments: { ...args.arguments, workspace: organizationA } });
  await started.promise;
  await api.workspaces.select(beta);
  waiting.resolve();
  await run;
  const mutation = calls.find(({ query }) => query.includes("issueCreate("));
  assert.equal(mutation?.key, "test-key-a");
  assert.deepEqual(mutation?.variables?.input, { title: "For Alpha", description: "Test body", teamId: teamA, stateId: "state-alpha", assigneeId: "viewer-a" });
  assert.equal(toasts.at(-1)?.style, "success");
});

test("a search row keeps its workspace for the issue detail and an update after a switch", async (t) => {
  const { api, calls, load } = fixture(t);
  const { searchIssues, getIssueDetail } = load<typeof import("../src/api/getIssues.ts")>("api/getIssues");
  const { updateIssue } = load<typeof import("../src/api/updateIssue.ts")>("api/updateIssue");
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const a = await api.connectWorkspace(alpha);
  const b = await api.connectWorkspace(beta);
  const [fromAlpha, fromBeta] = await Promise.all([searchIssues(a, "ENG-1"), searchIssues(b, "ENG-1")]);
  assert.deepEqual([fromAlpha.issues?.[0].id, fromBeta.issues?.[0].id], [issueA, issueB]);
  await api.workspaces.select(beta);
  const detail = await getIssueDetail(a, fromAlpha.issues![0].id);
  assert.equal(detail.description, "Alpha detail");
  await updateIssue(a, detail.id, { title: "Alpha updated" });
  const mutations = calls.filter(({ query }) => /\bmutation\b/.test(query));
  assert.deepEqual(mutations.map(({ key }) => key), ["test-key-a"]);
  assert.match(mutations[0].query, new RegExp(`issueUpdate\\(id: "${issueA}"`));
});

test("AI confirmation and execution keep the explicit workspace through a switch", async (t) => {
  const { api, calls, load, runtime } = fixture(t);
  const deletion = load<typeof import("../src/tools/delete-issue.ts")>("tools/delete-issue");
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  await assert.rejects(deletion.default({ id: "ENG-1" } as Parameters<typeof deletion.default>[0]), /workspaceId/);
  const input = { workspaceId: organizationA, workspaceConnectionId: alpha.connectionId, id: "ENG-1" };
  const confirmation = await deletion.confirmation(input);
  assert.match(confirmation?.message ?? "", /Alpha issue/);
  assert.ok(confirmation?.info?.some(({ name, value }) => name === "Workspace" && value === "Alpha"));
  await api.workspaces.select(beta);
  const execution = runtime()<typeof deletion>("tools/delete-issue");
  assert.equal((await execution.default(input)).id, issueA);
  assert.equal(calls.at(-1)?.key, "test-key-a");
  assert.deepEqual(calls.at(-1)?.variables, { id: issueA });
  await api.workspaces.disconnect(alpha);
  await api.workspaces.register("test-key-a-other-user");
  const before = calls.length;
  await assert.rejects(execution.default(input), /disconnected or unknown/);
  assert.equal(calls.length, before);
});

test("workspace claims must match reference URIs and URLs before any Linear request", async (t) => {
  const { api, calls, load } = fixture(t);
  const { default: readResource } = load<typeof import("../src/read-resource.ts")>("read-resource");
  const { default: deleteIssue } = load<typeof import("../src/tools/delete-issue.ts")>("tools/delete-issue");
  await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  await api.workspaces.select(beta);
  const authRequests = calls.length;
  const uri = `linear://workspaces/${organizationA}/issues/${issueA}`;
  await assert.rejects(readResource({ uri, workspaceId: organizationB }), /different workspace/);
  await assert.rejects(readResource({ uri: `linear://issues/${issueA}` }), /select.*again/i);
  await assert.rejects(deleteIssue({ workspaceId: organizationB, workspaceConnectionId: beta.connectionId, id: "https://linear.app/alpha/issue/ENG-1" }), /different workspace/);
  assert.equal(calls.length, authRequests);
  const resource = await readResource({ uri });
  assert.equal(JSON.parse(resource.text).id, issueA);
  assert.equal(JSON.parse(resource.text).workspaceId, organizationA);
  assert.equal(calls.at(-1)?.key, "test-key-a");
});

test("quick actions retain their inputs during workspace selection and reject a conflicting URL", async (t) => {
  const { api, calls, launchCalls, toasts, load } = fixture(t);
  const quickComment = load<typeof import("../src/quick-add-comment-to-issue.ts")>("quick-add-comment-to-issue").default;
  const quickIssue = load<typeof import("../src/create-issue-for-myself.ts")>("create-issue-for-myself").default;
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  await api.workspaces.select(beta);
  await api.workspaces.setReadMode("single");
  await quickIssue({ arguments: { title: "Keep this title", description: "And this body" } });
  await quickComment({ arguments: { issueId: "ENG-1", comment: "Keep this reply" } });
  assert.deepEqual(launchCalls.map((value) => (value as { name: string }).name), ["choose-write-workspace", "choose-write-workspace"]);
  const contexts = launchCalls.map((value) => (value as { context: import("../src/workspaces/quickWrite.ts").QuickWriteContext }).context);
  assert.deepEqual(contexts.map(({ request }) => request), [
    { kind: "issue", title: "Keep this title", description: "And this body" },
    { kind: "comment", issueId: "ENG-1", comment: "Keep this reply" },
  ]);
  assert.deepEqual(contexts[1].candidates.map(({ connectionId }) => connectionId), [alpha.connectionId, beta.connectionId]);
  assert.equal(calls.filter(({ query }) => /\bmutation\b/.test(query)).length, 0);
  const url = "https://linear.app/alpha/issue/ENG-1";
  await quickComment({ arguments: { issueId: url, comment: "Keep this reply", workspace: "beta" } });
  assert.match(String(toasts.at(-1)?.message), /different workspace/);
  assert.equal(calls.filter(({ query }) => /\bmutation\b/.test(query)).length, 0);
  await quickComment({ arguments: { issueId: url, comment: "Keep this reply" } });
  const mutations = calls.filter(({ query }) => /\bmutation\b/.test(query));
  assert.deepEqual(mutations.map(({ key, variables }) => [key, variables?.input]), [["test-key-a", { issueId: issueA, body: "Keep this reply" }]]);
  assert.equal((await api.workspaces.snapshot()).active?.connectionId, beta.connectionId);
});

test("AI cross-workspace results distinguish same-number issues and preserve the mention workspace", async (t) => {
  const { api, calls, load, revokedKeys } = fixture(t);
  const search = load<typeof import("../src/tools/search-workspaces.ts")>("tools/search-workspaces").default;
  const read = load<typeof import("../src/read-resource.ts")>("read-resource").default;
  const addComment = load<typeof import("../src/tools/save-comment.ts")>("tools/save-comment").default;
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const result = await search({ resource: "issues", query: "ENG-1" });
  assert.equal(result.partial, false);
  assert.deepEqual(result.workspaces.map(({ workspaceId, workspaceName, items }) =>
    [workspaceId, workspaceName, items[0].identifier, items[0].id]), [
    [organizationA, "Alpha", "ENG-1", issueA], [organizationB, "Beta", "ENG-1", issueB],
  ]);
  const uri = result.workspaces[0].items[0].uri!;
  await api.workspaces.select(beta);
  await api.workspaces.setReadMode("single");
  const resource = JSON.parse((await read({ uri })).text);
  assert.equal(resource.workspaceId, organizationA);
  assert.equal(resource.workspaceConnectionId, alpha.connectionId);
  assert.equal(resource.title, "Alpha issue");
  await addComment({ workspaceId: resource.workspaceId, workspaceConnectionId: resource.workspaceConnectionId, issueId: uri, body: "Alpha only" });
  assert.deepEqual(calls.filter(({ query }) => /\bmutation\b/.test(query)).map(({ key }) => key), ["test-key-a"]);
  revokedKeys.add("test-key-b");
  const partial = await search({ resource: "issues", query: "ENG-1" });
  assert.equal(partial.partial, true);
  assert.equal(partial.workspaces[0].items[0].id, issueA);
  assert.match(partial.workspaces[1].error ?? "", /Beta/);
});

test("AI can find older subscribed issues and follow only their workspace's next page", async (t) => {
  const { api, calls, intercept, load } = fixture(t);
  const search = load<typeof import("../src/tools/search-workspaces.ts")>("tools/search-workspaces").default;
  await api.workspaces.register("test-key-a");
  await api.workspaces.register("test-key-b");
  const recent = Array.from({ length: 50 }, (_, i) => ({
    id: `recent-${i}`,
    title: "Recent issue",
    identifier: `ENG-${i + 1}`,
  }));
  const older = { id: "older-alpha", title: "Older issue", identifier: "ENG-51" };
  intercept.beforeResponse = async ({ key, query, variables }) => {
    if (query.includes("searchIssues(")) {
      assert.equal(variables?.term, "ENG-51");
      assert.deepEqual(variables?.filter, { subscribers: { some: { isMe: { eq: true } } } });
      const nodes = key === "test-key-a" ? [older] : [];
      return Response.json({ data: { searchIssues: { nodes, pageInfo: { hasNextPage: false } } } });
    }
    if (query.includes("subscribers") || query.includes("query SubscribedIssues")) {
      const hasNextPage = key === "test-key-a" && !variables?.after;
      const nodes = key === "test-key-b" ? [] : hasNextPage ? recent : [older];
      return Response.json({
        data: { issues: { nodes, pageInfo: { hasNextPage, endCursor: hasNextPage ? "alpha-next" : null } } },
      });
    }
  };

  const input = { resource: "issues", myIssues: "subscribed" } as const;
  const found = await search({ ...input, query: "ENG-51" });
  assert.equal(found.partial, false);
  assert.deepEqual(found.workspaces.map(({ items }) => items.map(({ id }) => id)), [["older-alpha"], []]);

  const page = await search({ ...input, limitPerWorkspace: 50 });
  assert.equal(page.workspaces[0].nextCursor, "alpha-next");
  assert.equal(page.workspaces[1].nextCursor, undefined);
  const requestsBeforeNext = calls.length;
  const next = await search({
    ...input,
    limitPerWorkspace: 50,
    cursors: [{ workspaceId: organizationA, cursor: "alpha-next" }],
  });
  assert.deepEqual(
    next.workspaces.map(({ workspaceId, items, nextCursor }) => [workspaceId, items[0].id, nextCursor]),
    [[organizationA, "older-alpha", undefined]],
  );
  assert.deepEqual(
    calls.slice(requestsBeforeNext).map(({ key, variables }) => [key, variables?.after]),
    [["test-key-a", "alpha-next"]],
  );
});

test("Custom Views keeps Raycast's search filtering in both workspace scopes", async (t) => {
  const { api, runtime } = fixture(t);
  const workspaces = [await api.workspaces.register("test-key-a"), await api.workspaces.register("test-key-b")];
  type Element = { type: (props: Record<string, unknown>) => Element; props: Record<string, unknown> };
  const jsx = (type: Element["type"], props: Element["props"]): Element => ({ type, props });
  const ui = runtime({
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: { useState: () => ["Roadmap", () => {}], useEffect: () => {} },
    "@raycast/api": { List: { EmptyView: "EmptyView" } },
    "./api/getCustomViews": {},
    "./components/IssueListItem": {},
    "./components/OpenInLinear": {},
    "./components/WorkspaceContext": { useWorkspace: () => ({ workspace: workspaces[0] }) },
    "./components/WorkspaceQueryList": {},
    "./components/WorkspaceReadView": {},
    "./hooks/useCustomViews": { useCustomViews: () => ({}) },
    "./hooks/useMe": {},
    "./hooks/usePriorities": {},
    "./helpers/icons": {},
  });
  const { default: command } = ui<{ default: () => Element }>("search-custom-views");
  const { single, multiple } = command().props;
  const singleView = single as Element;
  const allView = (multiple as (workspaces: unknown[]) => Element)(workspaces);
  for (const { props } of [singleView.type(singleView.props), allView]) {
    assert.equal(props.searchText, "Roadmap");
    assert.equal(props.filtering, true);
  }
});

test("My Issues and Created Issues page with each workspace's own viewer and cursor", async (t) => {
  const { api, calls, load } = fixture(t);
  const { getMyIssuesPage } = load<typeof import("../src/api/getIssues.ts")>("api/getIssues");
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const a = await api.connectWorkspace(alpha);
  const b = await api.connectWorkspace(beta);
  const [assigned, created] = await Promise.all([getMyIssuesPage(a, "assigned"), getMyIssuesPage(b, "created")]);
  assert.deepEqual([assigned.data[0].id, assigned.cursor], [issueA, "alpha-next"]);
  assert.deepEqual([created.data[0].id, created.cursor], [issueB, undefined]);
  const next = await getMyIssuesPage(a, "assigned", assigned.cursor);
  assert.equal(next.data[0].id, "next-alpha-issue");
  assert.deepEqual(calls.filter(({ query }) => query.includes("query MyWorkspaceIssues"))
    .map(({ key, variables }) => [key, variables?.after]), [
    ["test-key-a", undefined], ["test-key-b", undefined], ["test-key-a", "alpha-next"],
  ]);
});

test("bulk notification updates use one displayed workspace and keep counts partial on failure", async (t) => {
  const { api, calls, load, revokedKeys } = fixture(t);
  const { loadNotificationMenus, markWorkspaceNotificationsAsRead, notificationCount } =
    load<typeof import("../src/workspaces/notificationMenu.ts")>("workspaces/notificationMenu");
  await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const menu = await loadNotificationMenus(true);
  assert.deepEqual(menu.map(({ workspace, notifications }) => [workspace.name, notifications.length]), [["Alpha", 1], ["Beta", 1]]);
  await api.workspaces.select(beta);
  await markWorkspaceNotificationsAsRead(menu[0].session!, menu[0].notifications, true);
  assert.deepEqual(calls.filter(({ query }) => /\bmutation\b/.test(query)).map(({ key, variables }) => [key, variables]), [
    ["test-key-a", { id: organizationA }],
  ]);
  revokedKeys.add("test-key-b");
  const partial = await loadNotificationMenus(true);
  assert.deepEqual(notificationCount(partial.map(({ error, notifications }) => ({ count: error ? undefined : notifications.length }))),
    { count: 1, partial: true });
});

test("ungrouped bulk read actions reject a failed notification and stay in its workspace", async (t) => {
  const { api, calls, intercept, load } = fixture(t);
  const { loadNotificationMenus, markWorkspaceNotificationsAsRead } =
    load<typeof import("../src/workspaces/notificationMenu.ts")>("workspaces/notificationMenu");
  await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  intercept.beforeResponse = async ({ key, query }) => {
    if (query.includes("query NotificationsPage")) {
      const ids = key === "test-key-a" ? ["readable", "failed"] : ["failed"];
      return Response.json({
        data: {
          notifications: { nodes: ids.map((id) => ({ id, readAt: null })), pageInfo: { hasNextPage: false } },
          organization: { urlKey: key === "test-key-a" ? "alpha" : "beta" },
        },
      });
    }
    if (query.includes("notificationUpdate(")) {
      return Response.json({ data: { notificationUpdate: { success: !query.includes('"failed"') } } });
    }
  };
  const [alphaMenu] = await loadNotificationMenus(false);
  await api.workspaces.select(beta);
  await assert.rejects(markWorkspaceNotificationsAsRead(alphaMenu.session!, alphaMenu.notifications), /notification/i);
  const mutations = calls.filter(({ query }) => query.includes("notificationUpdate("));
  assert.deepEqual(mutations.map(({ key }) => key), ["test-key-a", "test-key-a"]);
});

test("a legacy connection loads only its own logo without key reentry and falls back for a failed image", async (t) => {
  const { api, calls, images, logos, load } = fixture(t);
  const { loadWorkspaceLogo } = load<typeof import("../src/workspaces/workspaceLogo.ts")>("workspaces/workspaceLogo");
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const alphaURL = "https://logos.example/alpha.png";
  const betaURL = "https://logos.example/beta.png";
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64");
  logos.set(organizationA, alphaURL);
  logos.set(organizationB, betaURL);
  images.set(alphaURL, () => new Response(png, { headers: { "content-type": "image/png" } }));
  images.set(betaURL, () => new Response("An error page", { headers: { "content-type": "image/png" } }));
  const alphaLogo = await loadWorkspaceLogo(await api.connectWorkspace({ ...alpha, logoUrl: undefined }));
  assert.match(alphaLogo ?? "", new RegExp(alpha.connectionId));
  assert.match(alphaLogo ?? "", /-rounded\.svg$/);
  const rounded = readFileSync(new URL(alphaLogo!), "utf8");
  assert.match(rounded, /<clipPath id="rounded"><rect[^>]+rx="20"/);
  assert.ok(rounded.includes(`data:image/png;base64,${png.toString("base64")}`));
  assert.match(rounded, /clip-path="url\(#rounded\)"/);
  rmSync(new URL(alphaLogo!));
  const digest = createHash("sha256").update(alphaURL).digest("hex");
  writeFileSync(join(api.workspaceLogoDirectory(alpha), `${digest}.png`), png);
  images.delete(alphaURL);
  assert.equal(await loadWorkspaceLogo(await api.connectWorkspace({ ...alpha, logoUrl: alphaURL })), alphaLogo);
  assert.equal(await loadWorkspaceLogo(await api.connectWorkspace({ ...beta, logoUrl: undefined })), undefined);
  assert.deepEqual(calls.filter(({ query }) => query.includes("query WorkspaceLogo")).map(({ key }) => key),
    ["test-key-a", "test-key-a", "test-key-b"]);
  assert.equal((await api.workspaces.snapshot()).entries[0].logoUrl, alphaURL);
});

test("a reopened command loads a newly added logo with the existing API key", async (t) => {
  const { api, calls, images, load, logos, runtime } = fixture(t);
  const artwork = load<typeof import("../src/workspaces/workspaceLogo.ts")>("workspaces/workspaceLogo");
  const alpha = await api.workspaces.register("test-key-a");
  type Session = import("../src/workspaces/connection.ts").WorkspaceSession;
  let request: Promise<{ images: Awaited<ReturnType<typeof artwork.loadWorkspaceImages>> }>;
  const ui = runtime({
    "react/jsx-runtime": { jsx: () => null },
    react: { createContext: () => ({ Provider: null }) },
    "@raycast/utils": {
      usePromise: (fn: (version: string) => typeof request, [version]: [string]) => {
        request = fn(version);
        return {};
      },
    },
    "../workspaces/actions": {},
    "../workspaces/workspaceLogo": artwork,
  });
  const { WorkspaceProvider } =
    ui<typeof import("../src/components/WorkspaceContext.tsx")>("components/WorkspaceContext.tsx");
  async function renderImages(session: Session) {
    WorkspaceProvider({ session, children: null });
    return (await request).images;
  }

  const first = await api.openWorkspace();
  const before = await renderImages(first);
  assert.equal(before.logo, undefined);
  assert.ok(before.fallback);
  const source = "https://logos.example/added.svg";
  logos.set(alpha.id, source);
  images.set(source, () => new Response(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="blue"/></svg>',
    { headers: { "content-type": "image/svg+xml" } },
  ));

  const beforeReopen = calls.length;
  assert.deepEqual(await renderImages(await api.connectWorkspace(first.workspace)), before);
  assert.equal(calls.length, beforeReopen);
  const reopened = await api.openWorkspace();
  assert.equal(reopened.workspace.credentialVersion, first.workspace.credentialVersion);
  const after = await renderImages(reopened);
  assert.match(after.logo ?? "", /-rounded\.svg$/);
  assert.equal(after.fallback, before.fallback);
  assert.equal((await api.workspaces.snapshot()).entries[0].logoUrl, source);
  assert.deepEqual(calls.slice(beforeReopen).map(({ key }) => key), ["test-key-a"]);
});

test("a reopened issue view shows cached workspace artwork before the refresh completes", async (t) => {
  const { api, calls, images, intercept, load, logos, runtime } = fixture(t);
  const artwork = load<typeof import("../src/workspaces/workspaceLogo.ts")>("workspaces/workspaceLogo");
  const originalUrl = "https://logos.example/initial.svg";
  const updatedUrl = "https://logos.example/updated.svg";
  logos.set(organizationA, originalUrl);
  for (const [url, color] of [[originalUrl, "blue"], [updatedUrl, "green"]]) {
    images.set(url, () => new Response(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="${color}"/></svg>`,
      { headers: { "content-type": "image/svg+xml" } },
    ));
  }
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const cachedAlpha = await artwork.loadWorkspaceImages(await api.connectWorkspace(alpha));
  const cachedBeta = await artwork.loadWorkspaceImages(await api.connectWorkspace(beta));
  assert.ok(cachedAlpha.logo);
  assert.ok(cachedBeta.fallback);
  const reopenedAlpha = await api.openWorkspace({ workspaceId: alpha.id });
  const reopenedBeta = await api.openWorkspace({ workspaceId: beta.id });

  const pending = Promise.withResolvers<void>();
  logos.set(alpha.id, updatedUrl);
  intercept.beforeResponse = async ({ key, query }) => {
    if (key === "test-key-a" && query.includes("query WorkspaceLogo")) await pending.promise;
  };
  type Element = { props: Record<string, unknown> };
  type Artwork = Awaited<ReturnType<typeof artwork.loadWorkspaceImages>>;
  const jsx = (_type: unknown, props: Element["props"]): Element => ({ props });
  const requests: Promise<{ images: Artwork }>[] = [];
  const ui = runtime({
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: { createContext: () => ({ Provider: null }) },
    "@raycast/utils": {
      usePromise: (fn: (version: string) => Promise<{ images: Artwork }>, [version]: [string]) => {
        requests.push(fn(version));
        return {};
      },
    },
    "../workspaces/actions": {},
    "../workspaces/workspaceLogo": artwork,
  });
  const { WorkspaceProvider } = ui<typeof import("../src/components/WorkspaceContext.tsx")>("components/WorkspaceContext.tsx");
  function firstPaint(session: typeof reopenedAlpha) {
    const view = WorkspaceProvider({ session, children: null }) as unknown as Element;
    return (view.props.children as Element).props.value;
  }

  try {
    assert.deepEqual(firstPaint(reopenedAlpha), cachedAlpha);
    assert.deepEqual(firstPaint(reopenedBeta), cachedBeta);
  } finally {
    pending.resolve();
    await Promise.all(requests);
  }
  const refreshed = (await requests[0]).images;
  assert.notEqual(refreshed.logo, cachedAlpha.logo);
  assert.equal(refreshed.fallback, cachedAlpha.fallback);
  const afterRefresh = calls.length;
  assert.deepEqual(firstPaint(reopenedAlpha), refreshed);
  await requests.at(-1);
  assert.equal(calls.length, afterRefresh);
});

test("logo refreshes follow changes in Linear and reuse the cached image across signatures", async (t) => {
  const { api, intercept, images, load, logos } = fixture(t);
  const { loadWorkspaceImages } = load<typeof import("../src/workspaces/workspaceLogo.ts")>("workspaces/workspaceLogo");
  const logoFile = "https://uploads.linear.app/fixture-org/photo-1.svg";
  const firstURL = `${logoFile}?signature=first`;
  const signedAgain = `${logoFile}?signature=second`;
  const replacement = "https://uploads.linear.app/fixture-org/photo-2.svg?signature=first";
  const uploads: string[] = [];
  for (const [source, color] of [[firstURL, "blue"], [signedAgain, "blue"], [replacement, "green"]]) {
    images.set(source, () => {
      uploads.push(source);
      return new Response(
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="${color}"/></svg>`,
        { headers: { "content-type": "image/svg+xml" } },
      );
    });
  }

  logos.set(organizationA, firstURL);
  await api.workspaces.register("test-key-a");
  const first = await loadWorkspaceImages(await api.openWorkspace());
  assert.ok(first.logo);
  logos.set(organizationA, signedAgain);
  assert.equal((await loadWorkspaceImages(await api.openWorkspace())).logo, first.logo);
  assert.deepEqual(uploads, [firstURL]);

  logos.set(organizationA, replacement);
  const updated = await loadWorkspaceImages(await api.openWorkspace());
  assert.ok(updated.logo);
  assert.notEqual(updated.logo, first.logo);
  assert.deepEqual(uploads, [firstURL, replacement]);

  intercept.beforeResponse = async ({ query }) => {
    if (query.includes("query WorkspaceLogo")) return Response.json({}, { status: 503 });
  };
  assert.equal((await loadWorkspaceImages(await api.openWorkspace())).logo, updated.logo);
  intercept.beforeResponse = async () => {};
  logos.delete(organizationA);
  const removed = await loadWorkspaceImages(await api.openWorkspace());
  assert.equal(removed.logo, undefined);
  assert.equal(removed.fallback, first.fallback);
  assert.equal((await api.workspaces.snapshot()).entries[0].logoUrl, null);
});

test("Issue mentions keep their workspace icon and display status for single and combined searches", async (t) => {
  const { api, intercept, runtime } = fixture(t);
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const load = runtime({ "../helpers/mentionIcons": { getIssueMentionIcon: () => "status-icon" } });
  const search = load<typeof import("../src/tools/search-issue-mentions.ts")>("tools/search-issue-mentions").default;
  intercept.beforeResponse = async ({ key, query }) => {
    if (!query.includes("searchIssues(")) return;
    const a = key === "test-key-a";
    const issue = {
      id: a ? issueA : issueB,
      identifier: "ENG-1",
      title: "Shared title",
      state: { name: a ? "Todo" : "Done" },
    };
    return Response.json({ data: { searchIssues: { nodes: [issue], pageInfo: { hasNextPage: false } } } });
  };

  const [a, b] = await search({ query: "ENG-1" });
  assert.ok(a.icon.includes(alpha.connectionId));
  assert.ok(b.icon.includes(beta.connectionId));
  assert.deepEqual([a.description, b.description], ["ENG-1 • Todo • Alpha", "ENG-1 • Done • Beta"]);
  const [single] = await search({ query: "ENG-1", workspaceId: alpha.id });
  assert.equal(single.description, "ENG-1 • Todo");
  assert.equal(single.icon, a.icon);
  assert.equal(single.uri, a.uri);
});

test("vector logos are sized before clipping for renderers that use the embedded SVG's own dimensions", async (t) => {
  const { api, images, load, logos } = fixture(t);
  const { loadWorkspaceLogo } = load<typeof import("../src/workspaces/workspaceLogo.ts")>("workspaces/workspaceLogo");
  const alpha = await api.workspaces.register("test-key-a");
  const logoUrl = "https://logos.example/alpha.svg";
  logos.set(alpha.id, logoUrl);
  images.set(logoUrl, () => new Response(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><rect width="64" height="32"/></svg>',
    { headers: { "content-type": "image/svg+xml" } },
  ));
  const logo = await loadWorkspaceLogo(await api.connectWorkspace(alpha));
  const rounded = readFileSync(new URL(logo!), "utf8");
  const embedded = rounded.match(/data:image\/svg\+xml;base64,([^"]+)/)?.[1];
  const vector = Buffer.from(embedded ?? "", "base64").toString("utf8");
  assert.match(vector, /width="96" height="96" viewBox="0 0 64 32" preserveAspectRatio="xMidYMid slice"/);
  assert.ok(vector.includes('<rect width="64" height="32"/>'));
});

test("missing and unreadable logos use rounded local icons with workspace initials and stable colors", async (t) => {
  const { api, images, load, logos } = fixture(t);
  const { loadWorkspaceImages } = load<typeof import("../src/workspaces/workspaceLogo.ts")>("workspaces/workspaceLogo");
  const alpha = { ...(await api.workspaces.register("test-key-a")), name: "Nudge" };
  const beta = { ...(await api.workspaces.register("test-key-b")), name: "z_.Floating Dots" };
  const betaLogo = "https://logos.example/broken.png";
  logos.set(beta.id, betaLogo);
  images.set(betaLogo, () => new Response("Broken image", { headers: { "content-type": "image/png" } }));
  const a = await api.connectWorkspace(alpha);
  const b = await api.connectWorkspace(beta);
  const [alphaImages, betaImages] = await Promise.all([loadWorkspaceImages(a), loadWorkspaceImages(b)]);
  assert.equal(alphaImages.logo, undefined);
  assert.equal(betaImages.logo, undefined);
  assert.ok(alphaImages.fallback?.startsWith("file:"));
  assert.ok(betaImages.fallback?.startsWith("file:"));
  assert.notEqual(alphaImages.fallback, betaImages.fallback);
  const alphaSvg = readFileSync(new URL(alphaImages.fallback!), "utf8");
  const betaSvg = readFileSync(new URL(betaImages.fallback!), "utf8");
  assert.match(alphaSvg, /<text [^>]*>NU<\/text>/);
  assert.match(betaSvg, /<text [^>]*>ZD<\/text>/);
  const color = (svg: string) => svg.match(/<rect [^>]*rx="[1-9]\d*"[^>]*fill="(#[\da-f]{6})"/i)?.[1];
  assert.ok(color(alphaSvg));
  assert.ok(color(betaSvg));
  assert.notEqual(color(alphaSvg), color(betaSvg));
  assert.equal((await loadWorkspaceImages(a)).fallback, alphaImages.fallback);
  await api.workspaces.disconnect(beta);
  assert.equal((await loadWorkspaceImages(a)).fallback, alphaImages.fallback);
  assert.equal(existsSync(new URL(betaImages.fallback!)), false);
});

test("Manage Linear Workspaces moves the selected row and keeps Add Workspace last", async (t) => {
  const { api, runtime } = fixture(t);
  await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  let refreshed = false;
  let popped = false;
  let selected: string | undefined;
  type Element = { type: unknown; props: Record<string, unknown> };
  const jsx = (type: unknown, props: Element["props"]): Element => ({ type, props });
  const ui = runtime({
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: { useState: () => [selected, (id: string) => { selected = id; }] },
    "@raycast/utils": {},
    "@raycast/api": {
      Action: { Push: "Push", Style: {}, CopyToClipboard: "CopyToClipboard" },
      ActionPanel: "ActionPanel",
      List: { Item: "Item", EmptyView: "EmptyView" },
      Icon: {},
      useNavigation: () => ({ pop: () => { popped = true; } }),
    },
  });
  const { WorkspaceKeyForm, WorkspaceList } =
    ui<typeof import("../src/components/WorkspaceManager.tsx")>("components/WorkspaceManager.tsx");
  const render = async () => WorkspaceList({
    snapshot: await api.workspaces.snapshot(),
    onPick: () => {},
    onChange: () => { refreshed = true; },
    useAll: () => {},
    onMove: (workspace, direction) => api.workspaces.move(workspace, direction),
  }) as unknown as Element;
  const itemRows = (view: Element) => (view.props.children as Array<Element | Element[]>).flat().filter((child) => child?.type === "Item");
  const view = await render();
  assert.equal(view.props.navigationTitle, "Manage Linear Workspaces");
  const rows = itemRows(view);
  assert.deepEqual(rows.map(({ props }) => props.title), ["All Workspaces", "Alpha", "Beta", "Add Workspace"]);
  const betaActions = (rows[2].props.actions as Element).props.children as (Element | null | false)[];
  const moveUp = betaActions.find((action) => action && action.props.title === "Move Workspace Higher");
  assert.ok(moveUp);
  assert.ok(!betaActions.some((action) => action && action.props.title === "Move Workspace Lower"));
  await (moveUp.props.onAction as () => Promise<void>)();
  const moved = await render();
  assert.equal(moved.props.selectedItemId, beta.connectionId);
  assert.deepEqual(itemRows(moved).map(({ props }) => props.title), ["All Workspaces", "Beta", "Alpha", "Add Workspace"]);
  const { children } = (rows.at(-1)!.props.actions as Element).props;
  const push = children as Element;
  assert.equal(push.type, "Push");
  const target = push.props.target as Element;
  assert.equal(target.type, WorkspaceKeyForm);
  (target.props.onSaved as () => void)();
  assert.equal(refreshed, true);
  assert.equal(popped, true);
});

test("Search Issues remembers all-workspace layout separately from its workspace filter", async (t) => {
  const { api, runtime } = fixture(t);
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const read = { entries: [beta, alpha], scope: "all", setScope: (scope: string) => { read.scope = scope; } };
  let layout = "grouped";
  type Element = { type: string | ((props: Element["props"]) => Element); props: Record<string, unknown> };
  const jsx = (type: Element["type"], props: Element["props"]): Element => ({ type, props });
  function render(element: Element) {
    assert.equal(typeof element.type, "function");
    return (element.type as (props: Element["props"]) => Element)(element.props);
  }
  const ui = runtime({
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: { useContext: () => read, useState: () => ["ENG-1", () => {}] },
    "@raycast/api": { getPreferenceValues: () => ({}), List: { Dropdown: { Section: "Section", Item: "Item" } } },
    "@raycast/utils": { useCachedState: () => [layout, (value: string) => { layout = value; }] },
    "./components/WorkspaceContext": { useWorkspace: () => ({ workspace: alpha }), WorkspaceReadContext: {} },
    "./components/WorkspaceReadView": { WorkspaceReadView: "WorkspaceReadView" },
    "./components/WorkspaceQueryList": { WorkspaceQueryList: "WorkspaceQueryList" },
    "./components/CombinedWorkspaceIssues": { CombinedWorkspaceIssues: "CombinedWorkspaceIssues" },
    "./components/WorkspaceIssueRows": {},
    "./components/IssueListItem": {},
    "./hooks/useMe": { default: () => ({}), __esModule: true },
    "./hooks/usePriorities": { default: () => ({}), __esModule: true },
    "./hooks/useSearchIssues": { default: () => ({ data: [] }), __esModule: true },
  });
  const { default: Command } = ui<{ default: () => Element }>("search-issues");
  function allResults() {
    const multiple = Command().props.multiple as (workspaces: typeof read.entries) => Element;
    return render(multiple(read.entries));
  }
  const dropdown = (view: Element) => render(view.props.searchBarAccessory as Element).props;

  const grouped = allResults();
  assert.equal(grouped.type, "WorkspaceQueryList");
  const menu = dropdown(grouped);
  const [all, individual] = menu.children as Element[];
  assert.deepEqual((all.props.children as Element[]).map(({ props }) => props.title), ["Grouped by Workspace", "Updated Recently", "Created Recently"]);
  assert.deepEqual((individual.props.children as Element[]).map(({ props }) => props.value), [beta.connectionId, alpha.connectionId]);
  const choose = menu.onChange as (value: string) => void;
  choose("createdAt");
  const combined = allResults();
  assert.equal(combined.type, "CombinedWorkspaceIssues");
  assert.equal(combined.props.orderBy, "createdAt");
  assert.notEqual((combined.props.query as { key: string }).key, (grouped.props.query as { key: string }).key);
  assert.equal(combined.props.searchText, "ENG-1");
  choose(alpha.connectionId);
  const single = render(Command().props.single as Element);
  assert.equal(dropdown(single).value, alpha.connectionId);
  assert.equal(layout, "createdAt");
  choose("updatedAt");
  assert.equal(read.scope, "all");
  assert.equal(allResults().props.orderBy, "updatedAt");
  read.entries = [alpha];
  assert.equal(render(single.props.searchBarAccessory as Element), null);
});

type SearchPage = { data: { id: string; updatedAt: Date }[]; cursor?: string };

async function combinedSearchFixture(
  t: TestContext,
  pageFor: (workspaceId: string, cursor?: string) => SearchPage | Promise<SearchPage>,
) {
  const { api, runtime } = fixture(t);
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  type Element = { props: Record<string, unknown> };
  const jsx = (_type: unknown, props: Element["props"]): Element => ({ props });
  const memoSlots: unknown[] = [];
  let hook = 0;
  let started = false;
  const ui = runtime({
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: {
      useReducer: () => [0, () => {}],
      useMemo: (fn: () => unknown) => (memoSlots[hook++] ??= fn()),
      useEffect: (fn: () => unknown) => { if (!started) { started = true; fn(); } },
    },
    "@raycast/api": {
      ActionPanel: "ActionPanel",
      List: { Item: "Item", Section: "Section", EmptyView: "EmptyView" },
      Cache: class { get() {} set() {} },
    },
    "@raycast/utils": {},
    "./WorkspaceContext": {},
    "./WorkspaceReadView": {},
    "./IssueListItem": {},
    "../workspaces/actions": {},
    "../workspaces/connection": api,
  });
  const { CombinedWorkspaceIssues } = ui<{
    CombinedWorkspaceIssues: (props: Record<string, unknown>) => Element;
  }>("components/CombinedWorkspaceIssues");
  const { appendPageById } = ui<typeof import("../src/workspaces/workspacePages.ts")>("workspaces/workspacePages");
  const requests: [string, string | undefined][] = [];
  const query = {
    key: "combined",
    workspaces: [alpha, beta],
    append: appendPageById,
    async load({ workspace }: { workspace: typeof alpha }, cursor?: string) {
      requests.push([workspace.id, cursor]);
      return pageFor(workspace.id, cursor);
    },
  };
  function render() {
    hook = 0;
    const view = CombinedWorkspaceIssues({ query, orderBy: "updatedAt" });
    const [, issueSection, errorSections] = view.props.children as [Element, Element, (Element | undefined)[]];
    const rows = (issueSection.props.children as Element[]).map(({ props }) => props as {
      issue: { id: string };
      mutate: (request: Promise<unknown>) => Promise<unknown>;
    });
    const pagination = view.props.pagination as { hasMore: boolean; onLoadMore: () => void };
    return { rows, pagination, errors: errorSections.filter((section) => section !== undefined) };
  }
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
  render();
  await settle();
  return {
    render,
    settle,
    requests,
    ids: () => render().rows.map(({ issue }) => issue.id),
    async more() {
      const { pagination } = render();
      assert.ok(pagination.hasMore);
      pagination.onLoadMore();
      await settle();
    },
  };
}

function searchIssue(id: string, day: number) {
  return { id, updatedAt: new Date(Date.UTC(2026, 11, day)) };
}

test("retrying an edited workspace keeps the visible issues from other workspaces", async (t) => {
  let unavailable = false;
  const list = await combinedSearchFixture(t, (workspace, cursor) => {
    if (workspace === organizationB) return { data: [searchIssue("B-1", 11), searchIssue("B-2", 8)] };
    if (!cursor) return { data: [searchIssue("A-1", 12), searchIssue("A-2", 10)], cursor: "alpha-next" };
    if (unavailable) throw new Error("Temporary failure reading the next page");
    if (cursor === "alpha-next") return { data: [searchIssue("A-3", 9)], cursor: "alpha-last" };
    return { data: [searchIssue("A-4", 7)] };
  });
  await list.more();
  assert.deepEqual(list.ids(), ["A-1", "B-1", "A-2", "A-3"]);
  unavailable = true;
  await list.render().rows[0].mutate(Promise.resolve());
  const [failure] = list.render().errors;
  assert.ok(failure);
  const visible = list.ids();
  assert.ok(visible.includes("B-2"));
  const retry = (failure.props.children as { props: { retry: () => void } }).props.retry;
  unavailable = false;
  const beforeRetry = list.requests.length;
  retry();
  assert.deepEqual(list.ids(), visible);
  await list.settle();
  assert.deepEqual(list.ids(), [...visible, "A-4"]);
  assert.deepEqual(list.requests.slice(beforeRetry), [
    [organizationA, undefined], [organizationA, "alpha-next"], [organizationA, "alpha-last"],
  ]);
});

test("an edit refresh keeps issues that appear while another workspace is loading a page", async (t) => {
  const betaFirst = Promise.withResolvers<SearchPage>();
  const betaNext = Promise.withResolvers<SearchPage>();
  const loadingEditPage = Promise.withResolvers<void>();
  const finishEditPage = Promise.withResolvers<void>();
  let edited = false;
  const list = await combinedSearchFixture(t, async (workspace, cursor) => {
    if (workspace === organizationB) return cursor ? betaNext.promise : betaFirst.promise;
    if (!cursor) return { data: [searchIssue("A-1", edited ? 16 : 15), searchIssue("A-2", 13)], cursor: "alpha-second" };
    if (cursor === "alpha-second") {
      if (edited) {
        loadingEditPage.resolve();
        await finishEditPage.promise;
      }
      return { data: [searchIssue("A-3", 12), searchIssue("A-4", 11)], cursor: "alpha-third" };
    }
    return { data: [searchIssue("A-5", 10), searchIssue("A-6", 8)], cursor: "alpha-fourth" };
  });
  await list.more();
  await list.more();
  betaFirst.resolve({ data: [searchIssue("B-1", 14), searchIssue("B-2", 12)], cursor: "beta-next" });
  await list.settle();
  await list.more();
  edited = true;
  const update = list.render().rows[0].mutate(Promise.resolve());
  try {
    await Promise.race([loadingEditPage.promise, update]);
    betaNext.resolve({ data: [searchIssue("B-3", 9), searchIssue("B-4", 6)] });
    await list.settle();
    assert.ok(list.ids().includes("B-3"));
  } finally {
    finishEditPage.resolve();
    await update;
  }
  assert.ok(list.ids().includes("B-3"));
  assert.ok(list.ids().includes("A-6"));
});

test("combined issue rows recover failed metadata on a new search and keep their write destinations", async (t) => {
  const { api, calls, intercept, runtime } = fixture(t);
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  let betaPrioritiesAvailable = false;
  intercept.beforeResponse = async ({ key, query }) => {
    if (query.includes("issuePriorityValues")) {
      if (key === "test-key-b" && !betaPrioritiesAvailable) {
        return Response.json({ errors: [{ message: "Temporary outage" }] }, { status: 503 });
      }
      return Response.json({ data: { issuePriorityValues: [{ priority: 1, label: key }] } });
    }
  };
  const makeIssue = (id: string, day: number) => ({
    id, identifier: "ENG-1", title: "Same issue title", createdAt: new Date(Date.UTC(2026, 11, day)),
  });
  const rows = [
    { workspace: alpha, data: [makeIssue(issueA, 10), makeIssue("older-alpha", 8)], revision: 1, loading: false },
    { workspace: beta, data: [makeIssue(issueB, 9)], revision: 1, loading: false },
  ];
  type Element = { type: unknown; props: Record<string, unknown> };
  const jsx = (type: unknown, props: Element["props"]): Element => ({ type, props });
  type Session = import("../src/workspaces/connection.ts").WorkspaceSession;
  let requests: Promise<unknown>[] = [];
  let results: unknown[] | undefined;
  let hookIndex = 0;
  let workspaceLoads: unknown;
  const ui = runtime({
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: { useMemo: (fn: () => unknown) => (workspaceLoads ??= fn()), useEffect: () => {} },
    "@raycast/api": { List: { Item: "Item", Section: "Section", EmptyView: "EmptyView" }, ActionPanel: "ActionPanel" },
    "@raycast/utils": {
      usePromise(fn: (...args: unknown[]) => Promise<unknown>, args: unknown[]) {
        if (results) return { data: results[hookIndex++] };
        requests.push(fn(...args));
        return {};
      },
    },
    "./WorkspaceQueryList": {
      useWorkspacePages: () => ({ rows, mutateFor: (workspace: typeof alpha) => workspace.connectionId }),
    },
    "./WorkspaceContext": { WorkspaceProvider: "WorkspaceProvider", SwitchWorkspaceAction: "SwitchWorkspaceAction" },
    "./IssueListItem": { default: "IssueListItem", __esModule: true },
    "../workspaces/connection": api,
  });
  const { CombinedWorkspaceIssues } = ui<{ CombinedWorkspaceIssues: (props: Record<string, unknown>) => Element }>("components/CombinedWorkspaceIssues");
  async function renderQuery(key: string) {
    const children = CombinedWorkspaceIssues({ query: { key }, orderBy: "createdAt" }).props.children as Element[];
    const issues = children[1].props.children as Element[];
    const render = (row: Element) => (row.type as (props: Element["props"]) => Element | null)(row.props);
    requests = [];
    results = undefined;
    issues.forEach(render);
    results = await Promise.all(requests);
    hookIndex = 0;
    return issues.map((row) => render(row)!);
  }
  const rendered = await renderQuery("initial query");
  const sessions = rendered.map(({ props }) => props.session as Session);
  assert.deepEqual(sessions.map(({ workspace }) => workspace.id), [alpha.id, beta.id, alpha.id]);
  assert.equal(sessions[0], sessions[2]);
  const metadataCalls = calls.filter(({ query }) => query.includes("issuePriorityValues"));
  assert.deepEqual(metadataCalls.map(({ key }) => key).sort(), ["test-key-a", "test-key-b"]);
  assert.equal((rendered[1].props.children as Element).props.priorities, undefined);
  betaPrioritiesAvailable = true;
  const beforeRecovery = calls.length;
  const recovered = await renderQuery("new query");
  const priorities = (recovered[1].props.children as Element).props.priorities as
    { priority: number; label: string }[] | undefined;
  assert.deepEqual(priorities?.map(({ priority, label }) => [priority, label]), [[1, "test-key-b"]]);
  assert.equal(calls.slice(beforeRecovery).length, 1);
  assert.equal(calls.at(-1)?.key, "test-key-b");
  assert.deepEqual(rendered.map(({ props }) => (props.children as Element).props.mutateList), [alpha.connectionId, beta.connectionId, alpha.connectionId]);
  await api.workspaces.select(alpha);
  await sessions[1].linearClient.updateIssue(issueB, { title: "Updated Beta" });
  assert.equal(calls.at(-1)?.key, "test-key-b");
});

test("issue rows and detail render their own logo or fallback and preserve titles and status", async (t) => {
  const { api, load, runtime } = fixture(t);
  const artwork = load<typeof import("../src/workspaces/workspaceLogo.ts")>("workspaces/workspaceLogo");
  const alpha = await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  const logo = "file:///workspace/alpha.png";
  const { fallback } = await artwork.loadWorkspaceImages(await api.connectWorkspace(beta));
  assert.ok(fallback);
  type Element = { type: string | symbol; props: Record<string, unknown> };
  type Context = { Provider: symbol; value: unknown };
  const contexts = new Map<Element["type"], Context>();
  let imageResult: { version: string; images: { logo?: string; fallback?: string } };
  const element = (type: Element["type"], props: Element["props"]): Element => ({ type, props });
  const issueActions = { default: "IssueActions", __esModule: true };
  const ui = runtime({
    "react/jsx-runtime": { jsx: element, jsxs: element },
    react: {
      createContext(value: unknown) {
        const context = { Provider: Symbol(), value };
        contexts.set(context.Provider, context);
        return context;
      },
      useContext: (context: Context) => context.value,
    },
    "@raycast/utils": { usePromise: () => ({ data: imageResult }) },
    "@raycast/api": {
      getPreferenceValues: () => ({}),
      ActionPanel: "ActionPanel",
      List: { Item: "List.Item" },
      Detail: { Metadata: Object.assign(() => {}, { Label: "Label", Separator: "Separator" }) },
      Color: { SecondaryText: "secondary" },
      Icon: { Building: "building" },
    },
    "../workspaces/actions": {},
    "../workspaces/workspaceLogo": artwork,
    "./IssueActions": issueActions,
    "./OpenInLinear": { default: "OpenInLinear", __esModule: true },
    "../hooks/useIssueDetail": { default: (issue: unknown) => ({ issue }), __esModule: true },
    "../helpers/dates": {},
    "../helpers/estimates": { EstimateType: { notUsed: "notUsed" } },
    "../helpers/states": { getStatusIcon: () => "status-icon" },
    "../helpers/priorities": { priorityIcons: { 1: "priority-icon" } },
    "../helpers/projects": { getProjectIcon: () => undefined },
    "../helpers/users": { getUserIcon: () => "user-icon" },
  });
  type Issue = import("../src/api/getIssues.ts").IssueResult;
  type Props = { issue: Issue; showWorkspaceName?: boolean; orderBy?: "createdAt" | "updatedAt" };
  const { default: row } = ui<{ default: (props: Props) => Element }>("components/IssueListItem.tsx");
  const { default: detail } = ui<{ default: (props: Props) => Element }>("components/IssueDetail.tsx");
  const { WorkspaceProvider } =
    ui<typeof import("../src/components/WorkspaceContext.tsx")>("components/WorkspaceContext.tsx");

  async function renderWorkspace(workspace: typeof alpha, images: typeof imageResult.images) {
    imageResult = { version: workspace.credentialVersion, images };
    const session = await api.connectWorkspace(workspace);
    const view = WorkspaceProvider({ session, children: null }) as unknown as Element;
    const image = view.props.children as Element;
    for (const provider of [view, image]) contexts.get(provider.type)!.value = provider.props.value;
  }

  const issue: Issue = {
    id: issueA,
    title: "Same issue title",
    identifier: "ENG-1",
    number: 1,
    url: "https://linear.app/alpha/issue/ENG-1",
    branchName: "eng-1-same-issue-title",
    state: { id: "state-alpha", name: "In Progress", type: "started", color: "#0066ff" },
    priority: 1,
    priorityLabel: "Urgent",
    updatedAt: new Date("2026-12-01"),
    createdAt: new Date("2026-11-12"),
    labels: { nodes: [] },
    team: { id: teamA, issueEstimationType: "notUsed", issueEstimationAllowZero: false, issueEstimationExtended: false },
  };
  await renderWorkspace(alpha, { logo });
  const alphaRow = row({ issue }).props;
  const alphaDetail = detail({ issue }).props;
  assert.equal(alphaRow.title, issue.title);
  assert.deepEqual(alphaRow.icon, { value: { source: logo, fallback: "building" }, tooltip: "Alpha" });
  assert.ok((alphaRow.accessories as { icon?: string }[]).some(({ icon }) => icon === "status-icon"));
  assert.equal(alphaDetail.markdown, `# ![Alpha](${logo}?raycast-width=24&raycast-height=24) Same issue title`);
  await renderWorkspace(beta, { fallback });
  const betaIssue = { ...issue, id: issueB };
  const betaRow = row({ issue: betaIssue }).props;
  assert.notEqual(betaRow.id, alphaRow.id);
  assert.equal(betaRow.title, alphaRow.title);
  assert.deepEqual(betaRow.icon, { value: { source: fallback, fallback: "building" }, tooltip: "Beta" });
  const combined = row({ issue: betaIssue, showWorkspaceName: true, orderBy: "createdAt" }).props;
  assert.equal(combined.id, betaRow.id);
  assert.equal(combined.subtitle, "ENG-1 • Beta");
  assert.ok((combined.accessories as { date?: Date }[]).some(({ date }) => date?.getTime() === issue.createdAt.getTime()));
  assert.equal(
    detail({ issue: betaIssue }).props.markdown,
    `# ![Beta](${fallback}?raycast-width=24&raycast-height=24) Same issue title`,
  );
  await api.workspaces.disconnect(beta);
  assert.equal((await api.workspaces.snapshot()).entries.length, 1);
  await renderWorkspace(alpha, { logo });
  assert.deepEqual(row({ issue }).props.icon, alphaRow.icon);
});

test("legacy drafts recover only from a verified team or require an explicit workspace and new relations", async (t) => {
  const { api, load } = fixture(t);
  const { recoverLegacyDraft } = load<typeof import("../src/workspaces/drafts.ts")>("workspaces/drafts");
  await api.workspaces.register("test-key-a");
  const beta = await api.workspaces.register("test-key-b");
  await api.workspaces.select(beta);
  const values = { title: "Draft", description: "Details", teamId: teamA, stateId: "alpha-state", assigneeId: "alpha-user" };
  const verified = await recoverLegacyDraft("issue", values);
  assert.equal(verified.workspace?.id, organizationA);
  assert.deepEqual(verified.values, values);
  const unknown = await recoverLegacyDraft("issue", { ...values, teamId: "ENG" });
  assert.equal(unknown.workspace, undefined);
  assert.deepEqual(unknown.values, { title: "Draft", description: "Details" });
});
