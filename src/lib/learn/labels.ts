import { collectRegistry, type Registry } from "@/domain/career/registry";

/** Human names for skill and role ids from the career registry, falling back to a readable form of the id. Server only (the registry is large). */
let registry: Registry | null = null;
const reg = () => (registry ??= collectRegistry());

const pretty = (id: string) => id.replace(/^[a-z]+\./, "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

export const skillName = (id: string): string => reg().skills.get(id)?.name ?? pretty(id);
export const roleName = (id: string): string => reg().roles.get(id)?.name ?? pretty(id);
