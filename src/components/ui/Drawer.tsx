import React, { useEffect } from 'react'
import { X } from 'lucide-react'
import IconButton from './IconButton'

interface DrawerProps {
  isOpen: boolean
  onClose: () => void
  title?: string
  description?: string
  children: React.ReactNode
  footer?: React.ReactNode
  side?: 'left' | 'right'
  size?: 'sm' | 'md' | 'lg'
  panelClass?: string
  overlayClassName?: string
}

const sideClasses = {
  left: {
    panel: 'left-0 animate-[slideInLeft_250ms_ease-out]',
    close: 'mr-auto',
  },
  right: {
    panel: 'right-0 animate-[slideInRight_250ms_ease-out]',
    close: 'ml-auto',
  },
}

const sizeClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
}

const Drawer: React.FC<DrawerProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  side = 'right',
  size = 'md',
  panelClass,
  overlayClassName,
}) => {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = ''
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
      <div
        className={overlayClassName ?? 'bg-white/5 backdrop-blur-[2px] animate-[fadeIn_200ms_ease-out]'}
        onClick={onClose}
      />
      <div
        className={[
          'absolute top-0 h-full w-full bg-panel shadow-2xl flex flex-col',
          sideClasses[side].panel,
          panelClass ?? sizeClasses[size],
        ].join(' ')}
      >
        {(title || description) && (
          <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
            <div>
              {title && <h2 className="text-lg font-semibold text-gray-900">{title}</h2>}
              {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
            </div>
            <IconButton variant="ghost" size="sm" onClick={onClose} aria-label="Close drawer">
              <X className="h-5 w-5" />
            </IconButton>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-3 border-t border-gray-100 px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

export default Drawer