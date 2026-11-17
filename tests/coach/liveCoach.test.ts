import { test } from "node:test";
import assert from "node:assert/strict";
import { runGeminiLiveCoach } from "../../supabase/functions/ai-coach/liveCoach.ts";

class FakeWebSocket {
  readyState = 1;
  sent: Record<string, unknown>[] = [];
  listeners = new Map<string, ((event: { data?: string; code?: number; reason?: string }) => void)[]>();
  onSend?: (message: Record<string, unknown>) => void;

  addEventListener(type: string, listener: (event: { data?: string; code?: number; reason?: string }) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  emit(type: string, data: Record<string, unknown> = {}) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(type === "message" ? { data: JSON.stringify(data) } : data);
    }
  }

  send(raw: string) {
    const message = JSON.parse(raw) as Record<string, unknown>;
    this.sent.push(message);
    this.onSend?.(message);
  }

  close() {
    this.readyState = 3;
    this.emit("close");
  }
}

const factory = (socket: FakeWebSocket) => (_url: string) => {
  queueMicrotask(() => socket.emit("open"));
  return socket as unknown as WebSocket;
};

test("generic Live adapter returns Thai text from the answer function", async () => {
  const socket = new FakeWebSocket();
  socket.onSend = (message) => {
    if ("setup" in message) {
      const setup = message.setup as Record<string, unknown>;
      assert.deepEqual((setup.generationConfig as Record<string, unknown>).responseModalities, ["AUDIO"]);
      const instruction = (setup.systemInstruction as { parts: { text: string }[] }).parts[0].text;
      assert.match(instruction, /คำถามความรู้ทั่วไปตอบจากความรู้ทั่วไปได้/);
      assert.match(instruction, /ไม่ใช่ข้อมูลยืนยันจากระบบ/);
      queueMicrotask(() => socket.emit("message", { setupComplete: {} }));
    }
    if ("clientContent" in message) {
      queueMicrotask(() => socket.emit("message", {
        toolCall: { functionCalls: [{ id: "call-1", name: "submit_coach_answer", args: { answer: "Omen ควรรักษาระยะและรอจังหวะที่เหมาะสมก่อนเปิดไฟต์" } }] },
      }));
      queueMicrotask(() => socket.emit("message", { serverContent: { turnComplete: true }, usageMetadata: { promptTokenCount: 120 } }));
    }
  };

  const result = await runGeminiLiveCoach({
    apiKey: "test-key",
    model: "gemini-3.8-live",
    prompt: "ช่วยแนะนำวิธีเล่น Omen",
    systemPrompt: "ตอบภาษาไทยและใช้ข้อมูลจริงเท่านั้น",
    webSocketFactory: factory(socket),
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.match(result.text, /รักษาระยะ/);
    assert.equal(result.functionCallCount, 1);
    assert.deepEqual(result.usage, { promptTokenCount: 120 });
  }
  assert.equal(socket.sent.filter((item) => "toolResponse" in item).length, 1);
});

test("generic Live adapter rejects English-only output after one correction", async () => {
  const socket = new FakeWebSocket();
  let turns = 0;
  socket.onSend = (message) => {
    if ("setup" in message) queueMicrotask(() => socket.emit("message", { setupComplete: {} }));
    if ("clientContent" in message) {
      turns++;
      queueMicrotask(() => socket.emit("message", {
        toolCall: { functionCalls: [{ id: "call-" + turns, name: "submit_coach_answer", args: { answer: "Omen should keep distance and wait for the right fight." } }] },
      }));
      queueMicrotask(() => socket.emit("message", { serverContent: { turnComplete: true } }));
    }
  };

  const result = await runGeminiLiveCoach({
    apiKey: "test-key",
    model: "gemini-3.8-live",
    prompt: "How should I play Omen?",
    systemPrompt: "ตอบภาษาไทยและใช้ข้อมูลจริงเท่านั้น",
    webSocketFactory: factory(socket),
  });

  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "live_validation_failed");
  assert.equal(turns, 2);
});

test("generic Live adapter times out so the caller can fall back", async () => {
  const socket = new FakeWebSocket();
  socket.onSend = () => {};
  const result = await runGeminiLiveCoach({
    apiKey: "test-key",
    model: "gemini-3.8-live",
    prompt: "ทดสอบ timeout",
    systemPrompt: "ตอบภาษาไทย",
    timeoutMs: 10,
    webSocketFactory: factory(socket),
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 504);
    assert.equal(result.code, "live_timeout");
  }
});
