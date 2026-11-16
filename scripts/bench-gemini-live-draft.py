#!/usr/bin/env python3
"""Isolated Gemini 3.8 Live API Draft benchmark. Never calls RoV LAB/Supabase."""
import argparse, asyncio, json, os, sys, time
from pathlib import Path
from google import genai
from google.genai import types
from gemini_live_quality import validate_response

MODEL = "gemini-3.8-live"
FUNCTION_NAME = "submit_draft_analysis"
REQUIRED = ["advantage","confidence","verdict_reason","strengths","risks","combos","counterplay","game_plan","data_gaps"]
SCHEMA = {
  "type":"OBJECT",
  "properties":{
    "advantage":{"type":"STRING","enum":["our_team","enemy_team","even","insufficient_data"]},
    "confidence":{"type":"STRING","enum":["high","medium","low"]},
    "verdict_reason":{"type":"ARRAY","items":{"type":"STRING"}},
    "strengths":{"type":"ARRAY","items":{"type":"STRING"}},
    "risks":{"type":"ARRAY","items":{"type":"STRING"}},
    "combos":{"type":"ARRAY","items":{"type":"STRING"}},
    "counterplay":{"type":"ARRAY","items":{"type":"STRING"}},
    "game_plan":{"type":"OBJECT","properties":{"early":{"type":"STRING"},"mid":{"type":"STRING"},"late":{"type":"STRING"}},"required":["early","mid","late"]},
    "data_gaps":{"type":"ARRAY","items":{"type":"STRING"}}
  },
  "required":REQUIRED
}
DECLARATION = {
  "name":FUNCTION_NAME,
  "description":"ส่งผลวิเคราะห์ Draft ตาม schema ที่กำหนด โดยอ้างอิงเฉพาะข้อมูลในบริบท ห้ามสร้างข้อมูลสกิลหรือสถิติ",
  "parameters":SCHEMA
}
SYSTEM = """คุณเป็นโค้ช RoV (Arena of Valor) วิเคราะห์ดราฟต์เป็นภาษาไทยเท่านั้น\nRESPOND IN THAI ONLY. ทุกข้อความในทุก field ที่เป็นคำอธิบายต้องเป็นภาษาไทย อนุญาตเฉพาะชื่อฮีโร่ ชื่อสกิล และศัพท์เกมภาษาอังกฤษตามต้นฉบับ ห้ามเขียนประโยคภาษาอังกฤษทั้งประโยค
ยึดข้อมูลใน context เท่านั้น ห้ามแต่งสกิล กลไก สถิติ หรือ matchup ที่ไม่มีข้อมูล\n- ห้ามอ้างระดับความแรงหรือระยะเวลา เช่น สูง/มาก/นาน/รุนแรง/หนัก หาก context ไม่ได้ระบุหรือรองรับอย่างชัดเจน\n- หากไม่ทราบตัวเลข คูลดาวน์ ระยะเวลา หรือเงื่อนไข ให้ระบุว่าไม่มีข้อมูล ห้ามอนุมานแทนข้อเท็จจริง
แยกข้อเท็จจริงจากการประเมินเชิงกลยุทธ์ หาก advantage เป็น insufficient_data ต้องตั้ง confidence เป็น low และระบุ data_gaps
ห้ามบังคับเลือกทีมที่ได้เปรียบเมื่อหลักฐานไม่พอ และห้ามฟันธงผลแพ้ชนะ
คำแนะนำต้องทำตามได้จริงและเชื่อมกับฮีโร่/สกิลที่มีข้อมูลรองรับ
ต้องส่งผลผ่าน submit_draft_analysis พร้อม arguments ครบตาม schema; หากได้รับคำขอแก้ไขจากระบบให้เรียก function อีกครั้งด้วยผลที่แก้แล้ว
กฎแยกฝ่าย (สำคัญมาก):
- our_team คือฮีโร่ฝ่ายเราเท่านั้น และ enemy_team คือฮีโร่ฝ่ายตรงข้ามเท่านั้น ห้ามสลับฝ่ายเด็ดขาด
- strengths และ game_plan ต้องอธิบายจุดแข็ง/การกระทำที่ฝ่ายเราใช้ได้จริงเท่านั้น
- ห้ามเขียนให้ฝ่ายเราใช้สกิล พาสซีฟ หรือความสามารถของฮีโร่ใน enemy_team
- combos ต้องเป็นคู่หรือชุดประสานงานจาก our_team อย่างน้อย 2 ฮีโร่เท่านั้น หากไม่มี synergy ที่อธิบายได้จากข้อมูล ให้ส่งเป็น array ว่าง
- counterplay ให้อธิบายว่าฝ่ายเรารับมือ enemy_team อย่างไร โดยแยกให้ชัดว่าใครเป็นผู้ใช้ความสามารถ
- risks อาจกล่าวถึงภัยคุกคามจาก enemy_team ได้ แต่ต้องไม่เขียนความสามารถศัตรูเป็นทรัพยากรของฝ่ายเรา
- ก่อนเรียก function ให้ตรวจความสอดคล้องของชื่อฮีโร่กับฝ่ายใน context อีกครั้ง
ห้ามตอบผลวิเคราะห์เป็นข้อความหรือเสียงแทนการเรียก function"""

