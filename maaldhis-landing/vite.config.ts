import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const siteUrl = env.VITE_SITE_URL || 'https://maaldhis-landing.test';
  let siteHost = 'maaldhis-landing.test';
  try {
    siteHost = new URL(siteUrl).hostname;
  } catch {
    // keep default
  }

  return {
    plugins: [react()],
    base: '/',
    server: {
      host: true,
      cors: true,
      allowedHosts: [siteHost, 'maaldhis-landing.test', 'localhost', '127.0.0.1'],
    },
    preview: {
      host: true,
      cors: true,
      allowedHosts: [siteHost, 'maaldhis-landing.test', 'localhost', '127.0.0.1'],
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
