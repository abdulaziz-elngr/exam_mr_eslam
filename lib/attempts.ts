import { db } from "./db";
import { grade, type GQ } from "./grade";

// Submits (with the last autosaved answers) every attempt whose time is over but was never submitted
// (student closed the browser, lost connection, exam window closed...).
export async function finalizeStale(studentId?: string) {
  const sql = db();
  const rows = studentId
    ? await sql`select r.id, r.exam_id, r.answers from online_exam.results r join online_exam.exams e on e.id = r.exam_id
        where r.submitted_at is null and r.student_id = ${studentId}
        and now() > least(r.started_at + e.duration_minutes * interval '1 minute', coalesce(e.closes_at, 'infinity'::timestamptz)) + interval '30 seconds'`
    : await sql`select r.id, r.exam_id, r.answers from online_exam.results r join online_exam.exams e on e.id = r.exam_id
        where r.submitted_at is null
        and now() > least(r.started_at + e.duration_minutes * interval '1 minute', coalesce(e.closes_at, 'infinity'::timestamptz)) + interval '30 seconds'`;
  const cache = new Map<number, GQ[]>();
  for (const r of rows) {
    let qs = cache.get(r.exam_id as number);
    if (!qs) {
      qs = (await sql`select id, type, correct, points, data, key from online_exam.questions where exam_id = ${r.exam_id}`) as unknown as GQ[];
      cache.set(r.exam_id as number, qs);
    }
    const { score, total, clean } = grade(qs, (r.answers ?? {}) as Record<string, unknown>);
    await sql`update online_exam.results set submitted_at = now(), score = ${score}, total = ${total},
              answers = ${JSON.stringify(clean)}::jsonb where id = ${r.id} and submitted_at is null`;
  }
}
