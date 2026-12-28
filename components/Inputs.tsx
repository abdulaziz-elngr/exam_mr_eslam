"use client";
import { useRef, useState } from "react";
import type { Q } from "@/lib/types";
import { essayParts, countWords } from "@/lib/types";

/* ───────── Multiple choice ───────── */
export function McqInput({ q, value, onChange }: { q: Q; value?: number | number[]; onChange: (v: number | number[]) => void }) {
  const multi: number = q.data?.multi ?? 0;
  const picked = Array.isArray(value) ? value : [];
  const on = (i: number) => (multi ? picked.includes(i) : value === i);
  // choose-two: tapping again unselects; a third tap replaces the oldest choice
  const tap = (i: number) => onChange(!multi ? i : on(i) ? picked.filter((x) => x !== i) : [...picked, i].slice(-multi));
  return (
    <>
      {q.options?.map((o, i) => (
        <button key={i} type="button" className={"opt" + (on(i) ? " sel" : "")} onClick={() => tap(i)}>
          <b>{"ABCDE"[i]}</b><span dir="auto">{o}</span>
        </button>
      ))}
    </>
  );
}

/* ───────── Rewrite: tap the words in order (no typing) ───────── */
export function RewriteInput({ q, value, onChange }: { q: Q; value: number[]; onChange: (v: number[]) => void }) {
  const tiles: string[] = q.data.tiles;
  const add = (i: number) => !value.includes(i) && onChange([...value, i]);
  const removeAt = (pos: number) => onChange(value.filter((_, k) => k !== pos));
  return (
    <div className="rw">
      <div className="rw-src" dir="ltr"><span>{q.data.source}</span> <b className="kw">{q.data.keyword}</b></div>
      <div className="rw-slot" dir="ltr" aria-label="your answer">
        {value.length === 0 && <span className="ph ar">اضغط على الكلمات بالترتيب الصحيح عشان تكوّن الجملة ↓</span>}
        {value.map((i, pos) => (
          <button key={pos} type="button" className="tile on" title="اضغط للحذف" onClick={() => removeAt(pos)}>{tiles[i]}</button>
        ))}
        {value.length > 0 && <span className="dot">.</span>}
      </div>
      <div className="rw-pool" dir="ltr">
        {tiles.map((t, i) => (
          <button key={i} type="button" className={"tile" + (value.includes(i) ? " used" : "")} disabled={value.includes(i)} onClick={() => add(i)}>{t}</button>
        ))}
      </div>
      <div className="rw-tools ar">
        <button type="button" className="mini" disabled={!value.length} onClick={() => onChange(value.slice(0, -1))}>↶ تراجع</button>
        <button type="button" className="mini" disabled={!value.length} onClick={() => onChange([])}>✕ مسح الكل</button>
        <span className="hint">الحروف الكبيرة وعلامات الترقيم مش بتفرق — بس ترتيب الكلمات.</span>
      </div>
    </div>
  );
}

/* ───────── Cloze: pick the right word inside the text ───────── */
export function ClozeInput({ q, value, onChange }: { q: Q; value: number[]; onChange: (v: number[]) => void }) {
  const blanks: { hint: string; options: string[] }[] = q.data.blanks;
  const vals = blanks.map((_, i) => (typeof value[i] === "number" ? value[i] : -1));
  const parts = (q.data.text as string).split(/(\{\d+\})/);
  return (
    <div className="cloze" dir="ltr">
      {parts.map((p, k) => {
        const m = p.match(/^\{(\d+)\}$/);
        if (!m) return <span key={k}>{p}</span>;
        const b = Number(m[1]) - 1;
        return (
          <span key={k} className="blank">
            <sup>{b + 1}</sup>
            <select value={vals[b]} className={vals[b] >= 0 ? "filled" : ""} onChange={(e) => { const n = [...vals]; n[b] = Number(e.target.value); onChange(n); }}>
              <option value={-1}>{blanks[b].hint || "…"}</option>
              {blanks[b].options.map((o, i) => <option key={i} value={i}>{o}</option>)}
            </select>
          </span>
        );
      })}
    </div>
  );
}

/* ───────── Writing helper ───────── */
const DEFAULT_STARTERS = [
  { label: "فتح الموضوع", items: ["In my opinion,", "Nowadays,", "It is often said that", "Many people believe that"] },
  { label: "إضافة فكرة", items: ["Firstly,", "Secondly,", "Moreover,", "In addition,", "For example,"] },
  { label: "تضاد", items: ["However,", "On the other hand,", "Despite this,", "Although"] },
  { label: "نتيجة", items: ["Therefore,", "As a result,", "Consequently,"] },
  { label: "الخاتمة", items: ["In conclusion,", "To sum up,", "All in all,"] },
];
const PUNCT = [".", ",", "?", "!", "'", '"', ":", ";", "-", "(", ")"];

