import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { visualizer } from 'rollup-plugin-visualizer'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  // Default entspricht dem Compose-Mapping (Host: 8095 -> Container: 8080).
  // In CI wird zusaetzlich VITE_API_TARGET explizit gesetzt (siehe ci.yml).
  // Achtung: loadEnv liest nur .env-Dateien, Prozess-Env muss separat gelesen werden.
  const apiTarget = process.env.VITE_API_TARGET ?? env.VITE_API_TARGET ?? 'http://localhost:8095'

  return {
    plugins: [
      react(),
      // Bundle-Report nur auf Wunsch: `ANALYZE=1 npm run build`
      // erzeugt dist/bundle-stats.html (git-ignoriert).
      ...(process.env.ANALYZE === '1'
        ? [visualizer({ filename: 'dist/bundle-stats.html', open: false })]
        : []),
    ],
    server: {
      port: 5173,
      proxy: {
        '/api': { target: apiTarget, changeOrigin: true },
        '/actuator': { target: apiTarget, changeOrigin: true },
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          // Schwere Vendor-Libs in eigene Chunks: bessere Cache-Trennung und
          // kleinere Route-Chunks (Haupt-Chunk war ~480 kB).
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-icons': ['lucide-react'],
            'vendor-radix': [
              '@radix-ui/react-avatar',
              '@radix-ui/react-dialog',
              '@radix-ui/react-dropdown-menu',
              '@radix-ui/react-label',
              '@radix-ui/react-select',
              '@radix-ui/react-separator',
              '@radix-ui/react-slot',
              '@radix-ui/react-switch',
              '@radix-ui/react-tabs',
              '@radix-ui/react-toast',
              '@radix-ui/react-tooltip',
            ],
            'vendor-dnd': ['@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
            'vendor-charts': ['recharts'],
          },
        },
      },
    },
  }
})
