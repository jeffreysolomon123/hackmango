import { lazy, Suspense } from 'react'

// Diagrams pull in ELK and every lucide icon, so they load only when visited.
const DiagramsPageLazy = lazy(() => import('./DiagramsPage'))
const DiagramRenderLazy = lazy(() => import('./DiagramRender'))

export function DiagramsRoute() {
  return (
    <Suspense fallback={null}>
      <DiagramsPageLazy />
    </Suspense>
  )
}

/** Bare render target for the diagram screenshot script; no app chrome. */
export function DiagramRenderRoute() {
  return (
    <Suspense fallback={null}>
      <DiagramRenderLazy />
    </Suspense>
  )
}
