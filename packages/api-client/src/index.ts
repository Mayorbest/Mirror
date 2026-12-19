import createClient from "openapi-fetch";
import type { components, paths } from "./schema";

/**
 * Typed client for the Mirror API, generated from packages/api-spec/openapi.yaml.
 *
 *   const api = createMirrorClient(process.env.NEXT_PUBLIC_API_URL!);
 *   const { data, error } = await api.GET("/v1/posts/{id}", { params: { path: { id } } });
 *
 * Cookies are always sent. When the 15-minute access cookie expires, the client
 * refreshes the session once and retries the request, so pages never see that 401.
 */
export function createMirrorClient(baseUrl: string) {
  let refreshing: Promise<boolean> | null = null;

  const refresh = () =>
    (refreshing ??= fetch(`${baseUrl}/v1/auth/refresh`, { method: "POST", credentials: "include" })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      }));

  // A network failure (offline, API down) becomes a normal 503 error response,
  // so pages get { error } instead of a thrown exception.
  const safeFetch = (request: Request) =>
    fetch(request).catch(
      () =>
        new Response(JSON.stringify({ code: "network", message: "Can't reach Mirror right now. Check your connection." }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
    );

  const fetchWithRefresh = async (request: Request): Promise<Response> => {
    const retry = request.clone();
    const response = await safeFetch(request);
    const isAuthCall = new URL(request.url).pathname.startsWith("/v1/auth/");
    if (response.status !== 401 || isAuthCall) return response;
    return (await refresh()) ? safeFetch(retry) : response;
  };

  return createClient<paths>({ baseUrl, credentials: "include", fetch: fetchWithRefresh });
}

export type MirrorClient = ReturnType<typeof createMirrorClient>;
export type Schemas = components["schemas"];
export type { paths, components };
