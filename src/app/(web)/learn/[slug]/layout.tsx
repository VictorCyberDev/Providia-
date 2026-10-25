import { notFound } from "next/navigation";
import { courseBySlug } from "@/lib/learn/source";

/**
 * Validates the course before anything streams, so an unknown course is a real HTTP 404 (a page below a loading boundary would
 * answer 200 with a not-found body, which crawlers read as a soft 404).
 */
export default async function CourseLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  if (!courseBySlug((await params).slug)) notFound();
  return children;
}
