"use client";
import type { ReviewQ, Answers } from "@/lib/types";
import AnswerView from "./AnswerView";

export type ReviewData = {
  title: string; studentName: string; studentCode: string; questions: ReviewQ[];
  attempts: { no: number; score: number; total: number; essayScore: number | null }[]; bestNo: number | null; answers: Answers;
};

export default function Review({ d }: { d: ReviewData }) {
  return (
    <div className="wrap">
      <div className="card" style={{ padding: 22, marginBottom: 16 }}>
        <img src="/logo.png" alt="Step Forward" style={{ height: 52, mixBlendMode: "multiply" }} />
        <h1 style={{ textAlign: "left", marginTop: 8 }}>{d.title}</h1>
        <p className="sub ar" style={{ textAlign: "right", margin: "4px 0 12px" }}>{d.studentName} · {d.studentCode} — الامتحان خلص، دي الإجابات الصحيحة 👇</p>
        {d.attempts.length ? (
          <div className="att ar">
            {d.attempts.map((a) => (
              <div key={a.no} className={"att-i" + (a.no === d.bestNo ? " best" : "")}>
                <small>المحاولة {a.no}{a.no === d.bestNo ? " ⭐ الأفضل" : ""}</small>
                <b>{a.score}/{a.total}</b>
                {a.essayScore != null && <small>+ كتابة {Number(a.essayScore)}</small>}
              </div>
            ))}
          </div>
        ) : <p className="muted ar">ما دخلتش الامتحان. دي الإجابات النموذجية.</p>}
        {d.bestNo && <p className="hint ar" style={{ marginTop: 10 }}>إجاباتك المعروضة تحت هي من أفضل محاولة (المحاولة {d.bestNo}).</p>}
      </div>

      {d.questions.map((q, i) => {
        const prev = i > 0 ? d.questions[i - 1] : null;
        return (
          <div key={q.id} className="card" style={{ padding: 20, marginBottom: 12 }}>
            {q.section && (i === 0 || q.section !== prev?.section) && <span className="sec">{q.section}</span>}
            {q.passage && (!prev || prev.passage !== q.passage) && <div className="passage">{q.passage}</div>}
            <div className="qn">Question {i + 1}</div>
            <p className="qp" dir="auto" style={{ whiteSpace: "pre-wrap" }}>{q.prompt}</p>
            <AnswerView q={q} v={d.answers[String(q.id)]} />
          </div>
        );
      })}
    </div>
  );
}
