-- ============================================================================
-- Online exams v2  —  runs on the SAME database as the center system (Neon)
-- ----------------------------------------------------------------------------
--  * Touches ONLY the "online_exam" schema. Nothing in "public" is altered.
--  * Students are NOT duplicated: results.student_id -> public."Student"(id)
--    (login = Student.studentCode or Student.qrCode, same card the center uses).
--  * Safe to run many times, and safe on top of the old v1 tables (keeps data).
--  * Same thing `npm run db:setup` does for the structure; use whichever you like.
-- Run it in: Neon console -> SQL Editor.
-- ============================================================================

BEGIN;

-- 0) the center system must already be there
DO $$
BEGIN
  IF to_regclass('public."Student"') IS NULL THEN
    RAISE EXCEPTION 'public."Student" not found - this is not the center database';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS online_exam;

-- 1) exams ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS online_exam.exams (
  id               serial PRIMARY KEY,
  slug             text    NOT NULL UNIQUE,
  title            text    NOT NULL,
  duration_minutes int     NOT NULL DEFAULT 45,
  is_active        boolean NOT NULL DEFAULT true
);
ALTER TABLE online_exam.exams ADD COLUMN IF NOT EXISTS opens_at     timestamptz;
ALTER TABLE online_exam.exams ADD COLUMN IF NOT EXISTS closes_at    timestamptz;
ALTER TABLE online_exam.exams ADD COLUMN IF NOT EXISTS max_attempts int NOT NULL DEFAULT 3;
ALTER TABLE online_exam.exams ADD COLUMN IF NOT EXISTS subtitle     text;
-- optional: lock an exam to one grade of the center (NULL = open to every active student)
ALTER TABLE online_exam.exams ADD COLUMN IF NOT EXISTS grade_id     text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'exams_grade_id_fkey') THEN
    ALTER TABLE online_exam.exams
      ADD CONSTRAINT exams_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES public."Grade"(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 2) questions --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS online_exam.questions (
  id       serial PRIMARY KEY,
  exam_id  int  NOT NULL REFERENCES online_exam.exams(id) ON DELETE CASCADE,
  position int  NOT NULL,
  type     text NOT NULL,
  section  text,
  passage  text,
  prompt   text NOT NULL,
  options  jsonb,
  correct  int,
  points   int  NOT NULL DEFAULT 1,
  UNIQUE (exam_id, position)
);
ALTER TABLE online_exam.questions ADD COLUMN IF NOT EXISTS data jsonb;  -- what the student sees (tiles, blanks, outline...)
ALTER TABLE online_exam.questions ADD COLUMN IF NOT EXISTS key  jsonb;  -- answer key (never sent before the exam closes)
ALTER TABLE online_exam.questions DROP CONSTRAINT IF EXISTS questions_type_check;
ALTER TABLE online_exam.questions ADD  CONSTRAINT questions_type_check
  CHECK (type IN ('mcq','essay','rewrite','cloze'));

-- 3) results (one row per attempt) ------------------------------------------
CREATE TABLE IF NOT EXISTS online_exam.results (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id      int  NOT NULL REFERENCES online_exam.exams(id) ON DELETE CASCADE,
  student_id   text NOT NULL REFERENCES public."Student"(id),
  student_code text NOT NULL,
  student_name text NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  score        int,
  total        int,
  answers      jsonb,
  tab_switches int NOT NULL DEFAULT 0
);
ALTER TABLE online_exam.results ADD COLUMN IF NOT EXISTS tamper      int NOT NULL DEFAULT 0;
ALTER TABLE online_exam.results ADD COLUMN IF NOT EXISTS attempt_no  int NOT NULL DEFAULT 1;   -- old rows become attempt 1
ALTER TABLE online_exam.results ADD COLUMN IF NOT EXISTS essay_score numeric;                  -- teacher's mark for writing

-- v1 allowed ONE attempt per student; v2 allows several
ALTER TABLE online_exam.results DROP CONSTRAINT IF EXISTS results_exam_id_student_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS results_exam_student_attempt
  ON online_exam.results (exam_id, student_id, attempt_no);
CREATE INDEX IF NOT EXISTS results_exam_idx    ON online_exam.results (exam_id, submitted_at);
CREATE INDEX IF NOT EXISTS results_student_idx ON online_exam.results (student_id);

-- 4) read-only view: results joined with the center's student data ------------
--    (handy for reports / Metabase / the center dashboard)
CREATE OR REPLACE VIEW online_exam.result_overview AS
SELECT r.id                      AS result_id,
       e.slug                    AS exam_slug,
       e.title                   AS exam_title,
       r.attempt_no,
       s.id                      AS student_id,
       s."studentCode"           AS student_code,
       s."fullName"              AS student_name,
       s.phone                   AS student_phone,
       st.name                   AS stage,
       g.name                    AS grade,
       gr.name                   AS "group",
       b.name                    AS branch,
       r.started_at,
       r.submitted_at,
       r.score,
       r.total,
       r.essay_score,
       COALESCE(r.score, 0) + COALESCE(r.essay_score, 0) AS final_score,
       r.tab_switches,
       r.tamper
FROM online_exam.results r
JOIN online_exam.exams e    ON e.id = r.exam_id
JOIN public."Student"  s    ON s.id = r.student_id
LEFT JOIN public."Stage"  st ON st.id = s."stageId"
LEFT JOIN public."Grade"  g  ON g.id  = s."gradeId"
LEFT JOIN public."Group"  gr ON gr.id = s."groupId"
LEFT JOIN public."Branch" b  ON b.id  = s."branchId";

COMMIT;
