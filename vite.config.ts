import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' para funcionar em qualquer subcaminho do GitHub Pages
export default defineConfig({
  base: './',
  plugins: [react()],
})
