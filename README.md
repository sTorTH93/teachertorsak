# ClassCheck

Teacher-only web app. No student data is included in this repository.

Set server-only `CLASSCHECK_SUPABASE_URL` (exact URL of the new ClassCheck project), `CLASSCHECK_SUPABASE_KEY` (the publishable key, NOT a secret or service role) and `CLASSCHECK_TEACHER_EMAIL` on the appropriate deployment. Never prefix them with NEXT_PUBLIC. Use only the dedicated ClassCheck Supabase project. New Supabase Auth sign-ups must be disabled; provision the one confirmed teacher account separately. The database scripts are intended only for the new ClassCheck environment. Expose only `classcheck_api` via the Data API; neither `classcheck_live` nor `classcheck_recovery` belongs in exposed schemas.

Run `npm test` and `npm run build`. `tests/db-isolation.mjs` runs the migrations in a local PGlite database with synthetic fixtures. It tests signed-out denial, room ownership, revocation, conflict detection, and the recovered score mapping. Set CLASSCHECK_PGLITE to the local package entry point or provide the package locally to execute the test. Do not activate the production domain until an authorized teacher can sign in and unauthenticated callers receive no student information.
