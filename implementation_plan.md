# IELTS Imperia — Audit & Remediation Plan

## Step 1: Audit Report & Plan Sync
- [x] Complete codebase, database schema, and 239-file question database audit
- [x] Generate comprehensive Uzbek audit report artifact (`audit_report.md`)
- [x] Sync `implementation_plan.md`

## Step 2: Backend P0 & P1 Fixes
- [x] Delete stray 0-byte `backend/question_database/grammar/15_20/test`
- [x] Add in-memory cache & filter empty client exercises in `backend/src/utils/questionLoader.ts`
- [x] Transactional idempotent `submitTest` + `sentence_transformation` prompt blankCount fix in `backend/src/services/resultService.ts`
- [x] Auto-submit expired sessions on rejoin, fix `BY_QUESTION` empty exercise push, prevent `advanceSection` data loss, add `confirmSectionStart`, remove unused `activeAnswerMaps`, and clean empty cleared answers in `backend/src/services/sessionService.ts`
- [x] Add Zod validation, safe `getIO()`, unified `student_violation` broadcast, and `handleConfirmSection` in `backend/src/controllers/studentController.ts` & `backend/src/routes/studentRoutes.ts`
- [x] Invalidate admin test/dashboard caches on `handleCreateTest` in `backend/src/controllers/adminController.ts` and remove duplicate receipt route in `backend/src/app.ts`

## Step 3: Frontend P0 & P1 Fixes
- [x] Update `JoinTestResponse` type in `frontend/src/types/index.ts`
- [x] Fix 401 redirect on auth endpoints, add `confirmSection`, and update `reportTabSwitch` in `frontend/src/services/api.ts`
- [x] Fix duplicate socket creation & reconnection limits in `frontend/src/services/socketClient.ts`
- [x] Fix initial `timeLeft = 0` race, `serverTime` reactivity, and modal `paused` support in `useServerSyncedTimer.ts`, `useTimer.ts`, and `Timer.tsx`
- [x] Implement 3-strike anti-cheat policy with F5 guard, 350ms blur grace, separate debounces, and strike persistence in `frontend/src/hooks/useAntiCheat.ts`
- [x] Fix double fullscreen request, F11 detection, and `isEnabled` sync in `frontend/src/components/Student/FullscreenGuard.tsx`
- [x] Scope `SS_ANSWERS` by `testSessionId`, track `initialStrikes`, and add `updateSectionDeadline` in `frontend/src/context/TestContext.tsx`
- [x] Fix `<ExpulsionOverlay />` visibility, warning modal, paused timer, `confirmSection`, answered count, autosave dirty-check & offline banner, and socket rejoin in `TestTaking.tsx`, `ExpulsionOverlay.tsx`, `TestRulesModal.tsx`
- [x] Fix `uploadsURL(exercise.image)`, question numbering offset, and MCQ passage masking leaks across all passage files in `frontend/src/components/Student/ExerciseRenderer.tsx`
- [x] Fix auto-advance double-skip timer in `frontend/src/components/Student/PracticeTestRenderer.tsx`
- [x] Fix PIN regex `/\D/g` and autoSubmitted handling in `frontend/src/components/Student/TestJoin.tsx`
- [x] Deduplicate alerts and remove UI emojis in `frontend/src/components/Admin/LiveMonitoring.tsx`

## Step 4: Verification
- [x] Backend TypeScript check & production build (`npx tsc --noEmit && npm run build`)
- [x] Frontend TypeScript check & production build (`npx tsc --noEmit && npm run build`)
- [x] Verify JSON database integrity, MCQ passage masking (0 missed questions), `gradeAnswer`, and PIN sanitization
- [x] Mark all checklist items complete in `implementation_plan.md`

## Step 5: Fullscreen Loop & 30-Student Railway Concurrency Hardening
- [x] Add 2s transition grace period & clean reset in `frontend/src/hooks/useAntiCheat.ts`
- [x] Add 500ms safety fullscreen poll, loading race-cap, and already-fullscreen short-circuit in `frontend/src/components/Student/FullscreenGuard.tsx`
- [x] Preserve user-gesture token on `handleAcceptRules` and `handleStartPendingSection` and simplify `<FullscreenGuard>` condition in `frontend/src/components/Student/TestTaking.tsx`
- [x] Clear stale `SS_RULES_ACCEPTED` when joining a different test PIN in `frontend/src/components/Student/TestJoin.tsx`
- [x] Use `createMany` batch insert for `studentAnswers` inside `submitTest` transaction in `backend/src/services/resultService.ts`
- [x] Debounce `getLiveSessions()` refresh on `student_joined` in `frontend/src/components/Admin/LiveMonitoring.tsx`
- [x] Verify backend & frontend `tsc --noEmit` and production builds pass

## Step 6: Second Deep Scan & Edge-Case Hardening
- [x] Stabilize `getAllAnswers` in `frontend/src/context/TestContext.tsx` using `answersRef` so 10s autosave timer does not reset on keystrokes
- [x] Fix countdown interval reset, `setSeconds` side-effect, and double-start in `frontend/src/components/Student/SectionTransitionModal.tsx`
- [x] Add idempotent `expectedSectionOrder` guard & atomic `updateMany` in `advanceSection` (`backend/src/services/sessionService.ts`, `studentController.ts`, `api.ts`)
- [x] Add `acceptingRulesRef` / `startingSectionRef` double-click guards, vendor fullscreen check, and raise `lastWarning` z-index to `z-[10000]` in `TestTaking.tsx`
- [x] Reset `isUnloadingRef` on focus/visible recovery in `useAntiCheat.ts`, trim auth inputs in `authController.ts`, and guard empty pool in `adminController.ts`
- [x] Re-run backend & frontend `tsc --noEmit`, production builds, and compiled `questionLoader`/`gradeAnswer` verification

## Step 7: Cache-Control, Cold-Start & Crash-Recovery Hardening
- [x] Add `no-store, no-cache, must-revalidate` HTML headers in `frontend/vercel.json` and auto-reload stale tabs via `frontend/src/utils/versionCheck.ts`
- [x] Add MacBook notch tolerance (`screen.height - 40`), `getIsFullscreen()` guard before `setDenied`, and remove emojis in `FullscreenGuard.tsx`
- [x] Add `ErrorBoundary.tsx` wrapping `App.tsx`, `warmUpBackend()` on Dashboard mount, `60s` `joinTest` timeout + clear cold-start/network error messages in `TestJoin.tsx`
- [x] Add clean `exitFullscreenSafe()` on test completion and `useTheme()` sync in `TestTaking.tsx` settings modal
- [x] Re-run frontend & backend `tsc --noEmit` + production builds and push to `origin/main` & `ieltsimperia/main`
