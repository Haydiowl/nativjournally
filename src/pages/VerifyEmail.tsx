import React from 'react'
import OtpVerificationPage from '../components/auth/OtpVerificationPage'

/**
 * Signup email verification via OTP code (replaces link-based flow).
 * Preserves Figma auth design system through shared auth components.
 */
const VerifyEmail: React.FC = () => <OtpVerificationPage flow="signup" />

export default VerifyEmail
