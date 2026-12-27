// Security headers for every Pages Function response.
// Static assets receive the same policy from public/_headers. Keep CSP in sync with Vercel until cutover.
const CSP = "default-src 'self'; script-src 'self' 'sha256-eiW4W1xYQ8oxrzOFfdHKt2+8oa7csdNk1IPvHL6K/4M=' 'sha256-5z+1H/JOUpQQ3u+HKs3Qc90MPnLbRLmYkVajlbVlV7s=' 'sha256-zVT1rJv/A/0zd465mpB0RWh0RCtnYhf/9cBnF7bjt14=' 'sha256-R8CuprmoZJ7uFCkd9etx9oNOtIHdDlDr9/Ixb5c38ug=' 'sha256-zza4pIRQ7G0EuRjBroYJjVhZ1cetL3ATuKBcpfammFQ=' 'sha256-62ZjXzG5PXyWmYaXdNK+xEuqoyQvBQtK3UsjXqFykAE=' https://accounts.google.com/gsi/client; script-src-attr 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' 'sha256-R7RERzaWdt8RhbkLJFix8eRMkmPa3hmW14CHspPag2o=' https://mttcdaiwuasnkqlxbeqs.supabase.co wss://mttcdaiwuasnkqlxbeqs.supabase.co https://accounts.google.com/gsi/ https://assets.rovlab.app https://rovlab-seasonal-events.rovlab.workers.dev; frame-src https://accounts.google.com/gsi/ https://www.youtube-nocookie.com https://player.vimeo.com; media-src 'self' blob: https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

export const onRequest = async (context: { next: () => Promise<Response> }): Promise<Response> => {
  const response = await context.next();
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  headers.set("Strict-Transport-Security", "max-age=31536000");
  headers.set("Content-Security-Policy", CSP);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};
