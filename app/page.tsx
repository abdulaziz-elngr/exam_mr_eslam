import Link from "next/link";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Home() {
  let exams: any[] = [];
  try { exams = await db()`select slug, title, subtitle, duration_minutes, max_attempts, closes_at from online_exam.exams where is_active order by slug`; } catch {}
  return (
    <div className="center"><div className="card login" style={{ maxWidth: 560 }}>
      <img src="/logo.png" alt="Step Forward English Teacher" />
      <h1>Step Forward · Online Exams</h1>
      <p className="sub ar">اختار امتحان سنتك الدراسية</p>
      {exams.map((e) => (
        <Link key={e.slug} href={`/e/${e.slug}`} className="exam-link">
          <b>{e.title}</b>
          <span className="ar">{e.duration_minutes} دقيقة · {e.max_attempts} محاولات{e.closes_at ? ` · لحد ${fmtDate(e.closes_at)}` : ""}</span>
        </Link>
      ))}
      {!exams.length && <p className="sub ar">مفيش امتحانات متاحة دلوقتي.</p>}
    </div></div>
  );
}
