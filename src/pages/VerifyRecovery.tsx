import React from 'react'
import OtpVerificationPage from '../components/auth/OtpVerificationPage'

/**
 * Password recovery verification via OTP code (replaces link-based flow).
 * Preserves Figma auth design system through shared auth components.
 */
const VerifyRecovery: React.FC = () => <OtpVerificationPage flow="recovery" />

export default VerifyRecovery
