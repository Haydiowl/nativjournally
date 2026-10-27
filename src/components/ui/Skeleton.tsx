import React from 'react'

interface SkeletonProps {
  variant?: 'text' | 'circular' | 'rectangular'
  width?: string | number
  height?: string | number
  className?: string
}

const Skeleton: React.FC<SkeletonProps> = ({
  variant = 'text',
  width,
  height,
  className = '',
}) => {
  const variantClasses = {
    text: 'rounded',
    circular: 'rounded-full',
    rectangular: 'rounded-lg',
  }

  const style: React.CSSProperties = {}
  if (width) style.width = typeof width === 'number' ? `${width}px` : width
  if (height) style.height = typeof height === 'number' ? `${height}px` : height

  return (
    <div
      className={[
        'animate-pulse bg-gray-200',
        variantClasses[variant],
        className,
      ].join(' ')}
      style={style}
      aria-hidden="true"
    />
  )
}

interface SkeletonGroupProps {
  count: number
  variant?: 'text' | 'circular' | 'rectangular'
  gap?: string
  className?: string
}

export const SkeletonGroup: React.FC<SkeletonGroupProps> = ({
  count,
  variant = 'text',
  gap = 'gap-2',
  className = '',
}) => (
  <div className={`flex flex-col ${gap} ${className}`}>
    {Array.from({ length: count }).map((_, i) => (
      <Skeleton key={i} variant={variant} />
    ))}
  </div>
)

export const SkeletonCard: React.FC = () => (
  <div className="rounded-xl border border-gray-200 bg-panel p-5">
    <div className="flex items-center gap-3">
      <Skeleton variant="circular" width={40} height={40} />
      <div className="flex-1">
        <Skeleton variant="text" height={16} width="60%" />
        <Skeleton variant="text" height={12} width="40%" className="mt-2" />
      </div>
    </div>
    <Skeleton variant="rectangular" height={80} className="mt-4" />
    <div className="mt-4 flex gap-2">
      <Skeleton variant="text" height={24} width={60} />
      <Skeleton variant="text" height={24} width={60} />
    </div>
  </div>
)

export const SkeletonTable: React.FC<{ rows?: number; cols?: number }> = ({ rows = 5, cols = 5 }) => (
  <div className="rounded-xl border border-gray-200 bg-panel overflow-hidden">
    <div className="flex gap-4 border-b border-gray-200 bg-gray-50 px-4 py-3">
      {Array.from({ length: cols }).map((_, i) => (
        <Skeleton key={i} variant="text" height={12} className="flex-1" />
      ))}
    </div>
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex gap-4 border-b border-gray-100 px-4 py-3">
        {Array.from({ length: cols }).map((_, j) => (
          <Skeleton key={j} variant="text" height={14} className="flex-1" />
        ))}
      </div>
    ))}
  </div>
)

export default Skeleton