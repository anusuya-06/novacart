import { ImageOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cn } from '../utils/cn'

interface SafeImageProps {
  src: string
  alt: string
  className?: string
  imgClassName?: string
  /** Rendered instead of the image when src is empty or fails to load. */
  fallback?: ReactNode
  loading?: 'lazy' | 'eager'
}

/**
 * <img> that never shows a broken-image icon: on error (or empty src) it swaps
 * to a neutral placeholder.
 */
export function SafeImage({
  src,
  alt,
  className,
  imgClassName,
  fallback,
  loading,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false)
  const showFallback = failed || !src

  if (showFallback) {
    return (
      <div
        className={cn(
          'flex items-center justify-center overflow-hidden bg-page text-muted/60',
          className,
        )}
        role="img"
        aria-label={alt}
      >
        {fallback ?? <ImageOff className="size-6" aria-hidden="true" />}
      </div>
    )
  }

  return (
    <div className={cn('overflow-hidden bg-page', className)}>
      <img
        src={src}
        alt={alt}
        loading={loading}
        onError={() => setFailed(true)}
        className={cn('h-full w-full object-cover', imgClassName)}
      />
    </div>
  )
}
