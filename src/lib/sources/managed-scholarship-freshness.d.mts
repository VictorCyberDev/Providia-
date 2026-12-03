type ManagedRecord = Record<string, unknown> | null | undefined;
type Env = { [key: string]: string | undefined };
export function managedScholarshipRecord(record: ManagedRecord): boolean;
export function legacyVerifiedDateUpdate(record: ManagedRecord, today: string): Record<string, unknown> | null;
export function scholarshipFreshnessPilotAllows(env: Env | null | undefined, slug: string): boolean;
export function scholarshipPilotRecheckDate(args: {
  slug: string; deadline: string; approvedCheckDate: string; env: Env;
  lookup: (slug: string) => Promise<unknown>; now?: Date;
}): Promise<string | null>;
