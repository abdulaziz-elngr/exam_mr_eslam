import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { finalizeStale } from "@/lib/attempts";

export const dynamic = "force-dynamic";

// Answers are only released once the exam window has closed.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const code = String(body.code ?? "").trim();
  const slug = String(body.slug ?? "").trim();
  if (!code || code.length > 60 || !slug) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const sql = db();
  const [student] = await sql`
    select id, "studentCode", "fullName", status, "gradeId" from public."Student"
    where (upper("studentCode") = upper(${code}) or upper("qrCode") = upper(${code})) and "deletedAt" is null limit 1`;
  if (!student || student.status !== "ACTIVE") return NextResponse.json({ error: "الكود غير صحيح." }, { status: 404 });

  const [exam] = await sql`select id, title, subtitle, closes_at, max_attempts, grade_id from online_exam.exams where slug = ${slug} and is_active limit 1`;
  if (!exam) return NextResponse.json({ error: "الامتحان غير موجود." }, { status: 404 });
  if (exam.grade_id && exam.grade_id !== student.gradeId)
    return NextResponse.json({ error: "الامتحان ده مش لصفك الدراسي." }, { status: 403 });
  await finalizeStale(student.id);
  const closed = !!exam.closes_at && Date.now() > new Date(exam.closes_at).getTime();
  const [{ n }] = await sql`select count(*)::int as n from online_exam.results where exam_id = ${exam.id} and student_id = ${student.id} and submitted_at is not null`;
  if (!closed && n < exam.max_attempts)
    return NextResponse.json({ error: "الإجابات هتظهر بعد ما تخلص محاولاتك." }, { status: 403 });

  const attempts = await sql`select attempt_no, score, total, essay_score, answers from online_exam.results
                             where exam_id = ${exam.id} and student_id = ${student.id} and submitted_at is not null order by attempt_no`;
  const final = (a: any) => Number(a.score ?? 0) + Number(a.essay_score ?? 0);
  const best = attempts.length ? attempts.reduce((b, a) => (final(a) > final(b) ? a : b)) : null;

  const questions = await sql`select id, position, type, section, passage, prompt, options, points, data, correct, key
                              from online_exam.questions where exam_id = ${exam.id} order by position`;
  return NextResponse.json({
    title: exam.title, studentName: student.fullName, studentCode: student.studentCode, questions,
    attempts: attempts.map((a) => ({ no: a.attempt_no, score: a.score, total: a.total, essayScore: a.essay_score })),
    bestNo: best?.attempt_no ?? null, answers: best?.answers ?? {},
  });
}
