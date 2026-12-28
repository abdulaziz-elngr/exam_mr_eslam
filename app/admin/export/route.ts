import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export async function GET(req: Request) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const slug = new URL(req.url).searchParams.get("exam");
  const sql = db();
  const rows = slug
    ? await sql`select r.student_name, r.student_code, e.title, r.attempt_no, r.score, r.total, r.essay_score, r.submitted_at, r.tab_switches, r.tamper
                from online_exam.results r join online_exam.exams e on e.id = r.exam_id where e.slug = ${slug} order by r.student_name, r.attempt_no`
    : await sql`select r.student_name, r.student_code, e.title, r.attempt_no, r.score, r.total, r.essay_score, r.submitted_at, r.tab_switches, r.tamper
                from online_exam.results r join online_exam.exams e on e.id = r.exam_id order by e.slug, r.student_name, r.attempt_no`;
  const csv = ["Name,Code,Exam,Attempt,Auto score,Auto total,Writing mark,Submitted,Tab switches,Tamper",
    ...rows.map((r) => [r.student_name, r.student_code, r.title, r.attempt_no, r.score, r.total, r.essay_score, r.submitted_at ?? "", r.tab_switches, r.tamper].map(esc).join(","))].join("\n");
  return new Response("\ufeff" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="results.csv"' } });
}
