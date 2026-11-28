import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // host:true exposes the dev server on the LAN. Phones need HTTPS for camera
  // access, which is added in Phase 12 (see docs/ROADMAP.md).
  server: { host: true },
});
