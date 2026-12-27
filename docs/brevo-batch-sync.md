# Providia → Brevo batch sync

Server-only operator script: `node scripts/brevo-sync.mjs`.

Requires `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. For imports, additionally set `BREVO_API_KEY`, `BREVO_LIST_ID`, and `APPLY=1`. Never use these secrets in a browser or commit them.

Default is a **dry run**. `BATCH_NUMBER=1 BATCH_SIZE=100` selects the first 100 eligible users; increase BATCH_NUMBER only after the previous batch is verified. The script does **not send email**. Import Brevo contacts before creating a campaign draft targeting the specific batch list; do not reuse a shared list for later batches.

Before enabling APPLY: verify the intended marketing audience, explicit consent/opt-out fields, suppression policy, sender identity, and a dedicated Brevo list for each batch. This initial integration reads the existing `email_optouts` table and suppresses Brevo-blacklisted contacts. The campaign must include Brevo's unsubscribe footer.

Brevo's connected ChatGPT tool cannot import contacts, so this script needs a server-side Brevo API key configured in the runtime. Do not use the public Supabase anon key.

Production commissioning remains pending: validate database column names, Brevo list IDs and contact attribute schema, run dry-run, then inspect counts and a sample before APPLY.
