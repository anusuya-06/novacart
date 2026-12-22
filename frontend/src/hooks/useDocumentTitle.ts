import { useEffect } from 'react'

/** Sets `document.title` to "<title> · NovaCart" for the lifetime of the component. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · NovaCart` : 'NovaCart'
    return () => {
      document.title = 'NovaCart'
    }
  }, [title])
}
