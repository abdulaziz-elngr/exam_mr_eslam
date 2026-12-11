import Link from "next/link";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { finalizeStale } from "@/lib/attempts";
import { fmtShort } from "@/lib/format";
import { login, logout } from "./actions";

export const dynamic = "force-dynamic";

export default async function Admin({ searchParams }: { searchParams: Promise<{ error?: string; exam?: string }> }) {
  const sp = await searchParams;
  if (!(await isAdmin())) {
    return (
      <div className="center"><form className="card login" action={login}>
        <img src="/logo.png" alt="Step Forward" />
        <h1>Teacher Dashboard</h1>
        <p className="sub">Enter the admin password</p>
        <input type="password" name="password" placeholder="Password" required autoFocus />
        {sp.error && <div className="err">Wrong password.</div>}
        <button className="btn block">Sign in</button>
      </form></div>
    );
  }

  await finalizeStale(); // submit abandoned attempts whose time is over
  const sql = db();
  const exams = await sql`select slug, title from online_exam.exams order by slug`;
  const slug = sp.exam && exams.some((e) => e.slug === sp.exam) ? sp.exam : null;
  const rows = slug
    ? await sql`select r.id, r.student_name, r.student_code, r.score, r.total, r.essay_score, r.submitted_at, r.started_at, r.tab_switches, r.tamper, r.attempt_no, e.title, e.slug,
                  (select coalesce(sum(points),0)::int from online_exam.questions q where q.exam_id = e.id and q.type = 'essay') as essay_max
                from online_exam.results r join online_exam.exams e on e.id = r.exam_id where e.slug = ${slug}
                order by r.student_name, r.attempt_no`
    : await sql`select r.id, r.student_name, r.student_code, r.score, r.total, r.essay_score, r.submitted_at, r.started_at, r.tab_switches, r.tamper, r.attempt_no, e.title, e.slug,
                  (select coalesce(sum(points),0)::int from online_exam.questions q where q.exam_id = e.id and q.type = 'essay') as essay_max
                from online_exam.results r join online_exam.exams e on e.id = r.exam_id
                order by e.slug, r.student_name, r.attempt_no`;
  const done = rows.filter((r) => r.submitted_at && r.total);
  const pct = (r: any) => Math.round(((Number(r.score) + Number(r.essay_score ?? 0)) / (Number(r.total) + Number(r.essay_max))) * 100);
  const avg = done.length ? Math.round(done.reduce((s, r) => s + pct(r), 0) / done.length) : 0;
  const students = new Set(rows.map((r) => r.student_code)).size;

  return (
    <div className="wrap">
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <img src="/logo.png" alt="" style={{ height: 52, mixBlendMode: "multiply" }} />
        <h1 style={{ flex: 1, textAlign: "left" }}>Results</h1>
        <a className="btn navy" href={`/admin/export${slug ? `?exam=${slug}` : ""}`}>Export CSV</a>
        <form action={logout}><button className="btn ghost">Sign out</button></form>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "14px 0" }}>
        <Link className={"btn " + (!slug ? "navy" : "ghost")} href="/admin">All exams</Link>
        {exams.map((e) => <Link key={e.slug} className={"btn " + (slug === e.slug ? "navy" : "ghost")} href={`/admin?exam=${e.slug}`}>{e.title}</Link>)}
      </div>
      <div className="stats">
        <div className="card stat"><b>{students}</b>Students started</div>
        <div className="card stat"><b>{done.length}</b>Attempts submitted</div>
        <div className="card stat"><b>{avg}%</b>Average (incl. marked essays)</div>
      </div>
      <div className="card" style={{ overflow: "auto" }}>
        <table>
          <thead><tr><th>Student</th><th>Code</th><th>Exam</th><th>Try</th><th>Auto score</th><th>Writing</th><th>%</th><th>Submitted</th><th>Tabs</th><th>Tamper</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.student_name}</td><td>{r.student_code}</td><td>{r.title}</td><td>{r.attempt_no}</td>
                <td>{r.submitted_at ? `${r.score}/${r.total}` : "In progress"}</td>
                <td>{r.submitted_at && r.essay_max ? (r.essay_score != null ? `${Number(r.essay_score)}/${r.essay_max}` : <span className="warn">to mark</span>) : "—"}</td>
                <td>{r.submitted_at && r.total ? pct(r) + "%" : "—"}</td>
                <td>{fmtShort(r.submitted_at)}</td>
                <td className={r.tab_switches > 2 ? "warn" : ""}>{r.tab_switches}</td>
                <td className={r.tamper > 0 ? "warn" : ""}>{r.tamper}</td>
                <td><Link href={`/admin/attempt/${r.id}`}>View</Link></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={11} style={{ textAlign: "center", color: "#6b7a90" }}>No attempts yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
