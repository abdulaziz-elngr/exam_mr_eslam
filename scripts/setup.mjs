import { neon } from "@neondatabase/serverless";
import fs from "node:fs";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing (.env)");
const sql = neon(process.env.DATABASE_URL);

// ---------- schema ----------
// This is the SAME database as the center system: students come from public."Student", nothing in "public" is changed.
const [{ ok }] = await sql`select to_regclass('public."Student"') is not null as ok`;
if (!ok) throw new Error('public."Student" not found - DATABASE_URL does not point to the center database');
await sql`create schema if not exists online_exam`;
await sql`create table if not exists online_exam.exams (
  id serial primary key, slug text unique not null, title text not null,
  duration_minutes int not null default 45, is_active boolean not null default true)`;
await sql`alter table online_exam.exams add column if not exists opens_at timestamptz`;
await sql`alter table online_exam.exams add column if not exists closes_at timestamptz`;
await sql`alter table online_exam.exams add column if not exists max_attempts int not null default 3`;
await sql`alter table online_exam.exams add column if not exists subtitle text`;
// optional: lock an exam to one grade of the center (NULL = any active student)
await sql`alter table online_exam.exams add column if not exists grade_id text`;
await sql`do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'exams_grade_id_fkey') then
    alter table online_exam.exams add constraint exams_grade_id_fkey foreign key (grade_id) references public."Grade"(id) on delete set null;
  end if; end $$`;

await sql`create table if not exists online_exam.questions (
  id serial primary key, exam_id int not null references online_exam.exams(id) on delete cascade,
  position int not null, type text not null, section text, passage text, prompt text not null,
  options jsonb, correct int, points int not null default 1, unique (exam_id, position))`;
await sql`alter table online_exam.questions add column if not exists data jsonb`;
await sql`alter table online_exam.questions add column if not exists key jsonb`;
await sql`alter table online_exam.questions drop constraint if exists questions_type_check`;
await sql`alter table online_exam.questions add constraint questions_type_check check (type in ('mcq','essay','rewrite','cloze'))`;

await sql`create table if not exists online_exam.results (
  id uuid primary key default gen_random_uuid(),
  exam_id int not null references online_exam.exams(id) on delete cascade,
  student_id text not null references public."Student"(id),
  student_code text not null, student_name text not null,
  started_at timestamptz not null default now(), submitted_at timestamptz,
  score int, total int, answers jsonb, tab_switches int not null default 0)`;
await sql`alter table online_exam.results add column if not exists tamper int not null default 0`;
await sql`alter table online_exam.results add column if not exists attempt_no int not null default 1`;
await sql`alter table online_exam.results add column if not exists essay_score numeric`;
// several attempts per student: replace the old "one attempt" uniqueness
await sql`alter table online_exam.results drop constraint if exists results_exam_id_student_id_key`;
await sql`create unique index if not exists results_exam_student_attempt on online_exam.results (exam_id, student_id, attempt_no)`;
await sql`create index if not exists results_exam_idx on online_exam.results (exam_id, submitted_at)`;
await sql`create index if not exists results_student_idx on online_exam.results (student_id)`;
// read-only view: results + the center's student data (stage / grade / group / branch)
await sql`create or replace view online_exam.result_overview as
  select r.id as result_id, e.slug as exam_slug, e.title as exam_title, r.attempt_no,
         s.id as student_id, s."studentCode" as student_code, s."fullName" as student_name, s.phone as student_phone,
         st.name as stage, g.name as grade, gr.name as "group", b.name as branch,
         r.started_at, r.submitted_at, r.score, r.total, r.essay_score,
         coalesce(r.score, 0) + coalesce(r.essay_score, 0) as final_score, r.tab_switches, r.tamper
  from online_exam.results r
  join online_exam.exams e on e.id = r.exam_id
  join public."Student" s on s.id = r.student_id
  left join public."Stage" st on st.id = s."stageId"
  left join public."Grade" g on g.id = s."gradeId"
  left join public."Group" gr on gr.id = s."groupId"
  left join public."Branch" b on b.id = s."branchId"`;

