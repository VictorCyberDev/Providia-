import { notFound } from "next/navigation";
import { courseBySlug } from "@/lib/learn/source";

/** Validates the lesson before the loading boundary streams, so an unknown lesson answers with a real HTTP 404. */
export default async function LessonLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string; lessonId: string }> }) {
  const { slug, lessonId } = await params;
  const course = courseBySlug(slug);
  if (!course?.modules.some((m) => m.lessons.some((l) => l.id === lessonId))) notFound();
  return children;
}
