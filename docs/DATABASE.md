# RoV LAB — Database

> Last reviewed: 2026-10-02

## Important Note

The repository schema is not guaranteed to be a complete reproduction of the current live Supabase database.

Some tables or columns may have been created or changed directly in Supabase and may not yet be fully represented by committed migrations.

Examples previously identified include:

- `admin_users`
- `hero_roles`
- `hero_lanes`
- `item_build_arcana`
- `arcana.color`

Before rebuilding or making destructive schema changes, compare:

- the live Supabase schema
- `supabase/schema.sql`
- `supabase/migrations/*`
- application queries
- TypeScript types

## Domain Map

### Heroes

Typical tables:

- `heroes`
- `hero_roles`
- `hero_lanes`

### Abilities

- `hero_abilities`

### Statistics

- `hero_stats`
- `patches`
- `pro_sources` — แหล่งสถิติ Pro แยกตามหน้า Liquipedia (source key = relative page path)

`hero_stats.source_key` แยกแหล่งข้อมูลโดยไม่เพิ่ม query ต่อฮีโร่: `ranked` ใช้กับแรงก์ `all`/`high`; RPL เดิมใช้ `RoV_Pro_League/2026/Winter/Statistics` และคง `rank_tier = 'pro'` เพื่อให้แอปเวอร์ชันเก่าอ่าน RPL ได้; Pro รายการอื่นใช้ `rank_tier = 'pro:<source_key>'` เพื่อไม่ปะปนกับ RPL รุ่นเก่า. `pro_sources` เปิดให้อ่านได้ แต่เขียนผ่าน `admin_import_pro_stats_v2` เท่านั้น.

### Matchups

- `hero_counters`
- `hero_synergies`

### Items

- `items`

### Arcana

- `arcana`

### Builds

- `user_builds` — บิลด์ชุมชน; `get_public_authors(uuid[])` อนุญาตให้เจ้าของ resolve ตัวตนของตนเองได้แม้บิลด์เป็น private โดยไม่เปิดข้อมูลเจ้าของคนอื่นของบิลด์ private
- `item_builds`
- `item_build_items`
- `item_build_arcana`
- `item_build_enchantments` — พลังแฝงในบิลด์ (`selection_type` = `primary` | `secondary`, `sort_order` = ช่อง)
  - สายหลัก: ช่อง 1–3 = พลังแฝง Tier 1–3 จากสายเดียวกัน
  - สายรอง: ช่อง 1–2, Tier 1 สองอัน หรือ Tier 1 + Tier 2 สายเดียวกัน, ห้ามเป็นสายเดียวกับสายหลัก
  - กติกาอยู่ที่ `src/lib/enchantmentRules.ts` และ trigger `item_build_enchantments_rules` (migration `20261011_build_enchantments_admin.sql`)
- `item_builds.challenger_spell_id` — สกิลชาเลนเจอร์ของบิลด์ (1 บิลด์ต่อ 1 สกิล)

### Tier Lists

- `tier_lists`
- `tier_list_entries`

### Community

Examples include:

- `comments`
- favorites/profile-related tables

### Administration

- `admin_users`

## Historical Snapshot

The following numbers came from the project documentation and are snapshots, not guaranteed current counts:

| Dataset | Previously reported count |
|---|---:|
| Heroes | 129 |
| Hero abilities | 516 |
| Hero stats | 258 |
| Hero counters | 387 |
| Hero synergies | 1 |
| Items | 112 |
| Level-3 arcana | 30 |
| Item builds | 2 |
| Item rows in one build-related snapshot | 10 |
| Build-arcana rows | 7 |
| Tier lists | 12 |
| Tier-list entries | 516 |

Always query the live database before relying on these numbers.

## Row Level Security

RLS should remain enabled where required.

Any database change must consider:

- guest access
- authenticated-user access
- admin access
- write permissions
- service-role-only operations

Do not weaken RLS simply to make a frontend query work.

## Admin Access

Admin-only operations should continue to use the project's existing admin authorization mechanism.

Do not rely solely on hiding UI buttons. Database policies and server-side checks must also protect privileged operations.

## Schema Changes

For durable schema changes:

1. Inspect the current live schema.
2. Check existing migrations.
3. Prefer a new migration over an undocumented manual change.
4. Update application types and queries.
5. Test RLS.
6. Update this document.

## Source Attribution

If future schema work adds source/provenance information, design it deliberately.

Possible fields include:

```text
source
source_url
source_type
patch_version
last_verified_at
data_status
```

Do not scatter source fields across unrelated tables without considering normalization and query requirements.


### Profile compatibility (V1.1.0)

- `profiles.preferred_lanes` เก็บตำแหน่งที่ผู้เล่นถนัด (`slayer`, `jungle`, `mid`, `abyssal`, `roaming`). `preferred_roles` ยังอยู่เพื่อรองรับแอปเวอร์ชันเก่า; `get_public_profile_v2(uuid)` ส่งคืนทั้งสองฟิลด์ โดยแอปใหม่ใช้ `preferred_lanes`.
- `hero_item_usage` คิด `players` จาก `count(distinct user_id)` ไม่ใช่จำนวน match/slot; คง `share_items` และ RLS เดิม.
