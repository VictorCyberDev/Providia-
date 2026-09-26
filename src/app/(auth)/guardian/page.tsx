import { redirect } from "next/navigation";

/** Everyone gets the same account whatever their age, so there is no separate age or guardian step. */
export default function Page() {
  redirect("/onboarding");
}
