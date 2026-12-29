import { defineConfig } from 'vite';

// Arena previews are served from a proxied hostname, so accept that host explicitly.
export default defineConfig({
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
