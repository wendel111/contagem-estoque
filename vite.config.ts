import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,mjs,woff2}'], maximumFileSizeToCacheInBytes: 6_000_000, navigateFallback: 'index.html' },
      manifest: {
        name: 'Contagem de Estoque', short_name: 'Estoque', lang: 'pt-BR',
        description: 'Contagem periódica de estoque, offline.',
        start_url: './', scope: './', display: 'standalone', orientation: 'portrait',
        background_color: '#f4f7fb', theme_color: '#1d4ed8',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30000 },
})
