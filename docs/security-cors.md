# Edge Function CORS policy

The tracked Supabase Edge Functions use an exact-origin allowlist through
`supabase/functions/_shared/cors.ts`.

Default browser origins:
- `https://rovlab.app`
- `https://www.rovlab.app`
- `https://rovlab.vercel.app` (legacy domain)
- `http://localhost:5173`
- `http://127.0.0.1:5173`

For a Vercel preview or another controlled environment, configure the optional
Supabase Edge Function secret `CORS_ALLOWED_ORIGINS` as a comma-separated list
of exact origins, including scheme and port where applicable. Do not use
wildcards, paths, or trailing slashes.

The wrapper:
- returns a 204 preflight response;
- restricts each endpoint to its declared HTTP methods;
- echoes only an exact allowlisted origin;
- sets `Vary: Origin` and a bounded preflight cache lifetime;
- leaves authentication and authorization inside each endpoint unchanged.

CORS is not an authentication mechanism. Every endpoint must continue to
validate the caller's JWT, role, ownership, and quota as appropriate.

## Scope limitation

The deployed legacy function `make-server-b2992ca8` is present in the Supabase
project but its source is not tracked under `supabase/functions/` in this
repository. It is intentionally not modified by this PR. Bring its source
under version control and audit it before changing its CORS behavior.

## Vercel metadata routes

The share and hero metadata routes now fetch the HTML template from the fixed
`SITE` origin (`https://rovlab.app`) rather than deriving an upstream URL
from the incoming request origin/Host header. This removes a potential
host-controlled server-side request forgery path. The metadata handlers accept
GET/HEAD only; share-image generation accepts GET only.
