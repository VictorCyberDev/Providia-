import { expect, test } from "@playwright/test";
import { buildUserContext } from "../../src/domain/context/build";
import { educationCountryConflict, located, locatedFromLegacy, mergeLocated, needsEducationCountryConfirmation } from "../../src/domain/context/location";
import { essentialMatchingInputs, optionalFromLegacyConsents } from "../../src/domain/context/essential";
import { applyIpHint, applyUserCorrection, contextPayload, educationCountryNeedsConfirmation, hydrateFromServer, mergeRemoteProfile } from "../../src/lib/profile-context";
import { intelProfileOf } from "../../src/lib/intel/profile";
import { ctxOf, profileOf, STUDENTS } from "./context-fixture";

test.describe("location provenance", () => {
  test("a confirmed fact is never overwritten by an IP guess (VPN / travel)", () => {
    const cur = located("NG", "signup", "confirmed");
    expect(mergeLocated(cur, located("DE", "ip", "confirmed"))?.value).toBe("NG");
    expect(mergeLocated(cur, located("DE", "ip", "inferred"))?.value).toBe("NG");
  });
  test("an IP source can never claim to be confirmed", () => {
    expect(located("DE", "ip", "confirmed").confidence).toBe("inferred");
  });
  test("the person's own correction always wins, even over confirmed data", () => {
    expect(mergeLocated(located("NG", "signup", "confirmed"), located("GH", "user", "confirmed"))?.value).toBe("GH");
  });
  test("an IP hint can fill a gap, and replace another unconfirmed guess", () => {
    expect(mergeLocated(null, located("KE", "ip", "inferred"))?.value).toBe("KE");
    expect(mergeLocated(located("KE", "ip", "inferred"), located("UG", "ip", "inferred"))?.value).toBe("UG");
  });
  test("invalid codes are ignored", () => {
    expect(mergeLocated(located("NG", "user", "confirmed"), { value: "nigeria", source: "user", confidence: "confirmed" })?.value).toBe("NG");
  });
  test("legacy country: a typed pick is confirmed, an untouched IP prefill is a hint to confirm", () => {
    expect(locatedFromLegacy("NG", "manual")?.confidence).toBe("confirmed");
    expect(needsEducationCountryConfirmation(locatedFromLegacy("NG", "ip"))).toBe(true);
    expect(needsEducationCountryConfirmation(locatedFromLegacy("NG", "manual"))).toBe(false);
  });
  test("education country vs institution country is flagged, never silently chosen", () => {
    expect(educationCountryConflict(located("NG", "user", "confirmed"), "GH")).toEqual({ conflict: true, suggested: "GH" });
    expect(educationCountryConflict(located("NG", "user", "confirmed"), "NG").conflict).toBe(false);
  });
});

test.describe("country persistence (profile <-> server)", () => {
  test("sign-up country survives: payload carries it, with signup provenance", () => {
    const p = profileOf({ country: "NG", countrySource: "manual", locationFacts: { educationCountry: { source: "signup", confidence: "confirmed" } } });
    expect(contextPayload(p)).toEqual({ educationCountry: { value: "NG", source: "signup", confidence: "confirmed" } });
  });
  test("a legacy profile with only `country` still produces a safe payload", () => {
    expect(contextPayload(profileOf({ country: "GH", countrySource: "manual" }))).toEqual({ educationCountry: { value: "GH", source: "signup", confidence: "confirmed" } });
    expect(contextPayload(profileOf({ country: "GH", countrySource: "ip" }))).toEqual({ educationCountry: { value: "GH", source: "ip", confidence: "inferred" } });
    expect(contextPayload(profileOf({}))).toBeNull();
  });
  test("reload keeps the country: an empty remote value does not wipe the device's value", () => {
    const merged = mergeRemoteProfile(profileOf({ country: "NG", level: "undergraduate" }), { country: "", level: "" });
    expect(merged.country).toBe("NG");
    expect(merged.level).toBe("undergraduate");
  });
  test("a remote non-empty value still wins (the newer copy is taken)", () => {
    expect(mergeRemoteProfile(profileOf({ country: "NG" }), { country: "GH" }).country).toBe("GH");
  });
  test("another device receives the country from the server row", () => {
    const fresh = profileOf({});
    const got = hydrateFromServer(fresh, { country: "NG", level: "undergraduate", education_country: "NG", location_provenance: { educationCountry: { source: "signup", confidence: "confirmed" } } });
    expect(got.country).toBe("NG");
    expect(got.level).toBe("undergraduate");
    expect(got.locationFacts?.educationCountry).toMatchObject({ source: "signup", confidence: "confirmed" });
  });
  test("a server-side IP guess does not overwrite a confirmed local country", () => {
    const local = profileOf({ country: "NG", countrySource: "manual", locationFacts: { educationCountry: { source: "user", confidence: "confirmed" } } });
    const got = hydrateFromServer(local, { education_country: "DE", location_provenance: { educationCountry: { source: "ip", confidence: "inferred" } } });
    expect(got.country).toBe("NG");
  });
  test("user correction overrides IP detection, and a later IP hint cannot undo it", () => {
    let p = profileOf({ country: "DE", countrySource: "ip", locationFacts: { educationCountry: { source: "ip", confidence: "inferred" } } });
    p = applyUserCorrection(p, "educationCountry", "NG");
    expect(p.country).toBe("NG");
    expect(p.locationFacts?.educationCountry).toMatchObject({ source: "user", confidence: "confirmed" });
    p = applyIpHint(applyUserCorrection(p, "residenceCountry", "GB"), "FR");
    expect(p.residenceCountry).toBe("GB");
    expect(p.country).toBe("NG");
  });
  test("IP hint with nothing stored fills residence only, never the education country", () => {
    const p = applyIpHint(profileOf({}), "KE");
    expect(p.residenceCountry).toBe("KE");
    expect(p.country).toBe("");
  });
  test("existing accounts: an imported/inferred country is confirmed once, a typed one is not re-asked", () => {
    expect(educationCountryNeedsConfirmation(profileOf({ country: "NG", countrySource: "manual" }))).toBe(false);
    expect(educationCountryNeedsConfirmation(profileOf({ country: "NG", locationFacts: { educationCountry: { source: "imported", confidence: "inferred" } } }))).toBe(true);
    expect(educationCountryNeedsConfirmation(profileOf({}))).toBe(false);
  });
});

