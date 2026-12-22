import { useState } from 'react'
import { SafeImage } from './SafeImage'
import { cn } from '../utils/cn'

export interface GalleryImage {
  url: string
  alt: string
}

interface ProductGalleryProps {
  images: GalleryImage[]
  productName: string
}

/** Main image with a thumbnail rail. Falls back to a neutral placeholder. */
export function ProductGallery({ images, productName }: ProductGalleryProps) {
  const [active, setActive] = useState(0)
  const safeImages = images.length > 0 ? images : [{ url: '', alt: productName }]
  const current = safeImages[Math.min(active, safeImages.length - 1)]

  return (
    <div className="flex flex-col gap-3">
      <SafeImage
        src={current.url}
        alt={current.alt || productName}
        className="aspect-square w-full rounded-card border border-line"
        loading="eager"
      />
      {safeImages.length > 1 && (
        <ul className="flex flex-wrap gap-2">
          {safeImages.map((image, index) => (
            <li key={`${image.url}-${index}`}>
              <button
                type="button"
                onClick={() => setActive(index)}
                aria-label={`View image ${index + 1} of ${safeImages.length}`}
                aria-current={index === active}
                className={cn(
                  'size-16 overflow-hidden rounded-btn border bg-page transition-base',
                  index === active
                    ? 'border-accent ring-2 ring-accent/20'
                    : 'border-line hover:border-muted/40',
                )}
              >
                <SafeImage src={image.url} alt="" className="h-full w-full" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
