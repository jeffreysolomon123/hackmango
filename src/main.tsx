import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import './index.css'
import App from './App.tsx'
import { AppShell } from './components/shell/AppShell'
import BuildPlan from './pages/BuildPlan'
import Chat from './pages/Chat'
import DemoDeck from './pages/DemoDeck'
import Intake from './pages/Intake'
import Judge from './pages/Judge'
import Overview from './pages/Overview'
import Blueprint from './pages/Blueprint'
import FinderPage from './pages/finder/FinderPage'
import Settings from './pages/Settings'
import Strategist from './pages/Strategist'
import Styleguide from './pages/Styleguide'
import Submission from './pages/Submission'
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
      { path: 'chat', element: <Chat /> },
      { path: 'intake', element: <Intake /> },
      { path: 'finder', element: <FinderPage /> },
      { path: 'problem-miner', element: <Navigate to="/finder" replace /> },
      { path: 'blueprint', element: <Blueprint /> },
      { path: 'strategist', element: <Strategist /> },
      { path: 'build-plan', element: <BuildPlan /> },
      { path: 'demo-deck', element: <DemoDeck /> },
      { path: 'judge', element: <Judge /> },
      { path: 'submission', element: <Submission /> },
      { path: 'diagrams', element: <DiagramsRoute /> },
      { path: 'settings', element: <Settings /> },
      { path: 'styleguide', element: <Styleguide /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

// Satoshi must never fail silently: flag it on <html> (shows a visible notice) and in the console.
// (fonts.check() alone returns true when no Satoshi @font-face exists at all, so look for a loaded face.)
window.addEventListener('load', async () => {
  await document.fonts.load('500 16px Satoshi').catch(() => [])
  await document.fonts.ready
  const loaded = [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Satoshi' && f.status === 'loaded')
  if (!loaded) {
    document.documentElement.dataset.fontMissing = ''
    console.error('[hackmate] Satoshi did not load; the UI is using a fallback font.')
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
