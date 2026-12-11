import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { finalizeStale } from "@/lib/attempts";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const code = String(body.code ?? "").trim();
  const slug = String(body.slug ?? "").trim();
  const confirm = body.confirm === true;
  if (!code || code.length > 60) return NextResponse.json({ error: "اكتب كود الطالب أو اعمل سكان للباركود." }, { status: 400 });
  if (!slug || slug.length > 80) return NextResponse.json({ error: "رابط الامتحان غير صحيح." }, { status: 400 });

  const sql = db();
  // Student is matched by student code OR the barcode / QR value on the card
  const [student] = await sql`
    select id, "studentCode", "fullName", status, "gradeId" from public."Student"
    where (upper("studentCode") = upper(${code}) or upper("qrCode") = upper(${code})) and "deletedAt" is null limit 1`;
  if (!student) return NextResponse.json({ error: "الكود غير موجود." }, { status: 404 });
  if (student.status !== "ACTIVE") return NextResponse.json({ error: "حسابك غير مفعل. كلّم السنتر." }, { status: 403 });

  const [exam] = await sql`select id, title, duration_minutes, opens_at, closes_at, max_attempts, grade_id from online_exam.exams where slug = ${slug} and is_active limit 1`;
  if (!exam) return NextResponse.json({ error: "الامتحان ده مش متاح دلوقتي." }, { status: 404 });

  if (exam.grade_id && exam.grade_id !== student.gradeId)
    return NextResponse.json({ error: "الامتحان ده مش لصفك الدراسي." }, { status: 403 });

  const now = Date.now();
  const opens = exam.opens_at ? new Date(exam.opens_at).getTime() : 0;
  const closes = exam.closes_at ? new Date(exam.closes_at).getTime() : Infinity;
  if (now < opens) return NextResponse.json({ error: `الامتحان لسه ما بدأش. هيفتح ${fmtDate(exam.opens_at)}` }, { status: 403 });

  await finalizeStale(student.id);

  // After the window closes: nothing new can be started, the student gets the answers instead
  if (now > closes) return NextResponse.json({ phase: "review", studentName: student.fullName });

  const attempts = await sql`select id, attempt_no, started_at, submitted_at, answers, score, total from online_exam.results
                             where exam_id = ${exam.id} and student_id = ${student.id} order by attempt_no`;
  const running = attempts.find((a) => !a.submitted_at);
  const done = attempts.filter((a) => a.submitted_at);
  const max = exam.max_attempts as number;

  if (!running && done.length >= max) {
    const best = Math.max(...done.map((a) => (a.total ? Math.round((a.score / a.total) * 100) : 0)));
    return NextResponse.json({ error: `خلصت المحاولات بتاعتك (${max} من ${max}). أعلى نتيجة ليك: ${best}%. الإجابات هتظهر لك لما الامتحان يقفل يوم ${fmtDate(exam.closes_at)}.` }, { status: 409 });
  }

  const attemptNo = running ? (running.attempt_no as number) : done.length + 1;
  // Step 1: only identify the student (no attempt is created, no timer starts)
  if (!confirm) return NextResponse.json({ studentName: student.fullName, resume: !!running, attemptNo, maxAttempts: max });

  // Step 2: confirmed -> create the attempt (or resume the running one)
  let attempt = running;
  if (!attempt) {
    await sql`insert into online_exam.results (exam_id, student_id, student_code, student_name, attempt_no)
      values (${exam.id}, ${student.id}, ${student.studentCode}, ${student.fullName}, ${attemptNo})
      on conflict (exam_id, student_id, attempt_no) do nothing`;
    [attempt] = await sql`select id, attempt_no, started_at, answers from online_exam.results
      where exam_id = ${exam.id} and student_id = ${student.id} and attempt_no = ${attemptNo}`;
  }
  const questions = await sql`
    select id, position, type, section, passage, prompt, options, points, data
    from online_exam.questions where exam_id = ${exam.id} order by position`;

  const endMs = Math.min(new Date(attempt.started_at).getTime() + exam.duration_minutes * 60_000, closes);
  return NextResponse.json({
    studentName: student.fullName, studentCode: student.studentCode, attemptId: attempt.id, attemptNo, maxAttempts: max,
    title: exam.title, endsAt: new Date(endMs).toISOString(), serverNow: Date.now(), questions, answers: attempt.answers ?? {},
  });
}
