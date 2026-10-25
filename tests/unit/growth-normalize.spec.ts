import { expect, test } from "@playwright/test";
import { inferStage, normaliseDemandObject, normaliseTerm } from "../../src/domain/growth/normalize";

test.describe("growth: deterministic demand normalisation", () => {
  test("variants of the same question collapse to one key", () => {
    const variants = ["Chevening deadline", "deadline for the Chevening!", "  CHEVENING   Deadlines ", "chevening deadlines?", "What is the chevening deadline"];
    const keys = new Set(variants.map((v) => normaliseTerm(v).key));
    expect(keys.size).toBe(1);
    expect([...keys][0]).toBe("chevening deadline");
  });

  test("accents, punctuation and token order do not matter", () => {
    expect(normaliseTerm("Bourse études Zürich").key).toBe(normaliseTerm("zurich etudes bourse").key);
    expect(normaliseTerm("visa, UK student").key).toBe(normaliseTerm("student visa uk").key);
  });

  test("geography is extracted with aliases, including multi-word names", () => {
    expect(normaliseTerm("scholarships in the UK").geography).toBe("united-kingdom");
    expect(normaliseTerm("study in United States").geography).toBe("united-states");
    expect(normaliseTerm("South Africa masters").geography).toBe("south-africa");
    expect(normaliseTerm("scholarships in the UK").tokens).not.toContain("uk");
    expect(normaliseTerm("cv tips").geography).toBeNull();
  });

  test("lifecycle stage inference is rule based and unknown stays unknown", () => {
    expect(inferStage("chevening deadline")).toBe("apply");
    expect(inferStage("am i eligible for daad")).toBe("evaluate");
    expect(inferStage("ielts tips")).toBe("prepare");
    expect(inferStage("uk student visa")).toBe("arrive");
    expect(inferStage("qwerty zxcv")).toBe("unknown");
  });

  test("the same demand dedupes; a real difference in a dimension stays separate", () => {
    const a = normaliseDemandObject({ text: "Chevening deadline" })!;
    const b = normaliseDemandObject({ text: "deadline for the chevening?" })!;
    expect(a.dedupe_key).toBe(b.dedupe_key);
    const uk = normaliseDemandObject({ text: "masters scholarships uk" })!;
    const de = normaliseDemandObject({ text: "masters scholarships germany" })!;
    expect(uk.dedupe_key).not.toBe(de.dedupe_key);
    const aud = normaliseDemandObject({ text: "Chevening deadline", audience: "Nigerian Students" })!;
    expect(aud.dedupe_key).not.toBe(a.dedupe_key);
    expect(aud.audience).toBe("nigerian-students");
  });

  test("dimensions we do not know are 'unknown', never guessed", () => {
    const o = normaliseDemandObject({ text: "cv tips" })!;
    expect(o).toMatchObject({ audience: "unknown", geography: "unknown", related_entity_type: "none", related_entity_id: null });
  });

  test("a term made only of stopwords or punctuation yields nothing", () => {
    expect(normaliseDemandObject({ text: "the of and ?!" })).toBeNull();
    expect(normaliseDemandObject({ text: "" })).toBeNull();
  });

  test("related entity is part of identity", () => {
    const a = normaliseDemandObject({ text: "opportunity chevening", relatedEntity: { type: "opportunity", id: "chevening-2026" } })!;
    const b = normaliseDemandObject({ text: "opportunity chevening", relatedEntity: { type: "opportunity", id: "daad-2026" } })!;
    expect(a.dedupe_key).not.toBe(b.dedupe_key);
    expect(a.related_entity_type).toBe("opportunity");
  });

  test("is pure: same input gives identical output across calls", () => {
    expect(normaliseDemandObject({ text: "Fully funded masters in Canada", observedCountry: "NG" })).toEqual(normaliseDemandObject({ text: "Fully funded masters in Canada", observedCountry: "NG" }));
  });
});