// ---------- helpers ----------
const rng = (seedStr) => {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
const shuffle = (arr, seed) => { const r = rng(seed), a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const norm = (s) => s.toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9'\s]/g, " ").replace(/\s+/g, " ").trim();
const FUNCTION_WORDS = new Set("the a an as despite although while when she he it they we if in on at because during my his her our their this that there after before since".split(" "));
const words = (s) => s.split(/\s+/).map((w) => w.replace(/^[.,;:!?"“”]+|[.,;:!?"“”]+$/g, "")).filter(Boolean);

// word tiles for "rewrite" questions: every word the accepted answers need + extra distractors, shuffled
function buildTiles(accepted, extra, seed) {
  const need = new Map(); // normalized word -> { text, count }
  for (const [vi, v] of accepted.entries()) {
    const local = new Map();
    for (const [wi, w0] of words(v).entries()) {
      // a capitalised first word would give the sentence start away (names and "I" keep their capital)
      const w = wi === 0 && FUNCTION_WORDS.has(w0.toLowerCase()) ? w0.toLowerCase() : w0; const n = norm(w); local.set(n, (local.get(n) ?? 0) + 1); if (!need.has(n)) need.set(n, { text: vi === 0 ? w : w.toLowerCase(), count: 0 }); }
    for (const [n, c] of local) need.get(n).count = Math.max(need.get(n).count, c);
  }
  let tiles = [];
  for (const { text, count } of need.values()) for (let i = 0; i < count; i++) tiles.push(text);
  for (const e of extra ?? []) if (!tiles.some((t) => norm(t) === norm(e))) tiles.push(e);
  let out = shuffle(tiles, seed), k = 0;
  while (norm(out.join(" ")) === norm(accepted[0]) && k++ < 10) out = shuffle(tiles, seed + k);
  return out;
}

// ---------- load exams ----------
const dir = new URL("../data/exams/", import.meta.url);
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
const slugs = [];
let startOverride = process.env.EXAM_START?.trim();
if (startOverride && /^\d{4}-\d{2}-\d{2}$/.test(startOverride)) startOverride += "T00:00:00+02:00"; // Cairo, winter time
if (startOverride && isNaN(new Date(startOverride).getTime())) throw new Error(`EXAM_START is not a valid date: ${startOverride}`);

for (const f of files) {
  const d = JSON.parse(fs.readFileSync(new URL(f, dir), "utf8"));
  slugs.push(d.slug);
  const [old] = await sql`select id, opens_at from online_exam.exams where slug = ${d.slug}`;
  const opens = startOverride ? new Date(startOverride) : d.opensAt ? new Date(d.opensAt) : old?.opens_at ? new Date(old.opens_at) : new Date();
  const closes = new Date(opens.getTime() + (d.windowDays ?? 5) * 86_400_000);
  // optional "gradeName" in the exam JSON (exactly as written in the center's Grade table) restricts the exam to that grade
  let gradeId = null;
  if (d.gradeName) {
    const g = await sql`select id from public."Grade" where name = ${d.gradeName} and "isActive"`;
    if (g.length !== 1) throw new Error(`${d.slug}: gradeName "${d.gradeName}" matches ${g.length} grades in the center database (need exactly 1)`);
    gradeId = g[0].id;
  }
  const [exam] = await sql`
    insert into online_exam.exams (slug, title, subtitle, duration_minutes, max_attempts, opens_at, closes_at, is_active, grade_id)
    values (${d.slug}, ${d.title}, ${d.subtitle ?? null}, ${d.durationMinutes ?? 30}, ${d.maxAttempts ?? 3}, ${opens.toISOString()}, ${closes.toISOString()}, true, ${gradeId})
    on conflict (slug) do update set title = excluded.title, subtitle = excluded.subtitle, duration_minutes = excluded.duration_minutes, max_attempts = excluded.max_attempts,
      opens_at = case when ${!!startOverride} then excluded.opens_at else online_exam.exams.opens_at end,
      closes_at = case when ${!!startOverride} then excluded.closes_at else online_exam.exams.closes_at end, is_active = true, grade_id = excluded.grade_id
    returning id`;

  for (const q of d.questions) {
    const seed = `${d.slug}:${q.position}`;
    let data = null, key = null, options = q.options ?? null, correct = q.correct ?? null, points = q.points ?? 1;
    if (q.type === "mcq" && q.multi) {
      data = { multi: q.multi.length };
      key = { correct: q.multi };
      correct = null;
    } else if (q.type === "rewrite") {
      data = { source: q.source, keyword: q.keyword, tiles: buildTiles(q.accepted, q.extra, seed) };
      key = { accepted: q.accepted };
    } else if (q.type === "cloze") {
      const blanks = q.blanks.map((b, i) => { const opts = shuffle([b.correct, ...b.wrong], `${seed}:${i}`); return { hint: b.hint, options: opts, correct: opts.indexOf(b.correct) }; });
      data = { text: q.text, blanks: blanks.map(({ hint, options }) => ({ hint, options })) };
      key = { correct: blanks.map((b) => b.correct) };
      points = q.points ?? blanks.length;
    } else if (q.type === "essay") {
      data = { minWords: q.minWords ?? null, maxWords: q.maxWords ?? null, outline: q.outline ?? null, vocab: q.vocab ?? [], starters: q.starters ?? null, auto: !!q.auto, lang: q.lang ?? null };
      key = { model: q.model ?? null };
    }
    if (q.kw) key = { ...(key ?? {}), kw: q.kw };
    if (q.explain) key = { ...(key ?? {}), explain: q.explain };
    await sql`
      insert into online_exam.questions (exam_id, position, type, section, passage, prompt, options, correct, points, data, key)
      values (${exam.id}, ${q.position}, ${q.type}, ${q.section ?? null}, ${q.passage ?? null}, ${q.prompt},
              ${options ? JSON.stringify(options) : null}::jsonb, ${correct}, ${points},
              ${data ? JSON.stringify(data) : null}::jsonb, ${key ? JSON.stringify(key) : null}::jsonb)
      on conflict (exam_id, position) do update set type = excluded.type, section = excluded.section, passage = excluded.passage,
        prompt = excluded.prompt, options = excluded.options, correct = excluded.correct, points = excluded.points,
        data = excluded.data, key = excluded.key`;
  }
  await sql`delete from online_exam.questions where exam_id = ${exam.id} and position > ${d.questions.length}`;
  console.log(`✔ ${d.slug}: ${d.questions.length} questions · ${d.durationMinutes} min · ${d.maxAttempts} attempts · ${opens.toISOString()} → ${closes.toISOString()}`);
}
// any exam that is no longer in /data/exams is hidden
await sql`update online_exam.exams set is_active = false where slug not in (select jsonb_array_elements_text(${JSON.stringify(slugs)}::jsonb))`;
console.log("✔ Database ready");
