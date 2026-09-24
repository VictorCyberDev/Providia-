/**
 * CGPA maths. Nigerian 5-point scale: A5 B4 C3 D2 E1 F0. 4.0 scale: A4 B3 C2 D1 F0 (no E).
 * We store the raw value and its scale exactly as the school reports it; conversions are "a guide" only (n16).
 */
export type Scale = 4 | 5;
export type Grade = "A" | "B" | "C" | "D" | "E" | "F";

export const GRADES: Record<Scale, Grade[]> = { 5: ["A", "B", "C", "D", "E", "F"], 4: ["A", "B", "C", "D", "F"] };
export const POINTS: Record<Scale, Record<Grade, number>> = {
  5: { A: 5, B: 4, C: 3, D: 2, E: 1, F: 0 },
  4: { A: 4, B: 3, C: 2, D: 1, E: 0, F: 0 },
};
/** Typical score bands, shown in the grade picker to help people choose. */
export const BANDS: Record<Scale, Record<Grade, string>> = {
  5: { A: "70–100", B: "60–69", C: "50–59", D: "45–49", E: "40–44", F: "0–39" },
  4: { A: "70–100", B: "60–69", C: "50–59", D: "45–49", E: "—", F: "0–44" },
};

export interface Course {
  id: string;
  code: string;
  units: number;
  grade: Grade | null;
}
export interface Semester {
  id: string;
  label: string; // "400 level · 1st semester"
  courses: Course[];
}

export function gpa(courses: Course[], scale: Scale): { value: number | null; units: number } {
  let u = 0;
  let q = 0;
  for (const c of courses) {
    if (!c.grade || !(c.units > 0)) continue;
    u += c.units;
    q += c.units * POINTS[scale][c.grade];
  }
  return { value: u ? q / u : null, units: u };
}

export function cgpa(sems: Semester[], scale: Scale) {
  return gpa(
    sems.flatMap((s) => s.courses),
    scale,
  );
}

/** Degree class for a CGPA on its own scale (common Nigerian bands). */
export function classOf(value: number | null, scale: Scale | number): { label: string; range: string } | null {
  if (value === null || Number.isNaN(value)) return null;
  const bands =
    scale === 5
      ? [
          { min: 4.5, label: "First Class", range: "4.50–5.00" },
          { min: 3.5, label: "Second Class Upper", range: "3.50–4.49" },
          { min: 2.4, label: "Second Class Lower", range: "2.40–3.49" },
          { min: 1.5, label: "Third Class", range: "1.50–2.39" },
          { min: 1.0, label: "Pass", range: "1.00–1.49" },
          { min: 0, label: "Below a pass", range: "0.00–0.99" },
        ]
      : [
          { min: 3.5, label: "First Class", range: "3.50–4.00" },
          { min: 3.0, label: "Second Class Upper", range: "3.00–3.49" },
          { min: 2.0, label: "Second Class Lower", range: "2.00–2.99" },
          { min: 1.0, label: "Third Class", range: "1.00–1.99" },
          { min: 0, label: "Below a pass", range: "0.00–0.99" },
        ];
  const b = bands.find((x) => value >= x.min - 1e-9) ?? bands[bands.length - 1]!;
  return { label: b.label, range: b.range };
}

/** Linear conversion — only ever shown as "a guide". */
export const convert = (value: number, from: Scale, to: Scale) => (value * to) / from;

export const fmt = (v: number | null) => (v === null ? "–" : (Math.round(v * 100) / 100).toFixed(2));

const id = () => Math.random().toString(36).slice(2, 9);
export const newCourse = (code = "", units = 3): Course => ({ id: id(), code, units, grade: null });
export const newSemester = (label: string, n = 3): Semester => ({ id: id(), label, courses: Array.from({ length: n }, () => newCourse()) });

/** "100 level · 1st semester" → next label. */
export function nextLabel(prev: string | undefined): string {
  const m = prev?.match(/(\d{3}) level · (1st|2nd) semester/);
  if (!m) return "100 level · 1st semester";
  const lvl = Number(m[1]);
  return m[2] === "1st" ? `${lvl} level · 2nd semester` : `${lvl + 100} level · 1st semester`;
}

/** Sample data (Chidera's 400-level first semester) so the calculator never starts empty in the demo. */
export function sampleSemesters(): Semester[] {
  const mk = (label: string, rows: Array<[string, number, Grade]>): Semester => ({ id: id(), label, courses: rows.map(([code, units, grade]) => ({ id: id(), code, units, grade })) });
  return [
    mk("400 level · 1st semester", [
      ["EEE 401", 3, "A"],
      ["EEE 403", 3, "B"],
      ["EEE 405", 2, "A"],
      ["EEE 407", 3, "C"],
      ["GST 401", 3, "A"],
      ["EEE 409", 3, "B"],
    ]),
  ];
}
