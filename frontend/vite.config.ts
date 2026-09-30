import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { visualizer } from 'rollup-plugin-visualizer'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve, relative } from 'node:path'

function buildVersion() {
  const root = process.cwd()
  const files: string[] = []
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name)
      if (entry.isDirectory()) visit(path)
      else if (!entry.name.includes('.test.')) files.push(path)
    }
  }
  visit(resolve(root, 'src'))
  files.push(resolve(root, 'package-lock.json'), resolve(root, 'vite.config.ts'))
  const hash = createHash('sha256')
  hash.update(process.env.VITE_PILOT === 'true' ? 'pilot' : 'demo')
  for (const file of files.sort()) {
    hash.update(relative(root, file).replaceAll('\\', '/'))
    hash.update(readFileSync(file, 'utf8').replaceAll('\r\n', '\n'))
  }
  return {
    version: `${process.env.VITE_PILOT === 'true' ? '0.2.0-pilot.1' : '0.1.0'}+${hash.digest('hex').slice(0, 12)}`,
  }
}

export default defineConfig(({ mode }) => {
  const version = buildVersion()
  const env = loadEnv(mode, '.', '')
  // Default entspricht dem Compose-Mapping (Host: 8095 -> Container: 8080).
  // In CI wird zusaetzlich VITE_API_TARGET explizit gesetzt (siehe ci.yml).
  // Achtung: loadEnv liest nur .env-Dateien, Prozess-Env muss separat gelesen werden.
  const apiTarget = process.env.VITE_API_TARGET ?? env.VITE_API_TARGET ?? 'http://localhost:8095'

  return {
    define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(version.version) },
    plugins: [
      {
        name: 'app-version',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(version) })
        },
        configureServer(server) {
          server.middlewares.use('/version.json', (_request, response) => {
            response.setHeader('Content-Type', 'application/json')
            response.setHeader('Cache-Control', 'no-store')
            response.end(JSON.stringify(version))
          })
        },
      },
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
        '/healthz': {
          target: apiTarget,
          changeOrigin: true,
          rewrite: () => '/actuator/health',
        },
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
