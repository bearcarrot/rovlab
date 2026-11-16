type DraftObject = Record<string, unknown>;

export type LiveDraftResult =
  | { ok: true; model: string; text: string; args: DraftObject; usage: unknown; elapsedMs: number; functionCallCount: number; missingCallRetryUsed: boolean; qualityRetryUsed: boolean }
  | { ok: false; status: number; code: string; error: string; elapsedMs: number; functionCallCount: number; missingCallRetryUsed: boolean; qualityRetryUsed: boolean };

const FUNCTION_NAME = "submit_draft_analysis";
const REQUIRED = ["advantage", "confidence", "verdict_reason", "strengths", "risks", "combos", "counterplay", "game_plan", "data_gaps"] as const;
const ADVANTAGES = new Set(["our_team", "enemy_team", "even", "insufficient_data"]);
const CONFIDENCES = new Set(["high", "medium", "low"]);

const DECLARATION = {
  name: FUNCTION_NAME,
  description: "ส่งผลวิเคราะห์ Draft เป็นภาษาไทยตาม schema โดยใช้เฉพาะข้อมูลที่ได้รับ",
  parameters: {
    type: "OBJECT",
    properties: {
      advantage: { type: "STRING", enum: ["our_team", "enemy_team", "even", "insufficient_data"] },
      confidence: { type: "STRING", enum: ["high", "medium", "low"] },
      verdict_reason: { type: "ARRAY", items: { type: "STRING" } },
      strengths: { type: "ARRAY", items: { type: "STRING" } },
      risks: { type: "ARRAY", items: { type: "STRING" } },
      combos: { type: "ARRAY", items: { type: "STRING" } },
      counterplay: { type: "ARRAY", items: { type: "STRING" } },
      game_plan: {
        type: "OBJECT",
        properties: { early: { type: "STRING" }, mid: { type: "STRING" }, late: { type: "STRING" } },
        required: ["early", "mid", "late"],
      },
      data_gaps: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: [...REQUIRED],
  },
};

const LIVE_RULES = [
  "RESPOND IN THAI ONLY. ทุกคำอธิบายต้องเป็นภาษาไทย อนุญาตชื่อฮีโร่ ชื่อสกิล และศัพท์เกมภาษาอังกฤษตามต้นฉบับเท่านั้น",
  "ใช้เฉพาะฮีโร่และข้อมูลที่อยู่ใน context ห้ามอ้างฮีโร่อื่น ห้ามแต่งสกิล สถิติ หรือ matchup",
  "แยกข้อเท็จจริงจากข้อมูลสกิล ออกจากข้ออนุมานเชิงกลยุทธ์; teamProfile และ reasons เป็น heuristic ไม่ใช่สถิติยืนยัน",
  "หาก stat เป็น null ห้ามอ้าง Tier หรือ Win Rate",
  "เมื่ออธิบายสกิล ให้ใช้ slotLabel และชื่อสกิลที่ให้มาเท่านั้น ห้ามเดาช่องสกิลจากลำดับ",
  "แผน early/mid/late ต้องสัมพันธ์กับ role, lane, phase และสกิลที่มีข้อมูล ห้ามกำหนดงานผิดเลน",
  "คำแนะนำต้องทำตามได้จริงและเชื่อมกับสกิลหรือสถานการณ์ที่ได้รับมา ห้ามฟันธงผลแพ้ชนะ",
  "our_team/mine คือฝ่ายเรา และ enemy_team/enemy คือฝ่ายตรงข้าม ห้ามสลับฝ่าย",
  "strengths และ game_plan ต้องเป็นความสามารถและการกระทำของฝ่ายเราเท่านั้น",
  "combos ต้องประกอบด้วยฮีโร่ฝ่ายเราอย่างน้อย 2 ตัวเท่านั้น หากไม่มี synergy ที่ยืนยันได้ให้ส่ง array ว่าง",
  "counterplay ต้องอธิบายวิธีที่ฝ่ายเรารับมือความสามารถของศัตรู ห้ามเขียนแผนของศัตรูแทน",
  "ห้ามแต่งสกิล สถิติ คูลดาวน์ ระยะเวลา ระยะโจมตี หรือเงื่อนไขที่ไม่มีใน context",
  "ห้ามอ้างระดับความแรงหรือระยะเวลา เช่น สูง/มาก/นาน/รุนแรง/หนัก หากข้อมูลไม่รองรับ; คำว่า ต่อเนื่อง ใช้ได้เมื่อ context รองรับการเกิดซ้ำหรือการโจมตีต่อเนื่องเท่านั้น",
  "หาก advantage เป็น insufficient_data ต้องกำหนด confidence เป็น low และระบุ data_gaps ห้ามบังคับเลือกทีมที่ได้เปรียบ",
  "ห้ามใช้คำบอกระดับความแรงหรือระยะเวลา เช่น สูง มาก นาน รุนแรง หนัก เว้นแต่ context มีข้อมูลยืนยัน",
  "ส่งผลผ่าน submit_draft_analysis เท่านั้น ห้ามตอบเป็นข้อความหรือเสียง; หากระบบขอแก้ไข ให้ส่ง Function Call ที่แก้แล้ว",
].join("\n");

const LIVE_SYSTEM_PROMPT = "คุณเป็นโค้ช RoV (Arena of Valor) วิเคราะห์ Draft จากข้อมูลที่ได้รับเท่านั้น ตอบไทยอย่างเป็นธรรมชาติ กระชับ และเป็นคำแนะนำที่ผู้เล่นนำไปใช้ได้จริง" + String.fromCharCode(10) + LIVE_RULES;

function namesFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  for (const item of value) {
    if (typeof item === "string") names.push(item);
    else if (item && typeof item === "object") {
      const row = item as DraftObject;
      for (const key of ["hero", "name", "name_th", "nameTh"]) {
        if (typeof row[key] === "string") names.push(row[key] as string);
      }
    }
  }
  return [...new Set(names.filter(Boolean))];
}

