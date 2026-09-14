import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  // Default entspricht dem Compose-Mapping (Host: 8095 -> Container: 8080).
  // In CI wird zusaetzlich VITE_API_TARGET explizit gesetzt (siehe ci.yml).
  // Achtung: loadEnv liest nur .env-Dateien, Prozess-Env muss separat gelesen werden.
  const apiTarget =
    process.env.VITE_API_TARGET ?? env.VITE_API_TARGET ?? 'http://localhost:8095'

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': apiTarget,
        '/actuator': apiTarget,
      },
    },
  }
})
