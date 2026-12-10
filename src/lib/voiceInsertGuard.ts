/**
 * One-shot insertion guard for a single voice recording.
 *
 * Prevents a double click on Retry, or a race between transcription paths,
 * from appending the same transcript twice. A new recording resets the guard.
 */
export const createInsertGuard = () => {
  let inserted = false
  return {
    canInsert: () => !inserted,
    markInserted: () => {
      if (inserted) return false
      inserted = true
      return true
    },
    reset: () => { inserted = false },
  }
}

export type InsertGuard = ReturnType<typeof createInsertGuard>
