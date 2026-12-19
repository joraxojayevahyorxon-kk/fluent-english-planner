import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/fluent-english-planner/'

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['fluent-key.svg'],
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: `${base}index.html`,
      },
      manifest: {
        name: 'Fluent English Planner',
        short_name: 'Fluent',
        description: 'Plan, focus, practice and improve your English.',
        theme_color: '#6268dc',
        background_color: '#f7f8fb',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          {
            src: `${base}fluent-key.svg`,
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
})
