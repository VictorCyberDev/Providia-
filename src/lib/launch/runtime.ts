import { groqFeedbackProvider } from "./interview-ai";
import type { InterviewDeps } from "./interview-service";
import { loadInterviews } from "./interviews";
import { supabaseLaunchStore } from "./supabase-store";

/** Production dependencies: Supabase store, the authored interview sets, the optional Groq feedback provider. */
export function launchDeps(): InterviewDeps {
  return { store: supabaseLaunchStore(), sets: () => loadInterviews().sets, ai: groqFeedbackProvider(), now: () => new Date() };
}
