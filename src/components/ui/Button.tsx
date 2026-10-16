import React from 'react'

type Variant = 'default' | 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success'
type Size = 'xs' | 'sm' | 'md' | 'lg'

const variantClasses: Record<Variant, string> = {
  default: 'bg-elevated border border-line text-gray-700 hover:bg-gray-100 active:bg-gray-200',
  primary: 'bg-primary-600 border border-primary-600 text-white hover:bg-primary-700 active:bg-primary-800',
  secondary: 'bg-primary-50 border border-primary-100 text-primary-400 hover:bg-primary-100 active:bg-primary-200',
  outline: 'bg-transparent border border-primary-600 text-primary-400 hover:bg-primary-50 active:bg-primary-100',
  ghost: 'bg-transparent border border-transparent text-gray-600 hover:bg-gray-100 hover:text-gray-900 active:bg-gray-200',
  /* Correction Phase 6 §3: dark-theme red-600/green-600 are LIGHT fills
     (#F87171 / #51D5A4), so text-white measured 2.77:1 / ~1.9:1. red-50 and
     green-50 flip per theme (dark maroon/mint ink on the light fill in the
     dark theme; near-white ink on the deep fill in the light theme), keeping
     both above WCAG AA. */
  danger: 'bg-red-600 border border-red-600 text-red-50 hover:bg-red-700 active:bg-red-800',
  success: 'bg-green-600 border border-green-600 text-green-50 hover:bg-green-700 active:bg-green-800',
}

const sizeClasses: Record<Size, string> = {
  xs: 'h-7 px-2.5 text-xs gap-1.5',
  sm: 'h-8 px-3 text-sm gap-2',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-base gap-2.5',
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  isLoading?: boolean
  leftIcon?: React.ReactNode
  rightIcon?: React.ReactNode
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'default', size = 'md', isLoading = false, leftIcon, rightIcon, children, className = '', disabled, ...props }, ref) => {
    const isDisabled = disabled || isLoading

    return (
      <button
        ref={ref}
        disabled={isDisabled}
        className={[
          'inline-flex items-center justify-center whitespace-nowrap rounded-md font-medium transition-all duration-200',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
          variantClasses[variant],
          sizeClasses[size],
          className,
        ].join(' ')}
        {...props}
      >
        {isLoading && (
          <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        )}
        {!isLoading && leftIcon}
        {children}
        {!isLoading && rightIcon}
      </button>
    )
  }
)

Button.displayName = 'Button'

export default Button