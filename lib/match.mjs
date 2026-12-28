// Marks a short answer by how many ideas of the model answer it contains
const norm = (s) => " " + s.toLowerCase().replace(/[\u064B-\u0652]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .replace(/’/g, "'").replace(/[^a-z0-9\u0621-\u064A']+/g, " ").replace(/ (وال|بال|ال|و)(?=[\u0621-\u064A]{3})/g, " ") + " ";

export function matchRatio(answer, groups) {
  const text = norm(answer);
  const words = text.trim().split(" ").filter(Boolean);
  if (!words.length) return 0;
  // words shorter than 4 letters (no, not, yes) must match exactly, longer ones match by their start
  const has = (t) => { const w = norm(t).trim(); return text.includes(" " + w + (w.length < 4 ? " " : "")); };
  const hits = groups.filter((g) => g.split("|").some(has)).length;
  const ratio = Math.min(1, hits / Math.ceil(groups.length * 0.75)); // 3 of 4 ideas = full mark
  return words.length < 3 ? ratio / 2 : ratio; // a couple of loose keywords is not an answer
}
