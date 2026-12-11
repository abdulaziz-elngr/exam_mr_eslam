import { notFound } from "next/navigation";
import ExamApp from "@/components/ExamApp";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ExamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [e] = await db()`select slug, title, subtitle, duration_minutes, max_attempts, opens_at, closes_at
                          from online_exam.exams where slug = ${slug} and is_active`;
  if (!e) notFound();
  return (
    <ExamApp meta={{
      slug: e.slug, title: e.title, subtitle: e.subtitle, durationMinutes: e.duration_minutes, maxAttempts: e.max_attempts,
      opensAt: e.opens_at ? new Date(e.opens_at).toISOString() : null, closesAt: e.closes_at ? new Date(e.closes_at).toISOString() : null,
    }} />
  );
}
