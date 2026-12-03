import type { ReactNode } from 'react'

interface FigureProps {
  src: string
  alt: string
  caption?: ReactNode
}

/** Responsive, lazily loaded image with an optional caption. Alt text is required. */
export function Figure({ src, alt, caption }: FigureProps) {
  return (
    <figure className="my-6 flex flex-col gap-2">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="border-border h-auto max-w-full rounded-2xl border"
      />
      {caption && <figcaption className="text-muted-foreground text-sm">{caption}</figcaption>}
    </figure>
  )
}
