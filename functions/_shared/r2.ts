// Cloudflare Pages R2 binding adapter. No S3 credentials or secrets are needed at runtime.
export type R2BucketBinding = {
  put(
    key: string,
    value: Uint8Array | ArrayBuffer | ArrayBufferView | ReadableStream<Uint8Array> | string,
    options?: {
      httpMetadata?: { contentType?: string; cacheControl?: string };
      onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string };
    },
  ): Promise<{ etag: string; httpEtag?: string } | null>;
  get(key: string): Promise<{
    body: ReadableStream<Uint8Array>;
    etag: string;
    httpEtag?: string;
    httpMetadata?: { contentType?: string; cacheControl?: string };
  } | null>;
  delete(key: string): Promise<void>;
};

type Config = { bucket: R2BucketBinding };
type Init = { body?: Uint8Array; headers?: Record<string, string> };

// Preserve the Response contract used by the existing, tested upload and snapshot handlers.
export async function r2Fetch(
  cfg: Config,
  method: "GET" | "PUT" | "DELETE",
  key: string,
  init: Init = {},
): Promise<Response> {
  if (method === "GET") {
    const object = await cfg.bucket.get(key);
    if (!object) return new Response(null, { status: 404 });
    const headers = new Headers();
    headers.set("etag", object.httpEtag ?? `"${object.etag}"`);
    if (object.httpMetadata?.contentType) headers.set("content-type", object.httpMetadata.contentType);
    if (object.httpMetadata?.cacheControl) headers.set("cache-control", object.httpMetadata.cacheControl);
    return new Response(object.body, { status: 200, headers });
  }

  if (method === "DELETE") {
    await cfg.bucket.delete(key);
    return new Response(null, { status: 204 });
  }

  const headers = new Headers(init.headers);
  const contentType = headers.get("content-type") ?? undefined;
  const cacheControl = headers.get("cache-control") ?? undefined;
  const ifMatch = headers.get("if-match");
  const ifNoneMatch = headers.get("if-none-match");
  const onlyIf = ifMatch
    ? { etagMatches: ifMatch }
    : ifNoneMatch === "*"
      ? { etagDoesNotMatch: "*" }
      : undefined;
  const object = await cfg.bucket.put(key, init.body ?? new Uint8Array(), {
    httpMetadata: { contentType, cacheControl },
    ...(onlyIf ? { onlyIf } : {}),
  });
  if (!object) return new Response(null, { status: 412 });
  return new Response(null, {
    status: 200,
    headers: { etag: object.httpEtag ?? `"${object.etag}"` },
  });
}
