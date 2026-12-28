import { matchRatio } from "./match.mjs";
import { norm, essayText, countWords, type Ans, type QType } from "./types";

export type GQ = { id: number; type: QType; correct: number | null; points: number; data: any; key: any };

// Grade one question. `max` counts only for auto-graded types; essays are marked by the teacher.
export function gradeOne(q: GQ, a: unknown): { got: number; max: number; manual: number; clean?: Ans } {
  if (q.type === "mcq" && q.data?.multi) {
    const right: number[] = q.key?.correct ?? [];
    const picked = Array.isArray(a) ? [...new Set(a as number[])].filter((i) => Number.isInteger(i) && i >= 0).slice(0, q.data.multi) : [];
    const got = (q.points * picked.filter((i) => right.includes(i)).length) / Math.max(1, right.length);
    return { got, max: q.points, manual: 0, clean: picked.length ? picked : undefined };
  }
  if (q.type === "mcq") {
    const ok = typeof a === "number";
    return { got: ok && a === q.correct ? q.points : 0, max: q.points, manual: 0, clean: ok ? (a as number) : undefined };
  }
  if (q.type === "rewrite") {
    const tiles: string[] = q.data?.tiles ?? [];
    const idx = Array.isArray(a) ? (a as unknown[]).filter((i): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < tiles.length) : [];
    const uniq = [...new Set(idx)];
    const text = norm(uniq.map((i) => tiles[i]).join(" "));
    const ok = text.length > 0 && (q.key?.accepted ?? []).some((x: string) => norm(x) === text);
    return { got: ok ? q.points : 0, max: q.points, manual: 0, clean: uniq.length ? uniq : undefined };
  }
  if (q.type === "cloze") {
    const correct: number[] = q.key?.correct ?? [];
    const per = q.points / Math.max(1, correct.length);
    const arr = Array.isArray(a) ? (a as unknown[]) : [];
    const clean = correct.map((_, i) => (Number.isInteger(arr[i]) ? (arr[i] as number) : -1));
    const got = clean.reduce((s, v, i) => s + (v === correct[i] ? per : 0), 0);
    return { got, max: q.points, manual: 0, clean: clean.some((v) => v >= 0) ? clean : undefined };
  }
  // essay
  const s = typeof a === "string" ? a.slice(0, 8000) : "";
  const clean = s.trim() ? s : undefined;
  if (!q.data?.auto) return { got: 0, max: 0, manual: q.points, clean };
  // Auto mark by length: full mark at minWords or more, proportional below it
  const ratio = q.key?.kw
    ? matchRatio(essayText(q, s), q.key.kw)
    : Math.min(1, countWords(essayText(q, s)) / Math.max(1, q.data.minWords ?? 1));
  return { got: Math.round(q.points * ratio * 100) / 100, max: q.points, manual: 0, clean };
}

export function grade(questions: GQ[], answers: Record<string, unknown>) {
  let score = 0, total = 0, manual = 0;
  const clean: Record<string, Ans> = {};
  for (const q of questions) {
    const r = gradeOne(q, answers[String(q.id)]);
    score += r.got; total += r.max; manual += r.manual;
    if (r.clean !== undefined) clean[String(q.id)] = r.clean;
  }
  return { score: Math.round(score), total, manual, clean };
}

// Keep only well-formed answers (used for autosave)
export function sanitize(answers: unknown) {
  const out: Record<string, Ans> = {};
  if (answers && typeof answers === "object") {
    for (const [k, v] of Object.entries(answers as Record<string, unknown>)) {
      if (!/^\d+$/.test(k)) continue;
      if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 10) out[k] = v;
      else if (typeof v === "string") out[k] = v.slice(0, 8000);
      else if (Array.isArray(v) && v.length <= 40 && v.every((x) => Number.isInteger(x) && x >= -1 && x < 100)) out[k] = v as number[];
    }
  }
  return out;
}