function teamNames(context: DraftObject, team: "mine" | "enemy"): string[] {
  const direct = namesFrom(context[team] ?? context[team === "mine" ? "our_team" : "enemy_team"]);
  const heroes = Array.isArray(context.heroes) ? context.heroes : [];
  const tagged = namesFrom(heroes.filter((item) => {
    if (!item || typeof item !== "object") return false;
    const tag = String((item as DraftObject).team ?? "");
    return team === "mine" ? ["mine", "our_team"].includes(tag) : ["enemy", "enemy_team"].includes(tag);
  }));
  return [...new Set([...direct, ...tagged])];
}

function containsName(text: string, name: string): boolean {
  if (!name) return false;
  if (/^[\x20-\x7E]+$/.test(name)) {
    const escaped = name.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
    return new RegExp("(?<![A-Za-z0-9])" + escaped + "(?![A-Za-z0-9])", "i").test(text);
  }
  return text.includes(name);
}

export function validateLiveDraftArgs(args: unknown, context: DraftObject): string[] {
  if (!args || typeof args !== "object" || Array.isArray(args)) return ["function_arguments_not_object"];
  const value = args as DraftObject;
  const missing = REQUIRED.filter((key) => !(key in value));
  if (missing.length) return ["missing_fields:" + missing.join(",")];

  const errors: string[] = [];
  if (!ADVANTAGES.has(String(value.advantage))) errors.push("invalid_advantage_enum");
  if (!CONFIDENCES.has(String(value.confidence))) errors.push("invalid_confidence_enum");
  if (value.advantage === "insufficient_data" && value.confidence !== "low") errors.push("insufficient_data_requires_low_confidence");
  if (value.advantage === "insufficient_data" && Array.isArray(value.data_gaps) && value.data_gaps.length === 0) errors.push("insufficient_data_requires_data_gaps");

  const prose: string[] = [];
  for (const key of ["verdict_reason", "strengths", "risks", "combos", "counterplay", "data_gaps"]) {
    const list = value[key];
    if (!Array.isArray(list) || list.some((item) => typeof item !== "string" || !item.trim())) {
      errors.push("invalid_array:" + key);
    } else {
      prose.push(...list as string[]);
    }
  }

  const plan = value.game_plan;
  if (!plan || typeof plan !== "object" || Array.isArray(plan) || ["early", "mid", "late"].some((key) => typeof (plan as DraftObject)[key] !== "string" || !(plan as DraftObject)[key])) {
    errors.push("invalid_game_plan");
  } else {
    prose.push(String((plan as DraftObject).early), String((plan as DraftObject).mid), String((plan as DraftObject).late));
  }

  const joined = prose.join(" ");
  const thaiCount = (joined.match(/[\u0E00-\u0E7F]/g) ?? []).length;
  const latinCount = (joined.match(/[A-Za-z]/g) ?? []).length;
  if (thaiCount < 12 || thaiCount / Math.max(1, thaiCount + latinCount) < 0.18) errors.push("not_thai_dominant");
  const intensityClaim = /(?:ดาเมจ|ความเสียหาย|ความคล่องตัว|ความทนทาน|พลังโจมตี|ระยะเวลา|คูลดาวน์)[^。]{0,14}(?:สูง|มาก|นาน|รุนแรง|หนัก)|(?:high damage|very high|very strong|long duration|massive damage)/i;
  if (intensityClaim.test(joined)) errors.push("unsupported_intensity_claim");

  const ours = teamNames(context, "mine");
  const enemies = teamNames(context, "enemy");
  const strengths = Array.isArray(value.strengths) ? value.strengths as string[] : [];
  const combos = Array.isArray(value.combos) ? value.combos as string[] : [];
  if (strengths.some((line) => enemies.some((name) => containsName(line, name)))) errors.push("enemy_hero_in_our_strengths");
  if (combos.some((line) => enemies.some((name) => containsName(line, name)))) errors.push("enemy_hero_in_our_combos");
  if (combos.some((line) => ours.filter((name) => containsName(line, name)).length < 2)) errors.push("combo_missing_two_our_heroes");
  const ownPlanText = strengths.join(" ") + " " + (plan && typeof plan === "object" ? ["early", "mid", "late"].map((key) => String((plan as DraftObject)[key] ?? "")).join(" ") : "");
  if (ours.length && !ours.some((name) => containsName(ownPlanText, name))) errors.push("no_our_hero_grounding");

  const heroes = Array.isArray(context.heroes) ? context.heroes : [];
  const jungleFarm = /(?:ฟาร์ม|เคลียร์)\s*(?:ป่า|Jungle)|Jungle\s*(?:farm|clear)/i;
  for (const item of heroes) {
    if (!item || typeof item !== "object") continue;
    const hero = item as DraftObject;
    const name = String(hero.name ?? hero.hero ?? "");
    const lanes = Array.isArray(hero.lanes) ? hero.lanes.map(String) : [];
    if (typeof hero.lane === "string") lanes.push(hero.lane);
    if (name && lanes.length && !lanes.includes("jungle") && containsName(joined, name) && jungleFarm.test(joined)) {
      const lines = prose.filter((line) => containsName(line, name) && jungleFarm.test(line));
      if (lines.length) errors.push("non_jungler_assigned_jungle_farm");
    }
  }
  if (combos.some((line) => ours.filter((name) => containsName(line, name)).length < 2)) errors.push("combo_missing_two_our_heroes");
  return [...new Set(errors)];
}

