# OPERATION STRIKE – REMAINING ISSUES & BLOCKED CHECKS

## 1. Open Non-Blocking Issues

- **None.** Both previously open items (`BUG-QA-005` form labels / `<form>` wrapper and the Vite production chunk-size warning) have been resolved and verified via `npm run build` (`vite build`, 0 warnings).

## 2. Pending / Skipped Verification

1. **Post-Fix Browser Re-Verification (`BUG-QA-002`, `BUG-QA-003`, `BUG-QA-004`, `BUG-QA-005`)**
   - All fixes are compiled and verified via `npm run build:shared`, `npm run typecheck`, `npm test`, and `npm run build` (0 warnings). A live Chrome re-verification was not completed after the edits because `chrome_devtools` timed out waiting on Chrome's "Allow remote debugging?" dialog.
2. **PostgreSQL Integration Test (`DB-T2` / `server/src/db/postgres.test.ts`)**
   - `SKIPPED`: `DATABASE_URL` is not configured in the local environment (server runs in `local-json` mode).
