# MONOVISE: VOICE TRANSCRIPTION QUALITY INVESTIGATION AND FIX — FINAL REPORT

**Date:** 2026-12-10
**Scope:** Voice journal transcription quality only. No interface redesign, auth changes, production Supabase access, secret exposure, or deployment.

## 1. Root cause identified

- The supplied recording's errors are present in the **raw transcript** produced by the audio model: `GBP gpy`, `field of missing out`, `those has a result of my emotional States`, `beating ... missing out`. Cleanup cannot be assumed to have run or succeeded — and previously, on any failure it silently returned raw text while the UI still said "Added to your notes".
- The shared vocabulary had no rule for a misheard yen leg (`GBP gpy` → GBPJPY), no correction for `field of missing out`, and the cleanup prompt had no narrow, context-supported examples for these exact patterns.
- Cleanup fallback was indistinguishable from success (`voiceCleanup.ts` returned a plain string on error/fallback), so an uncleaned transcript could look fully refined.

## 2. Files changed

| File | Change |
|---|---|
| `supabase/functions/_shared/tradingVocabulary.ts` | Added `SPOKEN_CORRECTION_PHRASES` (context-safe idiom corrections), a narrow `GBP gpy`-style malformed-yen rule gated on a supported base + trade context, 8 new trading terms (losing/winning trade, emotional/revenge trading, trading discipline, position, BOS, SFP, fear of missing out); transcription prompt/keyword hints updated. **All 34 pairs, abbreviations and prior rules preserved.** |
| `supabase/functions/cleanup-transcript/index.ts` | Prompt now instructs context-supported correction of these exact recognition errors, subject-verb/tense fixes from words already present, first-person/casual tone preservation, no advice/invented details, and expanded trading vocabulary (BOS/SFP/FOMO/emotional trading). |
| `src/lib/voiceCleanup.ts` | `cleanupTranscriptDetailed()` reports `fallback`/`errorCode` including server-side `fallback: true` responses; old string API kept as a wrapper. |
| `src/lib/transcriptRefinement.ts` | `refineTranscriptDetailed()` propagates fallback status; old string API kept as a wrapper. Raw transcript never mutated. |
| `src/components/journal/VoiceNote.tsx` | Uses detailed refinement; shows honest message when raw text was inserted because cleanup was unavailable. One-shot insert guard, audio recovery, watchdog, UI and orb unchanged. |
| `src/lib/__tests__/voiceQualityReference.test.ts` | **New** — 11 deterministic tests (no live OpenAI). |

## 3. Improvements verified (deterministic evidence)

Raw → normalised (actual run):

```
...two losses on GBP gpy and USDJPY ... I was actually beating field of missing out ...
...two losses on GBPJPY and USDJPY ... I was actually battling the fear of missing out (FOMO) ...
```

- `USDJPY`, other pairs and ordinary English (`a field of grass`) remain untouched.
- Full grammar/paragraph polish (`those losses were a result of my emotional state`, "losing trades") is a cleanup-model instruction; it is **not** hardcoded, and must be verified with live audio.

## 4. Tests and gates

| Check | Result |
|---|---|
| `npm test` | **PASS** — 535/535 src (was 524; +11) + 51/51 server-admin, 0 failures |
| `npx tsc --noEmit` | **PASS** |
| `npm run build` | **PASS** (`dist/assets/index-Boz0vfs8.js`) |
| Diff review | Only the 5 source/function files above + the new test; unrelated modified files (`.env.example`, `.gitignore`, `server.mjs`, `validation.test.ts`) untouched. No secrets/production ref introduced. |

## 5. Limitations

1. No live OpenAI request or real audio was available; the reference case is a **text regression**, not proof of real-speech accuracy.
2. `cleanup-transcript` Edge Function changes require deployment to staging (`pfpjgfxzqfwncnagxctx`) to affect live cleanup; **not deployed here**.
3. Fallback now tells the user cleanup was unavailable, but the raw transcript is still inserted by design (never discard a valid recording).
4. The model may still choose different wording; deterministic normalisation only covers the narrow, evidence-backed patterns above.

## 6. Readiness

- Frontend changes: **ready for Preview deployment** once committed/pushed (quality gates green, no unrelated files changed).
- Edge Function prompt: **ready to deploy** to staging when permitted — evidence of cleanup success requires a live authenticated recording and `[MONOVISE-VOICE-TIMING]` logs.
- **Do not claim the transcription issue is fully fixed until real audio is tested after deployment.**

No production Supabase access, no secret exposure, no deployment performed in this task.
