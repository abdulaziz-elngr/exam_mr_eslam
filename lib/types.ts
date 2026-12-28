// Types + helpers shared by server and client (no server-only imports here).
export type QType = "mcq" | "rewrite" | "cloze" | "essay";
export type Ans = number | string | number[];
export type Answers = Record<string, Ans>;

export type Q = {
  id: number; position: number; type: QType; section: string | null; passage: string | null;
  prompt: string; options: string[] | null; points: number; data: any;
};
// Question with the answer key (only ever sent after the exam window is closed, or to the admin)
export type ReviewQ = Q & { correct: number | null; key: any };

// Lower-case, strip punctuation, collapse spaces: used to compare rewritten sentences
export const norm = (s: string) =>
  s.toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9'\s]/g, " ").replace(/\s+/g, " ").trim();

// Essays with an outline are stored as a JSON array (one string per section); otherwise plain text
export function essayParts(q: { data: any }, v: unknown): string[] {
  const outline: string[] | undefined = q.data?.outline;
  const s = typeof v === "string" ? v : "";
  if (!outline) return [s];
  try {
    const a = JSON.parse(s || "[]");
    if (Array.isArray(a)) return outline.map((_, i) => String(a[i] ?? ""));
  } catch {}
  return outline.map(() => "");
}
export const essayText = (q: { data: any }, v: unknown) => essayParts(q, v).filter((x) => x.trim()).join("\n\n");
export const countWords = (s: string) => (s.trim().match(/\S+/g) ?? []).length;

export function isAnswered(q: { type: QType; data: any }, v: Ans | undefined): boolean {
  if (v === undefined || v === null) return false;
  if (q.type === "mcq" && q.data?.multi) return Array.isArray(v) && v.length === q.data.multi;
  if (q.type === "mcq") return typeof v === "number";
  if (q.type === "rewrite") return Array.isArray(v) && v.length > 0;
  if (q.type === "cloze") return Array.isArray(v) && v.some((x) => x >= 0);
  return typeof v === "string" && essayText(q, v).trim().length > 0;
}
