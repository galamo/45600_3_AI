import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // A missing model must answer 404. The default ("spa") would answer with index.html instead.
  appType: "mpa",
});
