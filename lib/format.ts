export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("ar-EG", { timeZone: "Africa/Cairo", dateStyle: "full", timeStyle: "short" }) : "";
export const fmtShort = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Cairo" }) : "—";
