# Product rules

Derived from the Providia design canvas (see `design/canvas-text/_notes.txt` for the designer's self-critique rules) and the Phase 1 brief. `docs/AGENT-BRIEF.md` has the full list of non-negotiables. The short version:

1. **Email-only codes.** There is no SMS or WhatsApp anywhere. Password is the default login; codes are only for sign-up, new devices and password resets. Resend has a 60s cooldown and 5 codes a day.
2. **Phone is required but never verified.** It's used only to contact you about applications and to help recover your account. It can't be used to log in.
3. **Country from `x-vercel-ip-country`**, confirmed by the user. The IP is used once and discarded.
4. **No ads in the logged-in app,** sign-up, consent flows, forms, or next to scam content. Public pages get reserved, labelled placeholders only; Phase 1 has no ad code.
5. **Unbundled consent.** The cookie layer (the device) and the account layer (the person) are separate. Reject and Accept have equal weight. Everything is off by default, and every change is logged.
6. **Scam Shield.** It checks against 6 signs, and Warning listings have no Apply button. Automated checks can be wrong, and the UI says so. Everything is reviewed by a person (in Phase 2).
7. **Honest AI authorship.** The AI asks before it drafts, and you review before submitting. It never submits for you. Letters are the referee's to edit and sign. Editors are named, and the article byline discloses AI assistance.
8. **Fictional sample data** with a "Demo build" ribbon, "Sample" tags, and `noindex` everywhere.
9. **Requirements matrix.** Anything marked `verify` shows "Check the official page" and is never presented as fact. We store the raw CGPA and its scale; conversions are "a guide".
10. **Under-18s.** They get a simplified account: guardian approval by email link (never SMS), no document uploads or AI drafting until the guardian approves, and no personalised ads, ever.
