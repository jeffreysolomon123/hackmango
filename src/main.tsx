import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import '@fontsource-variable/manrope'
import './index.css'
import App from './App.tsx'
import { AppShell } from './components/shell/AppShell'
import Build from './pages/Build'
import BuildPlan from './pages/BuildPlan'
import DemoDeck from './pages/DemoDeck'
import Intake from './pages/Intake'
import Overview from './pages/Overview'
import Blueprint from './pages/Blueprint'
import FinderPage from './pages/finder/FinderPage'
import Settings from './pages/Settings'
import Strategist from './pages/Strategist'
import Styleguide from './pages/Styleguide'
import { DiagramRenderRoute, DiagramsRoute } from './pages/diagrams/routes'

const router = createBrowserRouter([
  // The original chat app, kept as-is. The same logic now also runs inside /chat.
  { path: '/classic', element: <App /> },
  // Bare render target for the diagram screenshot script; no app chrome.
  { path: '/diagrams/render', element: <DiagramRenderRoute /> },
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Overview /> },
      // Chat lives on the home page now.
      { path: 'chat', element: <Navigate to="/" replace /> },
      { path: 'intake', element: <Intake /> },
      { path: 'finder', element: <FinderPage /> },
      { path: 'problem-miner', element: <Navigate to="/finder" replace /> },
      { path: 'blueprint', element: <Blueprint /> },
      { path: 'build', element: <Build /> },
      { path: 'strategist', element: <Strategist /> },
      { path: 'build-plan', element: <BuildPlan /> },
      { path: 'demo-deck', element: <DemoDeck /> },
      { path: 'diagrams', element: <DiagramsRoute /> },
      { path: 'settings', element: <Settings /> },
      { path: 'styleguide', element: <Styleguide /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

// Manrope must never fail silently: flag it on <html> (shows a visible notice) and in the console.
// (fonts.check() alone returns true when no Manrope @font-face exists at all, so look for a loaded face.)
window.addEventListener('load', async () => {
  await document.fonts.load("500 16px 'Manrope Variable'").catch(() => [])
  await document.fonts.ready
  const loaded = [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Manrope Variable' && f.status === 'loaded')
  if (!loaded) {
    document.documentElement.dataset.fontMissing = ''
    console.error('[hackmango] Manrope did not load; the UI is using a fallback font.')
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
