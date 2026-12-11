export async function loadProxyRows<T>(
  proxyUrl: string,
  table: string,
  query: string,
  fetcher: typeof fetch = fetch,
): Promise<T[]> {
  const url = new URL(proxyUrl);
  // Keep one canonical cache key: discard accidental base query/hash and sort PostgREST keys.
  const canonicalQuery = new URLSearchParams(query);
  canonicalQuery.sort();
  url.search = "";
  url.hash = "";
  url.searchParams.set("t", table);
  url.searchParams.set("q", canonicalQuery.toString());
  url.searchParams.sort();
  const response = await fetcher(url.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`proxy_${table}_${response.status}`);
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error(`proxy_${table}_invalid_response`);
  return data as T[];
}