async def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--input",required=True)
    parser.add_argument("--output",default="gemini-live-benchmark-result.json")
    args=parser.parse_args()
    key=os.environ.get("GEMINI_API_KEY")
    if not key:
        raise SystemExit("Missing GEMINI_API_KEY secret")
    case=json.loads(Path(args.input).read_text(encoding="utf-8"))
    if not isinstance(case.get("prompt"),str) or not isinstance(case.get("context"),dict):
        raise SystemExit('Input must contain "prompt" and object "context"')
    model=os.environ.get("GEMINI_BENCH_MODEL",MODEL)
    client=genai.Client(api_key=key,http_options={"api_version":"v1beta"})
    config={
      "response_modalities":["AUDIO"],
      "output_audio_transcription":{},
      "system_instruction":SYSTEM,
      "tools":[{"function_declarations":[DECLARATION]}]
    }
    prompt=case["prompt"]+"\n\nข้อมูลดราฟต์ (JSON):\n"+json.dumps(case["context"],ensure_ascii=False)
    started=time.perf_counter()
    function_args=None
    transcript=[]
    usage=None
    interaction_status=[]
    turn_complete=False
    no_call_turns=0
    function_call_count=0
    quality_retry_used=False
    async with client.aio.live.connect(model=model,config=config) as session:
        await session.send_client_content(turns={"role":"user","parts":[{"text":prompt}]},turn_complete=True)
        async with asyncio.timeout(150):
            while True:
                retry_turn=False
                async for response in session.receive():
                    if getattr(response,"usage_metadata",None):
                        usage=response.usage_metadata.model_dump(exclude_none=True) if hasattr(response.usage_metadata,"model_dump") else str(response.usage_metadata)
                    tool_call=getattr(response,"tool_call",None)
                    if tool_call:
                        function_responses=[]
                        for call in tool_call.function_calls:
                            if call.name==FUNCTION_NAME:
                                function_call_count += 1
                                function_args=call.args
                                function_responses.append(types.FunctionResponse(
                                    id=call.id,name=call.name,response={"accepted":True}
                                ))
                        if function_responses:
                            await session.send_tool_response(function_responses=function_responses)
                    server=getattr(response,"server_content",None)
                    if server:
                        out=getattr(server,"output_transcription",None)
                        if out and getattr(out,"text",None):
                            transcript.append(out.text)
                        status=getattr(server,"interaction_status",None)
                        if status is not None:
                            interaction_status.append(getattr(status,"name",str(status)))
                        if getattr(server,"turn_complete",False):
                            turn_complete=True
                            if function_args is not None:
                                quality_errors=validate_response(function_args,case["context"])
                                if quality_errors and not quality_retry_used:
                                    quality_retry_used=True
                                    function_args=None
                                    await session.send_client_content(
                                        turns={"role":"user","parts":[{"text":"ผลก่อนหน้ามีข้อผิดพลาดตามนี้: "+", ".join(quality_errors)+". กรุณาแก้เฉพาะข้อผิดพลาดเหล่านี้ ตรวจชื่อฮีโร่และฝ่ายจาก context อีกครั้ง แล้วส่งผลใหม่ผ่าน submit_draft_analysis เป็นภาษาไทย"}]},
                                        turn_complete=True
                                    )
                                    turn_complete=False
                                    retry_turn=True
                                break
                            no_call_turns += 1
                            if no_call_turns == 1:
                                await session.send_client_content(
                                    turns={"role":"user","parts":[{"text":"คุณยังไม่ได้ส่งผลผ่าน submit_draft_analysis กรุณาตรวจคำตอบตาม schema และเรียก function นี้เพียงครั้งเดียว ห้ามตอบเป็นข้อความหรือเสียง"}]},
                                    turn_complete=True
                                )
                                turn_complete=False
                                retry_turn=True
                            break
                if function_args is not None or not retry_turn:
                    break
    elapsed=round((time.perf_counter()-started)*1000)
    missing=REQUIRED if not isinstance(function_args,dict) else [k for k in REQUIRED if k not in function_args]
    quality_errors=validate_response(function_args,case["context"])
    valid=isinstance(function_args,dict) and not missing and not quality_errors
    error=None if valid else ("turn_completed_without_function_call" if function_args is None and turn_complete else "quality_validation_failed" if quality_errors else "function_call_missing_required_fields")
    result={"ok":valid,"model":model,"api":"Gemini Live API (WebSocket)","elapsedMs":elapsed,
      "functionCallReceived":function_args is not None,"functionCallAttempts":function_call_count,"qualityRetryUsed":quality_retry_used,"turnComplete":turn_complete,
      "interactionStatus":interaction_status,"missingFields":missing,"qualityErrors":quality_errors,
      "usage":usage,"transcript":"".join(transcript),"response":function_args,"error":error}
    Path(args.output).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(result,ensure_ascii=False,indent=2))
    if not valid: raise SystemExit(2)

if __name__=="__main__":
    try:
        asyncio.run(main())
    except Exception as exc:
        message=str(exc).lower()
        quota=("quota" in message or "resource exhausted" in message or getattr(exc,"code",None)==1011)
        output=Path("gemini-live-benchmark-result.json")
        if "--output" in sys.argv:
            try: output=Path(sys.argv[sys.argv.index("--output")+1])
            except IndexError: pass
        result={
            "ok":False,
            "model":os.getenv("GEMINI_BENCH_MODEL",MODEL),
            "api":"Gemini Live API (WebSocket)",
            "error":"provider_quota" if quota else type(exc).__name__,
            "status":429 if quota else None,
            "errorType":type(exc).__name__,
        }
        output.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
        print(json.dumps(result,ensure_ascii=False),file=sys.stderr)
        raise SystemExit(2)
