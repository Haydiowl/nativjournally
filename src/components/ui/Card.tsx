import React from 'react'

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'bordered' | 'elevated' | 'interactive'
  padding?: 'none' | 'sm' | 'md' | 'lg'
}

const Card: React.FC<CardProps> = ({
  variant = 'default',
  padding = 'md',
  className = '',
  children,
  ...props
}) => {
  const variantClasses = {
    default: 'bg-panel border border-gray-200',
    bordered: 'bg-panel border-2 border-gray-200',
    elevated: 'bg-panel shadow-md border border-gray-100',
    interactive: 'bg-panel border border-gray-200 hover:shadow-md hover:border-gray-300 transition-all duration-200 cursor-pointer',
  }

  const paddingClasses = {
    none: '',
    sm: 'p-3',
    md: 'p-5',
    lg: 'p-8',
  }

  return (
    <div
      className={[
        'rounded-xl',
        variantClasses[variant],
        paddingClasses[padding],
        className,
      ].join(' ')}
      {...props}
    >
      {children}
    </div>
  )
}

interface CardHeaderProps {
  title?: string
  subtitle?: string
  action?: React.ReactNode
  className?: string
}

export const CardHeader: React.FC<CardHeaderProps> = ({ title, subtitle, action, className = '' }) => (
  <div className={`flex items-start justify-between ${className}`}>
    <div>
      {title && <h3 className="text-base font-semibold text-gray-900">{title}</h3>}
      {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
    </div>
    {action}
  </div>
)

interface CardContentProps {
  className?: string
  children: React.ReactNode
}

export const CardContent: React.FC<CardContentProps> = ({ className = '', children }) => (
  <div className={className}>{children}</div>
)

interface CardFooterProps {
  className?: string
  children: React.ReactNode
}

export const CardFooter: React.FC<CardFooterProps> = ({ className = '', children }) => (
  <div className={`flex items-center gap-3 border-t border-gray-100 pt-4 ${className}`}>{children}</div>
)

export default Card