// same-length fixes only (so the cursor never moves): capital after ". " and a lone "i" → "I"
const autoFix = (s: string) =>
  s.replace(/(^|[.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/(^|\s)i(?=[\s',.!?])/g, (_, a) => a + "I");

export function EssayInput({ q, value, onChange }: { q: Q; value: string; onChange: (v: string) => void }) {
  const outline: string[] | null = q.data.outline ?? null;
  const parts = essayParts(q, value);
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [cat, setCat] = useState(0);
  const starters: { label: string; items: string[] }[] = q.data.starters ?? DEFAULT_STARTERS;
  const vocab: string[] = q.data.vocab ?? [];
  const min: number | null = q.data.minWords, max: number | null = q.data.maxWords;
  const [full, setFull] = useState(false);
  const ar = q.data.lang === "ar";
  const helpers = !ar && (!min || min >= 100);
  const words = parts.reduce((s, p) => s + countWords(p), 0);
  const state = max && words > max ? "over" : min && words >= min ? "ok" : "low";

  const commit = (next: string[]) => onChange(outline ? JSON.stringify(next) : next[0]);
  const setPart = (i: number, v: string) => { const n = [...parts]; n[i] = v; commit(n); };

  const insert = (text: string) => {
    const el = refs.current[active];
    const cur = parts[active] ?? "";
    const s = el?.selectionStart ?? cur.length, e = el?.selectionEnd ?? cur.length;
    const before = cur.slice(0, s), after = cur.slice(e);
    const needSpace = before.length > 0 && !/\s$/.test(before) && !/^[.,?!:;')]/.test(text);
    const add = (needSpace ? " " : "") + text + (/^[.,?!:;')\-]$/.test(text) || text === "(" ? "" : " ");
    const v = autoFix(before + add + after);
    setPart(active, v);
    const pos = (before + add).length;
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(pos, pos); });
  };

  return (
    <div className={"essay" + (full ? " full" : "")}>
      <button type="button" className="btn navy block ar" onClick={() => setFull(!full)}>{full ? "✓ تم، رجوع للسؤال" : "✍️ افتح شاشة الكتابة"}</button>
      {full && <p className="e-q" dir="auto">{q.prompt}</p>}
      {min ? <div className="e-meter"><i style={{ width: `${Math.min(100, (words / min) * 100)}%` }} /></div> : null}
      <div className="e-bar">
        <span className={"wc " + state}>{words} كلمة{min ? ` من ${min}${max ? "–" + max : ""}` : ""}{min && words >= min ? " ✓" : ""}</span>
        <span className="hint ar">اضغط على أي جملة جاهزة تتكتب مكان المؤشر ✍️</span>
      </div>

      {helpers && <>
      <div className="chips-tabs ar">
        {starters.map((c, i) => (
          <button key={i} type="button" className={"tab" + (cat === i ? " on" : "")} onClick={() => setCat(i)}>{c.label}</button>
        ))}
        {vocab.length > 0 && <button type="button" className={"tab" + (cat === -1 ? " on" : "")} onClick={() => setCat(-1)}>كلمات مفيدة</button>}
      </div>
      <div className="chips" dir="ltr">
        {(cat === -1 ? vocab : starters[cat]?.items ?? []).map((t) => (
          <button key={t} type="button" className="chip" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(t)}>{t}</button>
        ))}
      </div>

      </>}
      {parts.map((p, i) => (
        <div key={i} className={"sect" + (active === i ? " act" : "")}>
          {outline && <div className="sect-h ar"><i>{i + 1}</i>{outline[i]}</div>}
          <textarea
            ref={(el) => { refs.current[i] = el; }}
            dir={ar ? "rtl" : "ltr"} rows={outline ? 4 : min && min < 100 ? 5 : 10} value={p} spellCheck={false} autoCapitalize="sentences" autoCorrect="on" autoComplete="off" enterKeyHint="enter"
            placeholder={ar ? "اكتب الترجمة هنا…" : "Write your answer here…"}
            onFocus={() => setActive(i)}
            onPaste={(e) => e.preventDefault()}
            onChange={(e) => {
              const el = e.target, pos = el.selectionStart;
              setPart(i, autoFix(el.value));
              requestAnimationFrame(() => { try { el.setSelectionRange(pos, pos); } catch {} });
            }}
          />
        </div>
      ))}

      {helpers && <div className="punct" dir="ltr">
        {PUNCT.map((c) => (
          <button key={c} type="button" className="pk" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(c)}>{c}</button>
        ))}
      </div>}
      <div className="hint ar" style={{ marginTop: 8 }}>أول حرف في الجملة و I بيتكتبوا كبار أوتوماتيك. اللصق (Paste) متقفّل في الامتحان.</div>
    </div>
  );
}
