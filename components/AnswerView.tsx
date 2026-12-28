import type { ReviewQ, Ans } from "@/lib/types";
import { essayParts, norm } from "@/lib/types";

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s) + (/[.!?]$/.test(s) ? "" : ".");

export default function AnswerView({ q, v }: { q: ReviewQ; v: Ans | undefined }) {
  return (
    <>
      <Answer q={q} v={v} />
      {q.key?.explain && <p className="explain ar" dir="rtl">💡 {q.key.explain}</p>}
    </>
  );
}

// Shows one question with the student's answer and the correct answer. Pure component (used by the student review and the admin).
function Answer({ q, v }: { q: ReviewQ; v: Ans | undefined }) {
  if (q.type === "mcq") {
    return (
      <div>
        {q.options?.map((o, i) => {
          const multi = !!q.data?.multi;
          const isC = multi ? !!q.key?.correct?.includes(i) : i === q.correct, isS = multi ? Array.isArray(v) && v.includes(i) : v === i;
          return (
            <div key={i} className={"av-opt" + (isC ? " ok" : isS ? " bad" : "")}>
              <b>{"ABCDE"[i]}</b><span dir="auto">{o}</span>
              {isC && <i>✓ الإجابة الصحيحة{isS ? " (إجابتك)" : ""}</i>}
              {isS && !isC && <i>✗ إجابتك</i>}
            </div>
          );
        })}
        {(Array.isArray(v) ? !v.length : typeof v !== "number") && <p className="muted ar">ما جاوبتش على السؤال ده.</p>}
      </div>
    );
  }

  if (q.type === "rewrite") {
    const tiles: string[] = q.data.tiles;
    const idx = Array.isArray(v) ? v : [];
    const mine = idx.map((i) => tiles[i]).join(" ");
    const ok = mine && (q.key?.accepted ?? []).some((a: string) => norm(a) === norm(mine));
    return (
      <div>
        <div className="rw-src" dir="ltr"><span>{q.data.source}</span> <b className="kw">{q.data.keyword}</b></div>
        <p className={"av-line " + (ok ? "ok" : "bad")} dir="ltr">{mine ? `${ok ? "✓" : "✗"} ${cap(mine)}` : "—"}</p>
        {!ok && <p className="av-line ok" dir="ltr">✓ {(q.key?.accepted ?? []).map(cap).join("  /  ")}</p>}
        {!mine && <p className="muted ar">ما جاوبتش على السؤال ده.</p>}
      </div>
    );
  }

  if (q.type === "cloze") {
    const blanks: { hint: string; options: string[] }[] = q.data.blanks;
    const correct: number[] = q.key?.correct ?? [];
    const vals = Array.isArray(v) ? v : [];
    return (
      <div className="cloze" dir="ltr">
        {(q.data.text as string).split(/(\{\d+\})/).map((p, k) => {
          const m = p.match(/^\{(\d+)\}$/);
          if (!m) return <span key={k}>{p}</span>;
          const b = Number(m[1]) - 1, mine = vals[b], ok = mine === correct[b];
          return (
            <span key={k} className={"av-blank " + (ok ? "ok" : "bad")}>
              {mine >= 0 ? blanks[b].options[mine] : "—"}
              {!ok && <small> → {blanks[b].options[correct[b]]}</small>}
            </span>
          );
        })}
      </div>
    );
  }

  // essay
  const parts = essayParts(q, v);
  const outline: string[] | null = q.data.outline ?? null;
  const any = parts.some((p) => p.trim());
  return (
    <div>
      {any ? parts.map((p, i) => p.trim() && (
        <div key={i}>
          {outline && <div className="muted ar" style={{ fontSize: 12 }}>{outline[i]}</div>}
          <p className="av-essay" dir="ltr">{p}</p>
        </div>
      )) : <p className="muted ar">ما كتبتش حاجة.</p>}
      {q.key?.model && <><div className="muted ar" style={{ marginTop: 10 }}>نموذج إجابة:</div><p className="av-essay model" dir="auto">{q.key.model}</p></>}
    </div>
  );
}
