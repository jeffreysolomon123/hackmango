import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Defaults: UI on 5173, API server on 127.0.0.1:3001. A second copy (e.g. a mock
// instance next to a real one) can use HACKMATE_UI_PORT / HACKMATE_API_TARGET, with
// the server started using HACKMATE_PORT and HACKMATE_UI_ORIGINS to match.
const uiPort = Number(process.env.HACKMATE_UI_PORT) || 5173
const apiTarget = process.env.HACKMATE_API_TARGET ?? 'http://127.0.0.1:3001'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The API only accepts requests from this exact origin, so never drift to another port.
    port: uiPort,
    strictPort: true,
    // 127.0.0.1, not localhost: the server binds IPv4 only, and Node may resolve localhost to ::1.
    proxy: { '/api': apiTarget },
  },
})
