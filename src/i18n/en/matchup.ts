import type { Pack } from "../t.ts";

const pack: Pack = {  // services/matchups (heuristic summary)
  "ใกล้เคียงกัน": "about even",
  "{nameTh} สูงกว่า": "{nameTh} is higher",
  "Win Rate รวมของแต่ละตัว (แพตช์ {patch}): {nameTh} {winRate}% ·": "Overall Win Rate of each hero (patch {patch}): {nameTh} {winRate}% · ",
  "{nameTh} {winRate}% — {tail} (เป็นสถิติรวมของฮีโร่ ไม่ใช่ผลเจอกันโดยตรง)": "{nameTh} {winRate}% — {tail} (overall hero stats, not head-to-head results)",
};

export default pack;
