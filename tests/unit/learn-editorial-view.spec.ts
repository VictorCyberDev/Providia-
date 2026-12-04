import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { validateAnyCourse } from "../../src/domain/learn/course";
import { lessonEditorialView } from "../../src/lib/learn/lesson-editorial";
import { contentHash, ensureVersion, type LearnDeps } from "../../src/lib/learn/service";

const cases = [
  ["behavioral-interviews", "results-and-reflection", "59fcb81817c7bc95427dbd2b58215daac601db6763292b2972df6f3a071a9489", "Check an interview claim"],
  ["negotiation", "concessions-and-packages", "e87b907c627ebdefb56b19f62652fa9cd2882b70b230fdf7a69953e9a12a3100", "Build three offers"],
  ["scholarship-application-mastery", "final-audit-and-submission", "1dc2dd93b74b61514ed9908f9749d45dfded9e0cc525b153ef7aebfc0766c98f", "fictional midnight crossover"],
] as const;

for (const [slug, lessonId, originalHash, workedTitle] of cases) {
  test(`editorial usage keeps the registered version hash: ${slug}`, async () => {
    const parsed = validateAnyCourse(JSON.parse(readFileSync(`content/courses/${slug}.json`, "utf8")));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const course = parsed.data;
    const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId)!;
    const original = structuredClone(lesson);
    const registerVersion: LearnDeps["store"]["registerVersion"] = async (snapshot) => snapshot.contentHash === originalHash;
    const policy = { store: { registerVersion } } as unknown as LearnDeps;
    await expect(ensureVersion(policy, course)).resolves.toBeUndefined();
    const display = lessonEditorialView(slug, course.version, lesson);
    expect(display.workedExample?.title).toContain(workedTitle);
    expect(display).not.toHaveProperty("checkpoint");
    const nextVersion = lessonEditorialView(slug, "2.0.0", lesson);
    expect(nextVersion.workedExample).toEqual(original.workedExample);
    expect(nextVersion.exercise).toEqual(original.exercise);
    expect(lessonEditorialView(slug, course.version, { ...lesson, id: "unknown-lesson" })).toEqual(nextVersion);
    if (display.workedExample) display.workedExample.steps.pop();
    expect(lessonEditorialView(slug, course.version, lesson).workedExample?.steps.length).toBeGreaterThanOrEqual(3);
    expect(lesson).toEqual(original);
    expect(contentHash(course)).toBe(originalHash);
    await expect(ensureVersion(policy, course)).resolves.toBeUndefined();
  });
}
