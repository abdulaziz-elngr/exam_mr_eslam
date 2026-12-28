import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import AnswerView from "@/components/AnswerView";
import { gradeOne, type GQ } from "@/lib/grade";
import type { ReviewQ } from "@/lib/types";
import { setEssayScore } from "../../actions";

export const dynamic = "force-dynamic";

export default async function Attempt({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect("/admin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sql = db();
  const [a] = await sql`select r.*, e.title from online_exam.results r join online_exam.exams e on e.id = r.exam_id where r.id = ${id}`;
  if (!a) notFound();
  const qs = (await sql`select id, position, type, section, passage, prompt, options, points, data, correct, key from online_exam.questions where exam_id = ${a.exam_id} order by position`) as unknown as ReviewQ[];
  const ans = (a.answers ?? {}) as Record<string, any>;
  const essayMax = qs.filter((q) => q.type === "essay" && !q.data?.auto).reduce((s, q) => s + q.points, 0);

  return (
    <div className="wrap">
      <Link href="/admin">← Back</Link>
      <h1 style={{ textAlign: "left", marginTop: 10 }}>{a.student_name}</h1>
      <p className="sub" style={{ textAlign: "left" }}>{a.title} · try #{a.attempt_no} · {a.student_code} · Auto score {a.score ?? "—"}/{a.total ?? "—"} · Tab switches {a.tab_switches} · Tamper flags {a.tamper}</p>

      {essayMax > 0 && a.submitted_at && (
        <form action={setEssayScore} className="card" style={{ padding: 16, marginBottom: 14, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input type="hidden" name="id" value={a.id} /><input type="hidden" name="max" value={essayMax} />
          <b>Writing mark</b>
          <input type="text" inputMode="decimal" name="score" defaultValue={a.essay_score ?? ""} style={{ width: 90 }} placeholder="0" />
          <span>/ {essayMax}</span>
          <button className="btn navy">Save</button>
        </form>
      )}

      {qs.map((q) => {
        const v = ans[String(q.id)];
        const r = gradeOne(q as unknown as GQ, v);
        return (
          <div key={q.id} className="card" style={{ padding: 18, marginBottom: 12 }}>
            <b style={{ whiteSpace: "pre-wrap" }}>{q.position}. {q.prompt}</b>
            {q.type !== "essay" && <span className={r.got === r.max ? "tag ok" : r.got > 0 ? "tag mid" : "tag bad"}>{r.got}/{r.max}</span>}
            <div style={{ marginTop: 10 }}><AnswerView q={q} v={v} /></div>
          </div>
        );
      })}
    </div>
  );
}
