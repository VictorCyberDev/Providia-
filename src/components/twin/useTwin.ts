"use client";
import { useMemo } from "react";
import { DEMO_TODAY } from "@/data";
import { assembleTwin, type TwinState } from "@/domain/twin";
import { useStore, type State } from "@/lib/store";
import { buildTwinInput } from "@/lib/twin/input";
import type { TwinServerPayload } from "@/lib/twin/payload";

const selUser = (s: State) => s.user;
const selProfile = (s: State) => s.profile;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;
const selApps = (s: State) => s.applications;
const selLetters = (s: State) => s.letters;
const selSaved = (s: State) => s.saved;
const selHidden = (s: State) => s.hidden;
const selPersonalise = (s: State) => s.consents.personalise.on;
const selNotices = (s: State) => s.notices;

/**
 * The learner's Twin: the server's read models for the signed-in learner, joined in the browser with the saved items, applications, vault and
 * profile that live on this device, then assembled by the pure assembler. Nothing here is sent anywhere or stored.
 */
export function useTwin(server: TwinServerPayload): TwinState {
  const user = useStore(selUser);
  const profile = useStore(selProfile);
  const vault = useStore(selVault);
  const cv = useStore(selCv);
  const applications = useStore(selApps);
  const letters = useStore(selLetters);
  const saved = useStore(selSaved);
  const hidden = useStore(selHidden);
  const personalise = useStore(selPersonalise);
  const notices = useStore(selNotices);
  return useMemo(
    () => assembleTwin(buildTwinInput({ server, now: new Date(), today: DEMO_TODAY, store: { profile, vault, applications, letters, saved, hidden, cv, personalise, notices, fullName: user?.fullName ?? null } })),
    [server, profile, vault, applications, letters, saved, hidden, cv, personalise, notices, user?.fullName],
  );
}
