import {
  GraphQLClientError,
  LinearClient,
  LinearError,
  LinearErrorType,
  LinearGraphQLClient,
  parseLinearError,
} from "@linear/sdk";

type GraphQLFailure = {
  message?: string;
  extensions?: { code?: string; type?: string; userPresentableMessage?: string; userError?: boolean };
  path?: string[];
};
type GraphQLResult<Data> = { data?: Data; errors?: GraphQLFailure[] };

type RequestGuard = {
  beforeRequest: () => Promise<void>;
  afterRead: () => Promise<void>;
  invalidKey: () => Promise<Error>;
};

export function createLinearClients(apiKey: string, extensionName: string, guard?: RequestGuard, signal?: AbortSignal) {
  const linearClient = new LinearClient({
    apiKey,
    headers: {
      "public-file-urls-expire-in": "60",
      "linear-raycast-extension-name": extensionName,
    },
  });
  const graphQLClient = linearClient.client;
  // Keep SDK headers and handle JSON content types with a charset.
  const transport = graphQLClient as unknown as { url: string; options: RequestInit };
  graphQLClient.rawRequest = (async <Data, Variables extends Record<string, unknown>>(
    query: string,
    variables?: Variables,
    requestHeaders?: RequestInit["headers"],
  ) => {
    signal?.throwIfAborted();
    await guard?.beforeRequest();
    const headers = new Headers(transport.options.headers);
    new Headers(requestHeaders).forEach((value, key) => headers.set(key, value));
    headers.set("Content-Type", "application/json");
    headers.set("Authorization", apiKey);

    let response: Response;
    let result: string | GraphQLResult<Data>;
    try {
      const timeout = AbortSignal.timeout(20_000);
      response = await fetch(transport.url, {
        ...transport.options,
        method: "POST",
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: Object.fromEntries(headers.entries()),
        body: JSON.stringify({ query, variables }),
      });
      result = response.headers.get("Content-Type")?.startsWith("application/json")
        ? ((await response.json()) as GraphQLResult<Data>)
        : await response.text();
    } catch {
      signal?.throwIfAborted();
      throw new LinearError(
        { message: "Could not read the response from Linear." },
        undefined,
        LinearErrorType.NetworkError,
      );
    }

    if (typeof result !== "string" && response.ok && !result?.errors?.length && result?.data) {
      if (!/^\s*mutation\b/i.test(query)) await guard?.afterRead();
      return { ...result, headers: response.headers, status: response.status };
    }

    const errors = typeof result === "string" ? undefined : result?.errors;
    const matchesExtension = (pattern: RegExp) =>
      errors?.some(({ extensions }) =>
        [extensions?.code, extensions?.type].some((value) => value && pattern.test(value)),
      );
    const permissionError = matchesExtension(/^(forbidden|permission_denied|insufficient_scope)$/i);
    const authError = matchesExtension(/^(authentication error|unauthenticated|invalid_api_key)$/i);
    if (!permissionError && (authError || response.status === 401)) {
      if (guard) throw await guard.invalidKey();
      throw new LinearError(
        { message: "Linear rejected the API key." },
        undefined,
        LinearErrorType.AuthenticationError,
      );
    }
    const redact = (message?: string) => message?.replaceAll(apiKey, "[redacted]");
    if (permissionError || response.status === 403) {
      const message = redact(errors?.[0]?.extensions?.userPresentableMessage ?? errors?.[0]?.message);
      throw new LinearError(
        {
          message: message
            ? "This API key lacks permission for the Linear operation. " + message
            : "This API key lacks permission for the Linear operation.",
        },
        undefined,
        LinearErrorType.Forbidden,
      );
    }
    const detail =
      typeof result === "string"
        ? { error: redact(result) }
        : {
            errors: errors?.map(({ message, extensions, path }) => ({
              message: redact(message),
              path,
              extensions: {
                type: extensions?.type,
                userError: extensions?.userError,
                userPresentableMessage: redact(extensions?.userPresentableMessage),
              },
            })),
          };
    const failure = { ...detail, status: response.status, headers: response.headers };
    throw parseLinearError(
      new GraphQLClientError(failure as ConstructorParameters<typeof GraphQLClientError>[0], { query }),
    );
  }) as LinearGraphQLClient["rawRequest"];

  graphQLClient.request = async <Data, Variables extends Record<string, unknown>>(
    query: string,
    variables?: Variables,
    requestHeaders?: RequestInit["headers"],
  ) => {
    const { data } = await graphQLClient.rawRequest<Data, Variables>(query, variables, requestHeaders);
    return data as Data;
  };
  return { linearClient, graphQLClient };
}

export type LinearClients = ReturnType<typeof createLinearClients>;
