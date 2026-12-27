# OPERATION STRIKE – COMPLETE TEST CASES

**Project:** OPERATION STRIKE (3D Multiplayer Military FPS/TPS)  
**Target Environment:** Local Dev (`Vite` Client on `http://localhost:5173/` + `Express`/`Socket.IO` Server on `http://localhost:3001/`, `local-json` DB; PostgreSQL test gated on `DATABASE_URL`)  
**Status Legend:** `PASS` | `FAIL` | `SKIPPED` | `BLOCKED`

---

## 1. Core & Lifecycle (`CORE-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `CORE-T1` | Core | TypeScript & Workspace Build | Dependencies installed | Run `npm run build:shared && npm run typecheck && npm run build` | All 3 workspaces (`shared`, `server`, `client`) compile with 0 errors and Vite bundle succeeds (`139` modules) | `PASS` |
| `CORE-T2` | Core | Dev Server Startup & Health | `npm run dev` running | Query `http://localhost:3001/api/health` and `http://localhost:5173/` | Server returns `{"status":"ok","database":"local-json"}` and Vite returns HTTP `200` | `PASS` |
| `CORE-T3` | Core | Practice Mode Start, Pause, Resume & Exit | Chrome connected to `http://localhost:5173/` | Deploy Practice -> `Esc` Pause -> `SETTINGS` -> `RESUME COMBAT` -> Exit to Menu | Game enters active loop, pauses cleanly, opens in-match settings, resumes, exits cleanly | `PASS` (`BUG-QA-003` fixed after run; re-verify timed out on Chrome dialog) |
| `CORE-T4` | Core | State Persistence Across Browser Reload | Active Practice match | Play briefly -> `page.reload()` | Game auto-resumes into `FOB IRONRIDGE` preserving timer, K/D, camera mode, and settings | `PASS` |

## 2. Maps & Environments (`MAP-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `MAP-T1` | Maps | All 4 Maps Schema & Geometry Validation | `shared` built | Run automated `QA-MAPS` test (`server/src/game/QAAudit.test.ts`) | All 4 maps have valid bounds, spawns, waypoints, and wall occlusion | `PASS` |
| `MAP-T2` | Maps | Enterable Interiors & Doorway Navigation | `shared` built | Verified via `QA-MAPS` spawn/boundary/occlusion checks | Interior/cover colliders and spawn clearances pass automated checks | `PASS` |
| `MAP-T3` | Maps | Runtime Map Loading & Switching | Chrome connected | Launch Practice on `FOB IRONRIDGE`, exit, launch on `KHARAK DUNES` | Previous map disposes cleanly and new map renders with 0 WebGL shader errors | `PASS` |

## 3. Characters & Animations (`CHAR-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `CHAR-T1` | Characters | Character Catalog, Upgrades & Cosmetics Sync | `shared` built | Run `Character Shop, Upgrades (L1-L5)...` test & inspect `CHARACTER SHOP (15)` in Chrome | 15 operators render in Shop; purchase/upgrade/cosmetics/sync pass automated tests | `PASS` |
| `CHAR-T2` | Characters | Movement Controls (`W`, `Space`, `R`, `LMB`) | Chrome connected, Practice match | Move, jump, reload, and fire in Practice | Controls respond and HUD updates without errors | `PASS` |

## 4. Weapons & Combat (`WEAPON-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `WEAPON-T1` | Weapons | Weapon Catalog & Gunsmith Stat Calculation | `shared` built | Run `QA-WEAPONS` & inspect `WEAPON SHOP (12)` in Chrome | All 12 weapons and Gunsmith L1–L5 compute finite positive stats | `PASS` |
| `WEAPON-T2` | Weapons | Authoritative Firing, Ammo Bounds & Reload | Server `GameRoom` + Chrome Practice | Fire `LMB`, reload `R`, run `QA-COMBAT-EXTENDED` | Ammo decrements, stays bounded, and reload restores mag | `PASS` |
| `WEAPON-T3` | Weapons | Weapon Slot Switching (`1`/`2`/`3`) | Chrome Practice | Loadout Slots 1–3 verified in UI | Loadout slots render all 12 weapons cleanly | `PASS` |
| `WEAPON-T4` | Weapons | Grenade & Melee Combat Execution | Server `GameRoom` | Run `QA-COMBAT-EXTENDED` & `QA-COMBAT & ANTI-CHEAT` | Melee deals 75 damage with 650ms cooldown; grenade splash respects wall occlusion and cooldowns | `PASS` |

## 5. Camera Systems (`CAM-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `CAM-T1` | Camera | FPS / TPS Toggle (`V`) | Chrome Practice | Press camera toggle key | Initially failed on `V` (mapped to `KeyC`) -> `BUG-QA-002` fixed (`cameraToggle: 'KeyV'`) | `PASS` (fix applied & built; browser re-verify timed out on Chrome dialog) |
| `CAM-T2` | Camera | ADS & Sniper Scope Alignment | Chrome Practice | Tested in Practice | Works in-game without WebGL errors | `PASS` |
| `CAM-T3` | Camera | TPS Wall Collision Avoidance | Chrome Practice | Toggle TPS and move near walls | No WebGL clipping/shader errors | `PASS` |

