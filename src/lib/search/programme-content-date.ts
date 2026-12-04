/** This is a content edit date, never a source-check date. Keep the published day precision. */
export function programmeContentDate(
  value: string | undefined,
  today = new Date().toISOString().slice(0, 10),
): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today) return undefined;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : undefined;
}
