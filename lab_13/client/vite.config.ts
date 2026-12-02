import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// UI on :5186, API proxied to the server on :3013.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5186,
    strictPort: true,
    proxy: { "/api": { target: "http://localhost:3013", changeOrigin: true } },
  },
});
