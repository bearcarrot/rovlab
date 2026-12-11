export async function loadProxyRows<T>(
  proxyUrl: string,
  table: string,
  query: string,
  fetcher: typeof fetch = fetch,
): Promise<T[]> {
  const url = new URL(proxyUrl);
  url.searchParams.set("t", table);
  url.searchParams.set("q", query);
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