test.describe("canonical context", () => {
  test("citizenship, education and residence are separate concepts", () => {
    const c = ctxOf({ country: "GB", countrySource: "manual", citizenshipCountries: ["NG"], residenceCountry: "DE", locationFacts: { educationCountry: { source: "user", confidence: "confirmed" }, residenceCountry: { source: "user", confidence: "confirmed" }, citizenshipCountries: { source: "user", confidence: "confirmed" } } });
    expect(c.education.educationCountry?.value).toBe("GB");
    expect(c.identity.citizenshipCountries?.value).toEqual(["NG"]);
    expect(c.environment.residenceCountry?.value).toBe("DE");
  });
  test("a detected IP country is only a hint: it never becomes education or citizenship", () => {
    const c = ctxOf({}, { environment: { detectedCountry: "FR" } });
    expect(c.environment.detectedCountry).toBe("FR");
    expect(c.environment.residenceCountry?.confidence).toBe("inferred");
    expect(c.education.educationCountry).toBeNull();
    expect(c.identity.citizenshipCountries).toBeNull();
  });
  test("results keep the institution's vocabulary: NG -> CGPA /5, US -> GPA /4, no conversion", () => {
    expect(ctxOf(STUDENTS.nigerianUg).education.academicResult?.displayLabel).toBe("CGPA 4.2 / 5");
    expect(ctxOf(STUDENTS.usUg).education.academicResult?.displayLabel).toBe("GPA 3.4 / 4");
  });
  test("readiness says what is missing, in plain words", () => {
    const empty = ctxOf({});
    expect(empty.progress.readiness.canMatch).toBe(false);
    expect(empty.progress.readiness.missingForMatching).toEqual(["educationCountry", "level", "field"]);
    const ng = ctxOf(STUDENTS.nigerianUg);
    expect(ng.progress.readiness.canMatch).toBe(true);
    expect(ng.progress.readiness.canCheckAcademicEligibility).toBe(true);
  });
  test("saved ids and active applications and documents are read from the store", () => {
    const c = ctxOf(STUDENTS.usUg, { saved: [{ oppId: "a" }, "b"], applications: [{ id: "x", oppId: "a", status: "in-progress" }, { id: "y", oppId: "b", status: "submitted" }], vault: [{ type: "cv" }, { type: "cv" }] });
    expect(c.progress.savedOpportunityIds).toEqual(["a", "b"]);
    expect(c.progress.activeApplicationIds).toEqual(["x"]);
    expect(c.progress.documentsAvailable).toEqual(["cv"]);
  });
});

