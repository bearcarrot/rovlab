import { useState } from "react";

const TEST_IMAGE =
  "https://assets.rovlab.app/hero-icons/hero_lanes/1791001546341-IMG_4558.webp";

type Result = {
  image: string;
  fetch: string;
};

function testImageElement(url: string): Promise<string> {
  return new Promise((resolve) => {
    const image = new Image();
    const timeout = window.setTimeout(() => resolve("timeout (10s)"), 10_000);
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      window.clearTimeout(timeout);
      resolve(`loaded (${image.naturalWidth}×${image.naturalHeight})`);
    };
    image.onerror = () => {
      window.clearTimeout(timeout);
      resolve("error event (browser hides the underlying CORS/network reason)");
    };
    image.src = url;
  });
}

async function testFetch(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      mode: "cors",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
      cache: "no-store",
    });
    return `success: status=${response.status}, type=${response.type}, content-type=${response.headers.get("content-type") ?? "unavailable"}`;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "timeout / aborted (10s)";
    return `rejected: ${error instanceof Error ? error.name + ": " + error.message : String(error)} (CORS, CSP connect-src, or network may look identical here)`;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function TierListPiPImageDiagnostic() {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setResult(null);
    const [image, fetchResult] = await Promise.all([
      testImageElement(TEST_IMAGE),
      testFetch(TEST_IMAGE),
    ]);
    setResult({ image, fetch: fetchResult });
    setBusy(false);
  };

  return (
    <section className="rounded-xl border border-amber-500/40 bg-surface p-3 text-sm">
      <div className="font-semibold text-amber-400">PiP image diagnostic (temporary)</div>
      <p className="mt-1 text-xs text-text-muted">
        ทดสอบ URL ตัวอย่างเดียวจากหน้า Preview โดยตรง ไม่เปลี่ยนข้อมูลหรือการทำงานของ PiP
      </p>
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="mt-3 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50"
      >
        {busy ? "กำลังทดสอบ…" : "ทดสอบ CORS / Image"}
      </button>
      {result && (
        <dl className="mt-3 space-y-2 break-words text-xs">
          <div>
            <dt className="font-semibold text-text">Image element</dt>
            <dd className="text-text-muted">{result.image}</dd>
          </div>
          <div>
            <dt className="font-semibold text-text">Fetch (CORS)</dt>
            <dd className="text-text-muted">{result.fetch}</dd>
          </div>
        </dl>
      )}
      <p className="mt-2 break-all text-[10px] text-text-faint">{TEST_IMAGE}</p>
    </section>
  );
}
