/**
 * PostgREST answers PGRST303 "JWT issued at future" when the token it was handed carries an issue time a moment ahead of its own clock
 * (seen once a day on the 05:25 UTC experiments sweep). The request is safe to repeat: the token is minted fresh each call and the
 * allowlisted functions are idempotent. Retry up to twice after a short pause instead of failing the job.
 */
export async function retryClockSkew<T extends { error: { code?: string } | null }>(run: () => Promise<T>, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<T> {
  let res = await run();
  for (let i = 0; i < 2 && res.error?.code === "PGRST303"; i++) {
    await sleep(750 * (i + 1));
    res = await run();
  }
  return res;
}
