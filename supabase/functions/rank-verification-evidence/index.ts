import { withCors } from "../_shared/cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { r2Fetch } from "../_shared/r2.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(withCors(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = /^Bearer\s+(\S+)$/i.exec(authHeader)?.[1];
  if (!token) return json({ error: "UNAUTHENTICATED" }, 401);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const accountId = Deno.env.get("R2_ACCOUNT_ID") ?? "";
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID") ?? "";
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY") ?? "";
  const bucket = Deno.env.get("R2_RANK_EVIDENCE_BUCKET") ?? "";
  if (!url || !anon || !service || !accountId || !accessKeyId || !secretAccessKey || !bucket) {
    return json({ error: "NOT_CONFIGURED" }, 503);
  }

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData?.user) return json({ error: "UNAUTHENTICATED" }, 401);

  // Authorize with the caller's JWT, never with service_role or user-editable metadata.
  const { data: allowed, error: adminError } = await userClient.rpc("is_admin");
  if (adminError || allowed !== true) return json({ error: "FORBIDDEN" }, 403);

  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return json({ error: "BAD_REQUEST" }, 400);

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: row, error: rowError } = await admin
    .from("rank_verification_requests")
    .select("evidence_key")
    .eq("id", id)
    .maybeSingle();
  if (rowError || !row?.evidence_key) return json({ error: "NOT_FOUND" }, 404);

  try {
    const response = await r2Fetch({ accountId, accessKeyId, secretAccessKey, bucket }, "GET", row.evidence_key);
    if (!response.ok || !response.body) {
      console.error("rank-verification evidence read failed", response.status);
      return json({ error: "EVIDENCE_UNAVAILABLE" }, 502);
    }
    const upstreamType = response.headers.get("content-type")?.split(";")[0].toLowerCase() ?? "";
    const contentType = ["image/jpeg", "image/png", "image/webp"].includes(upstreamType) ? upstreamType : "application/octet-stream";
    return new Response(response.body, {
      status: 200,
      headers: {
        ...CORS,
        "Content-Type": contentType,
        "Cache-Control": "private, no-store, max-age=0",
        "Pragma": "no-cache",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return json({ error: "EVIDENCE_UNAVAILABLE" }, 502);
  }
}, ["GET"]));
