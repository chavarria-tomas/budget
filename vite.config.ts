import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // GitHub Pages serves a project site at username.github.io/<repo>/, so the
  // production build needs every asset path prefixed accordingly. `vite dev`/
  // `vite preview` both resolve as command 'serve', so local testing stays at '/'.
  base: command === 'build' ? '/budget/' : '/',
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false, // registered manually in main.tsx, so we control the update-prompt UX
      manifest: false, // hand-written public/manifest.webmanifest is already linked in index.html
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
      },
      devOptions: {
        enabled: false, // avoid fighting Vite's dev-server HMR with a service worker while developing
      },
    }),
  ],
}))
