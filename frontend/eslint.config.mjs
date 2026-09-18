// ESLint Flat Config — JT Health Frontend
// Stand: typescript-eslint unterstützt TypeScript 7 noch nicht
// (Tracking: typescript-eslint#10940). Daher:
//  - ESLint prüft JS/MJS/CJS (inkl. Config-Dateien)
//  - Prettier (`format:check`) prüft Formatierung aller Quellen
//  - `tsc -b` (Build) ist das Typ-Gate
// Sobald typescript-eslint TS >= 7.1 unterstützt, TS-Parser wieder aufnehmen.
import js from '@eslint/js'

export default [
  { ignores: ['dist/**', 'node_modules/**', 'test-results/**', 'playwright-report/**'] },
  js.configs.recommended,
]
