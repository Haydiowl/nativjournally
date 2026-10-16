import React from 'react'

type Variant = 'default' | 'primary' | 'ghost' | 'danger'
type Size = 'xs' | 'sm' | 'md' | 'lg'

const variantClasses: Record<Variant, string> = {
  default: 'bg-transparent text-gray-500 hover:bg-gray-100 hover:text-gray-700 active:bg-gray-200',
  primary: 'bg-transparent text-primary-600 hover:bg-primary-50 hover:text-primary-400 active:bg-primary-100',
  ghost: 'bg-transparent text-gray-400 hover:bg-gray-100 hover:text-gray-600 active:bg-gray-200',
  danger: 'bg-transparent text-gray-500 hover:bg-red-50 hover:text-red-600 active:bg-red-100',
}

const sizeClasses: Record<Size, string> = {
  xs: 'h-6 w-6',
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
}

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  'aria-label': string
}

const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ variant = 'default', size = 'md', className = '', children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type="button"
        className={[
          'inline-flex items-center justify-center rounded-md transition-all duration-200 shrink-0',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
          variantClasses[variant],
          sizeClasses[size],
          className,
        ].join(' ')}
        {...props}
      >
        {children}
      </button>
    )
  }
)

IconButton.displayName = 'IconButton'

export default IconButton