function bullets(items: unknown): string {
  if (!Array.isArray(items) || items.length === 0) return "ยังไม่มีข้อมูลเพียงพอที่จะระบุ";
  return items.map((item) => "- " + String(item)).join("\n");
}

export function formatLiveDraftArgs(args: DraftObject): string {
  const labels: Record<string, string> = {
    our_team: "ทีมเรามีภาษีดีกว่า",
    enemy_team: "ทีมศัตรูมีภาษีดีกว่า",
    even: "ทั้งสองทีมสูสีกัน",
    insufficient_data: "ข้อมูลยังไม่เพียงพอที่จะตัดสินความได้เปรียบ",
  };
  const confidence: Record<string, string> = { high: "สูง", medium: "ปานกลาง", low: "ต่ำ" };
  const plan = args.game_plan as DraftObject;
  const sections = [
    "## สรุปดราฟต์\n" + (labels[String(args.advantage)] ?? "ยังสรุปความได้เปรียบไม่ได้") +
      "\nความมั่นใจ: " + (confidence[String(args.confidence)] ?? "ไม่ระบุ") + "\n\n" + bullets(args.verdict_reason),
    "### จุดแข็งของทีมเรา\n" + bullets(args.strengths),
    "### จุดที่ต้องระวัง\n" + bullets(args.risks),
    "### คอมโบของทีมเรา\n" + bullets(args.combos),
    "### วิธีรับมือศัตรู\n" + bullets(args.counterplay),
    "### แผนการเล่น\n- **ต้นเกม:** " + String(plan.early) + "\n- **กลางเกม:** " + String(plan.mid) + "\n- **ท้ายเกม:** " + String(plan.late),
  ];
  if (Array.isArray(args.data_gaps) && args.data_gaps.length) sections.push("### ข้อมูลที่ยังขาด\n" + bullets(args.data_gaps));
  return sections.join("\n\n");
}

