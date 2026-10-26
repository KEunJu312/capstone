# Post-implementation Ponytail review

Source: https://github.com/dietrichgebert/ponytail, commit `09c434ab73ca43761c5d8b0c5d341926c2fba710`, `skills/ponytail-review/SKILL.md`.
Applied after implementation and the first passing integration run. No installer, remote agent, or paid API was run. Assumed load: a two-person capstone, one API worker, PostgreSQL, small regional feeds. Review included backend callers, frontend news calls, tests, and deployment configuration.

What this change does: News reads use a daily PostgreSQL cache. Purchases and approvals lock their rows before changing balances. API requests produce safe status logs and an optional success envelope.

## Review findings addressed

1. **Uploaded HTML could be served as active content** (`backend/app/routers/volunteers.py`, `backend/app/uploads.py`).
   - What this is: Activity submissions save files under a public directory.
   - Problem: The old path trusted the filename and copied any bytes, including HTML.
   - Fix: Read at most 5MB plus one byte, require a supported image signature, choose the extension on the server, and send `nosniff`. Added rejection tests.
   - If skipped: An uploaded page could execute script when opened directly.
2. **Daily work could run again in another worker** (`backend/app/services/news.py`).
   - What this is: Each API worker owns a scheduler.
   - Problem: A lock alone blocks overlap but does not block a second worker after the first finishes.
   - Fix: Record the successful Korean calendar date in the same transaction. Added same-day skip and forced-upsert tests.
   - If skipped: The same day's provider calls could be repeated unnecessarily.
3. **Existing tables could break migration** (`backend/alembic/versions/c9214f_news_cache.py`).
   - What this is: Application import already creates missing tables.
   - Problem: A later migration could try to create those tables again.
   - Fix: Check table existence. Test upgrade twice and downgrade in a separate PostgreSQL schema.
   - If skipped: A deployment that starts the app before migration could fail.

4. **A failed upload transaction could leave an unused image** (`backend/app/routers/missions.py`, `backend/app/routers/volunteers.py`).
   - What this is: Image writes happen before DB commit.
   - Problem: A failed commit rolls back DB changes but leaves the new file on disk.
   - Fix: Added rollback and deletion of only the new file on commit failure. An injected-failure test confirms the file and DB changes are removed and existing files remain.
   - If skipped: Failed submissions use disk space and leave public orphan files.

Verdict: Ship. All four findings above were fixed and the final backend suite passed 31 tests; 10 existing regressions and 3 live API smoke tests also passed. Deployment prerequisites and unchecked behavior remain listed below.

Not checked: live Naver credentials/provider behavior, deployed EC2 data and migration history, PWA browser behavior, external OAuth, all pre-existing endpoints, full image decoding or malware scanning. Runtime metrics are intentionally local to one process; logs need collection for durable totals. Scheduler downtime needs a manual catch-up run.
