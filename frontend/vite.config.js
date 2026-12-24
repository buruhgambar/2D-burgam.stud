import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',                                  // alamat relatif, supaya bisa dimuat dari dalam Streamlit
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:8127' } },
  build: { chunkSizeWarningLimit: 900 },
})
