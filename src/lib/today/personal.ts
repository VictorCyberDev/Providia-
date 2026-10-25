import { DEMO_TODAY } from "@/data";
import { compilePersonalToday, type PersonalEdition, type TodayContext } from "@/domain/today/personal";
import { liveNewsroom } from "./public";
import { loadNewsroomInput } from "./source";

/**
 * The personalised read model, compiled per request on the server from the public newsroom compile and ONE person's allowlisted
 * context. Nothing is stored, logged or cached per person (the public compile is cached by date; the personalisation is not).
 */
export function personalEdition(ctx: TodayContext, date: string = DEMO_TODAY): PersonalEdition {
  return compilePersonalToday(loadNewsroomInput(date), liveNewsroom(date), ctx);
}
