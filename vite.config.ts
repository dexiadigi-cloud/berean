import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages serves the site from https://<user>.github.io/berean/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' ? '/berean/' : '/',
}))
