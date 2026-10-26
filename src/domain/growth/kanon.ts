/** k-anonymity for anything derived from users. Mirrors growth_k_min() in migration 0068; keep the two equal. */
export const K_MIN = 5;

/** A user-derived cell may be emitted or stored only when it is backed by at least K_MIN distinct users. Unknown count = not emittable. */
export function meetsK(distinctUsers: number | null | undefined, k = K_MIN): boolean {
  return typeof distinctUsers === "number" && Number.isFinite(distinctUsers) && distinctUsers >= k;
}

/** Drop every row whose distinct-user count is below k. Rows with an unknown count are dropped (unknown stays unknown). */
export function suppressSmallCells<T>(rows: readonly T[], users: (row: T) => number | null | undefined, k = K_MIN): T[] {
  return rows.filter((r) => meetsK(users(r), k));
}
