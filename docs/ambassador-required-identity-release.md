# Ambassador required identity release

- Ambassador applications now require full name and verified Providia account email.
- The email shown on the form is locked to the authenticated verified account and is the approval/onboarding destination.
- Applicant name and email are persisted on the ambassador record.
- The database rejects unverified or mismatched application email addresses.
- Existing ambassador records were backfilled from profile/auth identity.
- Legacy unit-test helpers remain compatible while the public API and database enforce the required identity contract.
