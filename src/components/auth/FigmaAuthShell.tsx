import React from 'react'

interface FigmaAuthShellProps {
  children: React.ReactNode
  /** Optional className for the left content column wrapper */
  contentClassName?: string
}

/**
 * Figma sign-in frame (1478:2) visual foundation for authentication screens.
 * Desktop reference: 1512x982, bg #0F0F10, right hero panel 808px, left content 476px at 114/301.
 * Derived screens must keep the same layout/background/branding/typography/colors/inputs/buttons/spacing system.
 */
const FigmaAuthShell: React.FC<FigmaAuthShellProps> = ({ children, contentClassName = '' }) => {
  const fontUi = { fontFamily: '"Google Sans Flex", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif' } as const
  const fontBrand = { fontFamily: '"Geom", "Google Sans Flex", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif' } as const

  return (
    <div className="min-h-screen w-full bg-[#0F0F10] text-white lg:h-screen lg:overflow-hidden" style={fontUi}>
      <div className="flex min-h-screen w-full flex-col lg:h-full lg:min-h-0 lg:flex-row">
        {/* Left: form/content area */}
        <div className="flex w-full items-center justify-center px-6 py-10 sm:px-10 lg:min-h-0 lg:w-[calc(100%*704/1512)] lg:min-w-[520px] lg:justify-start lg:px-0 lg:py-0">
          <div className={`w-full max-w-[476px] lg:ml-[min(114px,7.54vw)] lg:mt-[min(301px,30.65vh)] lg:self-start ${contentClassName}`}>
            <div className="flex w-full flex-col" style={{ gap: 56 }}>
              {/* Logo */}
              <div className="flex items-center" style={{ gap: 8.332727432250977 }}>
                <img src="/images/auth/monovies-logo-mark.svg" alt="" aria-hidden="true" style={{ width: 57.478816986083984, height: 40, display: 'block' }} />
                <span
                  style={{
                    ...fontBrand,
                    fontWeight: 600,
                    fontSize: 28.57840347290039,
                    lineHeight: '35.72300338745117px',
                    letterSpacing: 0,
                    color: '#F1F2F4',
                  }}
                >
                  Monovies
                </span>
              </div>

              {children}
            </div>
          </div>
        </div>

        {/* Right: hero image panel */}
        <div className="relative hidden overflow-hidden lg:block lg:h-full lg:w-[calc(100%*808/1512)]">
          <img
            src="/images/auth/signin-hero.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: 'center' }}
          />
        </div>
      </div>

      <style>{`
        .figma-auth-input::placeholder { color: rgba(152, 153, 165, 0.5); opacity: 1; }
        .figma-auth-input { color: #FFFFFF; }
        .figma-auth-input:-webkit-autofill { -webkit-text-fill-color: #FFFFFF; transition: background-color 9999s ease-out 0s; box-shadow: 0 0 0px 1000px #161616 inset; }
      `}</style>
    </div>
  )
}

export default FigmaAuthShell