test.describe("essential vs optional personalisation", () => {
  test("the education profile powers matching with every optional switch off", () => {
    const p = profileOf({ ...STUDENTS.nigerianUg, goals: ["scholarship"], constraints: { destinations: ["GB"] } });
    const off = intelProfileOf(p, false);
    expect(off.fields).toEqual(["science"]);
    expect(off.course).toBe("Biotechnology");
    expect(off.cgpa).toEqual({ value: 4.2, scale: 5 });
    expect(off.goals).toEqual(["scholarship"]);
    expect(off.constraints).toEqual({ destinations: ["GB"] });
  });
  test("essential inputs come from the context, independent of consent", () => {
    const e = essentialMatchingInputs(ctxOf(STUDENTS.nigerianUg));
    expect(e).toMatchObject({ country: "NG", level: "undergraduate", course: "Biotechnology" });
  });
  test("optional capabilities start off and are never switched on by the legacy flag alone", () => {
    const o = optionalFromLegacyConsents({ personalise: { on: false }, aiProfile: { on: false }, anonImprove: { on: false } });
    expect(Object.values(o).every((v) => v === false)).toBe(true);
    expect(optionalFromLegacyConsents({ personalise: { on: true } }).marketing).toBe(false);
  });
});

test.describe("country semantics (phone, education, citizenship, residence, IP)", () => {
  const confirmed = { source: "user" as const, confidence: "confirmed" as const };
  test("Nigeria phone + UK education: dialling country never becomes the education country", () => {
    // Sign-up stores the suggestion as inferred; the phone country is not part of the profile's location facts at all.
    const p = profileOf({ phone: "+2348012345678", country: "GB", countrySource: "ip", locationFacts: { educationCountry: { source: "signup", confidence: "inferred" } } });
    expect(ctxOf(p).education.educationCountry).toMatchObject({ value: "GB", confidence: "inferred" });
    expect(educationCountryNeedsConfirmation(p)).toBe(true);
    const c = applyUserCorrection(p, "educationCountry", "GB");
    expect(c.country).toBe("GB");
    expect(c.phone).toBe("+2348012345678");
    expect(educationCountryNeedsConfirmation(c)).toBe(false);
  });
  test("UK phone + Nigeria education", () => {
    const p = applyUserCorrection(profileOf({ phone: "+447700900123" }), "educationCountry", "NG");
    expect(ctxOf(p).education.educationCountry?.value).toBe("NG");
    expect(p.phone.startsWith("+44")).toBe(true);
  });
  test("US residence + Nigeria education + dual citizenship stay separate", () => {
    let p = applyUserCorrection(applyUserCorrection(profileOf({}), "educationCountry", "NG"), "residenceCountry", "US");
    p = { ...p, citizenshipCountries: ["NG", "GB"], locationFacts: { ...p.locationFacts, citizenshipCountries: confirmed } };
    const c = ctxOf(p);
    expect(c.education.educationCountry?.value).toBe("NG");
    expect(c.environment.residenceCountry?.value).toBe("US");
    expect(c.identity.citizenshipCountries?.value).toEqual(["NG", "GB"]);
    expect(contextPayload(p)).toMatchObject({ citizenshipCountries: { value: ["NG", "GB"] }, residenceCountry: { value: "US" }, educationCountry: { value: "NG" } });
  });
  test("VPN or travel: an IP hint never replaces any stored education or residence fact", () => {
    let p = applyUserCorrection(profileOf({}), "educationCountry", "NG");
    p = applyUserCorrection(p, "residenceCountry", "NG");
    for (const c of ["DE", "FR", "US"]) p = applyIpHint(p, c);
    expect(p.country).toBe("NG");
    expect(p.residenceCountry).toBe("NG");
  });
  test("even an unconfirmed sign-up suggestion is not replaced by an IP hint", () => {
    const sug = located("GB", "signup", "inferred");
    expect(mergeLocated(sug, located("DE", "ip", "inferred"))?.value).toBe("GB");
    expect(mergeLocated(located("DE", "ip", "inferred"), located("FR", "ip", "inferred"))?.value).toBe("FR");
  });
  test("manually changing the education country takes effect and is confirmed", () => {
    const p = applyUserCorrection(applyUserCorrection(profileOf({}), "educationCountry", "NG"), "educationCountry", "GH");
    expect(p.country).toBe("GH");
    expect(p.locationFacts?.educationCountry).toMatchObject({ source: "user", confidence: "confirmed" });
  });
  test("the education country alone drives grading vocabulary (UK study, Nigerian phone)", () => {
    const c = ctxOf(profileOf({ phone: "+2348012345678", country: "GB", level: "postgraduate", locationFacts: { educationCountry: confirmed } }));
    expect(c.education.educationCountry?.value).toBe("GB");
  });
});
