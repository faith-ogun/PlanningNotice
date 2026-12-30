import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import hosting from '../firebase.json' with { type: 'json' }

const proxy = { '/api': 'http://127.0.0.1:8765' }
const headers = Object.fromEntries(hosting.hosting.headers.find((h) => h.source === '**')!.headers.map((h) => [h.key, h.value]))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The call server on this machine (python3 server/local.py). On the website, Firebase Hosting passes /api on.
  server: { port: 5173, proxy },
  // The built site with the same security headers as the website: npm run build, then npm run preview
  preview: { port: 5173, proxy, headers },
  worker: { format: 'es' },
})
