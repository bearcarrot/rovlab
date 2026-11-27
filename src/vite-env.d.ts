/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** "1" = ปิด service worker ฉุกเฉิน (unregister ทุกเครื่อง) — src/features/pwa/registerServiceWorker.ts */
  readonly VITE_DISABLE_SW?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
