import React, { useEffect } from 'react'
import { useTradeStore } from '../store/useTradeStore'

/**
 * Part 17 — `/log-trade` is now a compatibility entry point only.
 *
 * Log Trade itself is an overlay (see LogTradeOverlay), so this route opens the
 * overlay over whatever screen the user came from and then steps back to it.
 * There is deliberately no blank hub page any more.
 */
const LogTrade: React.FC = () => {
  const openLogTrade = useTradeStore(s => s.openLogTrade)
  const closeLogTrade = useTradeStore(s => s.closeLogTrade)

  useEffect(() => {
    openLogTrade('manual')
    return () => closeLogTrade()
  }, [openLogTrade, closeLogTrade])

  return null
}

export default LogTrade
