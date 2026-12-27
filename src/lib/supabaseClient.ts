// A thin Supabase client: the same auth, PostgREST and Edge Function clients that supabase-js builds, without
// Realtime (WebSocket + Phoenix) and Storage, which this app never uses (tests/lib/supabaseClient.test.ts keeps it that
// way). Saves about 27 kB gzip from the first-load bundle. Behaviour mirrors createClient() in
// @supabase/supabase-js 2.117 (SupabaseClient constructor + fetchWithAuth):
//   - same auth storage key (sb-<project ref>-auth-token), so members stay signed in across the switch
//   - same auth defaults (auto refresh, persisted session, session in URL, implicit flow)
//   - REST/RPC: apikey header + Bearer <session token, else the key>
//   - Functions: same, except a new-format key (sb_publishable_/sb_secret_) is never sent as a Bearer token
// Imported by node tests: relative imports only.
import { AuthClient } from "@supabase/auth-js";
import { FunctionsClient } from "@supabase/functions-js";
import { PostgrestClient } from "@supabase/postgrest-js";
import type { SupabaseClient } from "@supabase/supabase-js";

const isNewApiKey = (key: string) => key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");

export function authStorageKey(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
}

export function createThinClient(supabaseUrl: string, supabaseKey: string, options: { fetch?: typeof fetch } = {}): SupabaseClient {
  const base = new URL(supabaseUrl.trim().replace(/\/?$/, "/"));
  const headers = { "X-Client-Info": "supabase-js-thin; runtime=web" };
  const doFetch: typeof fetch = options.fetch ? (...args) => options.fetch!(...args) : (...args) => fetch(...args);

  const auth = new AuthClient({
    url: new URL("auth/v1", base).href,
    headers: { Authorization: `Bearer ${supabaseKey}`, apikey: supabaseKey, ...headers },
    storageKey: authStorageKey(base.href),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    flowType: "implicit",
    fetch: options.fetch,
    hasCustomAuthorizationHeader: false,
  });

  const sessionToken = async (): Promise<string | null> => (await auth.getSession()).data.session?.access_token ?? null;
  const withAuth = (omitKeyAsBearer: boolean): typeof fetch => {
    const keyAsBearer = !(omitKeyAsBearer && isNewApiKey(supabaseKey));
    return async (input, init) => {
      const token = await sessionToken();
      const h = new Headers(init?.headers);
      if (!h.has("apikey")) h.set("apikey", supabaseKey);
      if (!h.has("Authorization")) {
        const bearer = token ?? (keyAsBearer ? supabaseKey : null);
        if (bearer) h.set("Authorization", `Bearer ${bearer}`);
      }
      return doFetch(input, { ...init, headers: h });
    };
  };
  const restFetch = withAuth(false);
  // A stored access token can become invalid after auth/JWT configuration changes even while the
  // refresh token is still valid. Edge Functions return 401 from inside the handler in that case.
  // Refresh once and replay the same request; never loop or retry non-auth failures.
  const functionsFetch: typeof fetch = async (input, init) => {
    const token = await sessionToken();
    const h = new Headers(init?.headers);
    if (!h.has("apikey")) h.set("apikey", supabaseKey);
    if (!h.has("Authorization")) {
      const bearer = token ?? (isNewApiKey(supabaseKey) ? null : supabaseKey);
      if (bearer) h.set("Authorization", `Bearer ${bearer}`);
    }
    const first = await doFetch(input, { ...init, headers: h });
    if (first.status !== 401 || !token) return first;

    // auth-js coordinates concurrent refreshes and persists the rotated token pair.
    const { data, error } = await auth.refreshSession();
    const refreshed = data.session?.access_token;
    if (error || !refreshed || refreshed === token) return first;

    const retryHeaders = new Headers(init?.headers);
    if (!retryHeaders.has("apikey")) retryHeaders.set("apikey", supabaseKey);
    retryHeaders.set("Authorization", `Bearer ${refreshed}`);
    return doFetch(input, { ...init, headers: retryHeaders });
  };
  const rest = new PostgrestClient(new URL("rest/v1", base).href, { headers, schema: "public", fetch: restFetch });
  const functionsUrl = new URL("functions/v1", base).href;

  const client = {
    supabaseUrl,
    supabaseKey,
    auth,
    rest,
    from: (relation: string) => rest.from(relation),
    schema: (schema: string) => rest.schema(schema),
    rpc: (fn: string, args: Record<string, unknown> = {}, opts: { head?: boolean; get?: boolean; count?: "exact" | "planned" | "estimated" } = { head: false, get: false, count: undefined }) =>
      rest.rpc(fn, args, opts),
    get functions() {
      return new FunctionsClient(functionsUrl, { headers, customFetch: functionsFetch });
    },
  };
  // Typed as the full client so call sites keep supabase-js's types; storage/realtime members do not exist at runtime.
  return client as unknown as SupabaseClient;
}
