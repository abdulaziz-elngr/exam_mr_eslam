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
