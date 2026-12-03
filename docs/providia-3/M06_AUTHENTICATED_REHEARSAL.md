# Authenticated Learn rehearsal

This isolated M06 workflow uses one draft-only course fixture, disposable Supabase Auth/PostgREST/Postgres on loopback, generated local keys, and three synthetic confirmed accounts. It tests the existing signup completion, Learn and Mastery APIs, not a production/release environment.

The assertions cover versioned enrollment, failed and passing checkpoints, assessment grading without exposing keys, enrolled learner ownership, the actual reviewer queue and rubric approval through a separate allowed reviewer, completion only after approval, idempotent issuance and public verification with the learner name hidden by default. A peer cannot approve a review or change the owner's consent. The learner can opt in and withdraw their public name display. All credentials and records are destroyed afterward. No external AI judge is configured.

This rehearsal does not publish or approve either draft course editorially, validate an authenticated browser flow, or prove hosted email/OAuth or real learner outcomes.
