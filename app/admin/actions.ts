"use server";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, adminToken } from "@/lib/auth";

const h = (s: string) => crypto.createHash("sha256").update(s).digest();

export async function login(formData: FormData) {
  const pw = String(formData.get("password") ?? "");
  const real = process.env.ADMIN_PASSWORD ?? "";
  if (real && crypto.timingSafeEqual(h(pw), h(real))) {
    (await cookies()).set(COOKIE, adminToken(), {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: 60 * 60 * 8,
    });
    redirect("/admin");
  }
  redirect("/admin?error=1");
}

export async function logout() {
  (await cookies()).delete({ name: COOKIE, path: "/admin" });
  redirect("/admin");
}

export async function setEssayScore(formData: FormData) {
  const { isAdmin } = await import("@/lib/auth");
  const { db } = await import("@/lib/db");
  const { revalidatePath } = await import("next/cache");
  if (!(await isAdmin())) redirect("/admin");
  const id = String(formData.get("id") ?? "");
  const max = Number(formData.get("max") ?? 0);
  const raw = String(formData.get("score") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const n = raw === "" ? null : Math.min(Math.max(Number(raw), 0), max || 100);
  if (n !== null && Number.isNaN(n)) return;
  await db()`update online_exam.results set essay_score = ${n} where id = ${id}`;
  revalidatePath(`/admin/attempt/${id}`);
  revalidatePath("/admin");
}

export async function saveSchedule(formData: FormData) {
  const { isAdmin } = await import("@/lib/auth");
  const { db } = await import("@/lib/db");
  const { revalidatePath } = await import("next/cache");
  if (!(await isAdmin())) redirect("/admin");
  const get = (k: string) => String(formData.get(k) ?? "");
  const opens = get("opens"), closes = get("closes");
  const minutes = Math.round(Number(get("minutes"))), attempts = Math.round(Number(get("attempts")));
  const re = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  if (!re.test(opens) || !re.test(closes) || closes <= opens) redirect("/admin?error=dates");
  if (!(minutes >= 1 && minutes <= 600 && attempts >= 1 && attempts <= 10)) return;
  await db()`update online_exam.exams set opens_at = ${opens}::timestamp at time zone 'Africa/Cairo',
    closes_at = ${closes}::timestamp at time zone 'Africa/Cairo', duration_minutes = ${minutes}, max_attempts = ${attempts}
    where slug = ${get("slug")}`;
  revalidatePath("/admin");
}

// Lets one student take one exam again: removes all of their attempts for that exam
export async function resetStudent(formData: FormData) {
  const { isAdmin } = await import("@/lib/auth");
  const { db } = await import("@/lib/db");
  const { revalidatePath } = await import("next/cache");
  if (!(await isAdmin())) redirect("/admin");
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await db()`delete from online_exam.results r using online_exam.results t
    where t.id = ${id} and r.exam_id = t.exam_id and r.student_id = t.student_id`;
  revalidatePath("/admin");
}