export async function runGeminiLiveDraft(options: {
  apiKey: string;
  model: string;
  prompt: string;
  context: DraftObject;
  timeoutMs?: number;
  webSocketFactory?: (url: string) => WebSocket;
}): Promise<LiveDraftResult> {
  const started = Date.now();
  const timeoutMs = options.timeoutMs ?? 35_000;
  const url = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=" + encodeURIComponent(options.apiKey);
  const systemInstruction = options.systemPrompt + "\n\nกติกา Live Draft:\n" + LIVE_RULES;
  let socket: WebSocket | null = null;

  return await new Promise<LiveDraftResult>((resolve) => {
    let settled = false;
    let setupSentPrompt = false;
    let noCallTurns = 0;
    let functionCallCount = 0;
    let missingCallRetryUsed = false;
    let qualityRetryUsed = false;
    let functionArgs: DraftObject | null = null;
    let usage: unknown = null;

    const finish = (result: LiveDraftResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket?.close(1000, "completed"); } catch { /* ignore close race */ }
      resolve(result);
    };
    const fail = (status: number, code: string, error: string) => finish({
      ok: false, status, code, error, elapsedMs: Date.now() - started,
      functionCallCount, missingCallRetryUsed, qualityRetryUsed,
    });
    const send = (message: unknown) => {
      if (!socket || socket.readyState !== WebSocket.OPEN) throw new Error("websocket_not_open");
      socket.send(JSON.stringify(message));
    };
    const sendPrompt = (text: string) => send({
      clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true },
    });

    const timer = setTimeout(() => fail(504, "live_timeout", "Gemini Live ใช้เวลานานเกินกำหนด"), timeoutMs);
    try {
      socket = (options.webSocketFactory ?? ((target) => new WebSocket(target)))(url);
    } catch {
      fail(502, "live_connect_failed", "เชื่อมต่อ Gemini Live ไม่สำเร็จ");
      return;
    }

    socket.addEventListener("open", () => {
      try {
        send({
          setup: {
            model: "models/" + options.model,
            generationConfig: { responseModalities: ["AUDIO"] },
            systemInstruction: { parts: [{ text: systemInstruction }] },
            tools: [{ functionDeclarations: [DECLARATION] }],
          },
        });
      } catch {
        fail(502, "live_setup_failed", "ตั้งค่า Gemini Live ไม่สำเร็จ");
      }
    });

    socket.addEventListener("message", (event) => {
      if (settled) return;
      let message: DraftObject;
      try {
        const raw = typeof event.data === "string" ? event.data : String(event.data);
        message = JSON.parse(raw) as DraftObject;
      } catch {
        fail(502, "live_invalid_message", "Gemini Live ส่งข้อมูลที่อ่านไม่ได้");
        return;
      }

      const serverError = message.error as DraftObject | undefined;
      if (serverError) {
        const status = Number(serverError.code) || 502;
        const detail = String(serverError.message ?? "").toLowerCase();
        const quota = status === 429 || status === 1011 || detail.includes("quota") || detail.includes("resource exhausted");
        fail(quota ? 429 : status >= 500 ? 503 : 502, quota ? "provider_quota" : "live_provider_error", "Gemini Live ขัดข้องชั่วคราว");
        return;
      }

      if (message.usageMetadata) usage = message.usageMetadata;
      if (message.setupComplete && !setupSentPrompt) {
        setupSentPrompt = true;
        try { sendPrompt(options.prompt); } catch { fail(502, "live_send_failed", "ส่งข้อมูล Draft ไปยัง Gemini Live ไม่สำเร็จ"); }
      }

      const toolCall = message.toolCall as DraftObject | undefined;
      if (toolCall && Array.isArray(toolCall.functionCalls)) {
        const calls = toolCall.functionCalls as DraftObject[];
        const selected = calls.find((call) => call.name === FUNCTION_NAME);
        if (selected) {
          if (calls.length !== 1 || !selected.args || typeof selected.args !== "object" || Array.isArray(selected.args)) {
            fail(502, "live_invalid_function_call", "Gemini Live ส่ง Function Call ที่ไม่ถูกต้อง");
            return;
          }
          functionCallCount++;
          functionArgs = selected.args as DraftObject;
          try {
            send({
              toolResponse: {
                functionResponses: [{ id: selected.id, name: FUNCTION_NAME, response: { accepted: true } }],
              },
            });
          } catch {
            fail(502, "live_tool_response_failed", "ส่งผลตอบรับ Function Call ไม่สำเร็จ");
          }
        }
      }

      const serverContent = message.serverContent as DraftObject | undefined;
      if (serverContent?.turnComplete === true) {
        if (functionArgs) {
          const qualityErrors = validateLiveDraftArgs(functionArgs, options.context);
          if (qualityErrors.length) {
            if (!qualityRetryUsed) {
              qualityRetryUsed = true;
              functionArgs = null;
              try {
                sendPrompt("ผลก่อนหน้าถูกปฏิเสธด้วยเหตุผล: " + qualityErrors.join(", ") +
                  ". กรุณาแก้เฉพาะข้อผิดพลาดเหล่านี้ ตรวจชื่อฮีโร่ ฝ่าย และตำแหน่งจาก context อีกครั้ง แล้วส่งผลใหม่ผ่าน submit_draft_analysis เป็นภาษาไทย");
              } catch {
                fail(502, "live_quality_retry_failed", "ไม่สามารถขอแก้ผลวิเคราะห์จาก Gemini Live ได้");
              }
              return;
            }
            fail(502, "live_validation_failed", "ผลวิเคราะห์จาก Gemini Live ไม่ผ่านการตรวจคุณภาพ");
            return;
          }
          finish({
            ok: true,
            model: options.model,
            text: formatLiveDraftArgs(functionArgs),
            args: functionArgs,
            usage,
            elapsedMs: Date.now() - started,
            functionCallCount,
            missingCallRetryUsed,
            qualityRetryUsed,
          });
          return;
        }
        if (noCallTurns === 0) {
          noCallTurns++;
          missingCallRetryUsed = true;
          try {
            sendPrompt("คุณยังไม่ได้ส่งผลผ่าน submit_draft_analysis กรุณาตรวจคำตอบตาม schema และเรียก function นี้เพียงครั้งเดียว ห้ามตอบเป็นข้อความหรือเสียง");
          } catch {
            fail(502, "live_retry_send_failed", "ไม่สามารถขอลอง Function Call ซ้ำได้");
          }
          return;
        }
        fail(502, "live_function_call_missing", "Gemini Live ไม่ได้ส่งผลวิเคราะห์ในรูปแบบที่ระบบต้องการ");
      }
    });

    socket.addEventListener("error", () => fail(502, "live_socket_error", "การเชื่อมต่อ Gemini Live เกิดข้อผิดพลาด"));
    socket.addEventListener("close", (event) => {
      if (!settled) {
        const closeEvent = event as CloseEvent;
        const reason = String(closeEvent.reason ?? "").toLowerCase();
        const quota = closeEvent.code === 1011 || reason.includes("quota") || reason.includes("resource exhausted");
        fail(quota ? 429 : 502, quota ? "provider_quota" : "live_socket_closed", "Gemini Live ปิดการเชื่อมต่อก่อนส่งผลวิเคราะห์");
      }
    });
  });
}
