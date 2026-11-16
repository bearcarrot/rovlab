import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeLiveMessageData } from "../../supabase/functions/ai-coach/liveWebSocket.ts";

test("decodes text, ArrayBuffer, Uint8Array and Blob WebSocket frames", async () => {
  const value = JSON.stringify({ setupComplete: {} });
  const bytes = new TextEncoder().encode(value);
  assert.equal(await decodeLiveMessageData(value), value);
  assert.equal(await decodeLiveMessageData(bytes.buffer), value);
  assert.equal(await decodeLiveMessageData(bytes), value);
  assert.equal(await decodeLiveMessageData(new Blob([value])), value);
});