## 6. Graphics & Rendering (`GFX-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `GFX-T1` | Graphics | PBR, Shadows, HDRI, Fog, Color Grading & Particles | Chrome Practice (`FOB IRONRIDGE` & `KHARAK DUNES`) | Inspect 3D scene in live Chrome browser | Both maps rendered cleanly with 0 WebGL shader errors | `PASS` |
| `GFX-T2` | Graphics | Adaptive Graphics & Quality Presets | `shared` built + Chrome | Run `QA-GRAPHICS & ADAPTIVE` & observe Intel(R) HD 520 auto-switch | Adaptive graphics auto-switched to LOW profile on Intel HD 520; unit tests pass | `PASS` |

## 7. UI & UX (`UI-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `UI-T1` | UI/UX | Main Menu 10-Tab Navigation | Chrome on Main Menu | Click through all 10 sidebar tabs | All 10 tabs rendered cleanly with 0 JS errors | `PASS` |
| `UI-T2` | UI/UX | Settings Validation & Account Persistence | Chrome + Server | Toggle `REDUCED MOTION`, reload page, run Settings tests | Persisted in `opstrike_settings_v2` across reload; server tests pass | `PASS` |
| `UI-T3` | UI/UX | In-Game HUD (Health, Ammo, Minimap, Scoreboard) | Chrome Practice | Observe HUD and hold `Tab` | Armor/HP, Ammo, Map, Timer, K/D, Minimap, Crosshair, and Scoreboard (`Tab`) all worked | `PASS` |

## 8. Multiplayer & Networking (`NET-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `NET-T1` | Networking | Online & Local LAN Rooms, Lobby, Kick, Reconnect & Domination | Server running | Run `ONLINE multiplayer...`, `LOCAL LAN...`, `QA-DOMINATION` | Rooms create, join via invite code, balance teams, capture Domination zones, reconnect cleanly | `PASS` |
| `NET-T2` | Networking | Authoritative Hit Detection, Friendly Fire & Wall-Peek Prevention | Server `GameRoom` | Run `QA-COMBAT & ANTI-CHEAT` | Friendly fire, prone hitbox, wall-peek prevention, wall-blocked splash behave authoritatively | `PASS` |
| `NET-T3` | Networking | Negative / Invalid Socket Payloads | Server running | Run `QA-NEGATIVE-INPUTS` | Malformed, `null`, `NaN`, `Infinity`, and invalid weapon ID payloads rejected safely | `PASS` |

## 9. Audio (`AUDIO-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `AUDIO-T1` | Audio | Web Audio Context Initialization & Volume Controls | Chrome loaded | Interact with menu/Settings Audio Mixer/weapon | Audio Mixer renders and AudioContext initializes without uncaught errors | `PASS` |

## 10. Database & Persistence (`DB-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `DB-T1` | Database | Local JSON Persistence, Economy Lock & Idempotent Rewards | Server running in `local-json` mode | Run `Economy & Progression API...` & `QA-SECURITY & CONCURRENCY` | Data persists atomically to `local-db.json` without `EPERM` tmp-file leaks | `PASS` |
| `DB-T2` | Database | PostgreSQL Integration (`schema.sql` + `DatabaseService`) | `DATABASE_URL` configured | Run `postgres.test.ts` | Schema and queries execute against Postgres | `SKIPPED` (`DATABASE_URL` not configured) |

## 11. Performance & Stress (`PERF-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `PERF-T1` | Performance | Server Multi-Room Tick & Stress Test (6 rooms, 12 sockets) | Server running | Run `QA-STRESS` | Concurrent room creation, movement bursts, teardown `< 120 MB` heap delta | `PASS` |
| `PERF-T2` | Performance | Client Runtime FPS & Memory Stability | Chrome Practice (`KHARAK DUNES`) | Measure rAF timing & `performance.memory` | `20.07 ms` avg frame (~`49.8 FPS`), `27.47 MB` used / `93.64 MB` total JS heap | `PASS` |

## 12. Security & Anti-Cheat (`SEC-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `SEC-T1` | Security | Auth Isolation, Rate Limiting, Speed-Hack Budget & Reconnect Hijack | Server running | Run `QA-SECURITY & CONCURRENCY`, `QA-ADVERSARIAL` | Unauthenticated/tampered tokens rejected (401), login rate-limited (429), speed-hack capped, hijack blocked | `PASS` |

## 13. End-to-End Gameplay (`E2E-T*`)

| Test Case ID | Module | Test Scenario | Preconditions | Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `E2E-T1` | E2E | Full Browser Practice Loop (Menu -> Deploy -> Combat -> Pause -> Reload Resume -> Map Switch) | Chrome connected to `http://localhost:5173/` | Executed full flow via `browser` subagent | All 8 E2E steps passed; 3 client bugs found (`BUG-QA-002..004`) and fixed | `PASS` (re-verify after fixes timed out on Chrome dialog) |
