import { defineConfig } from "vite";//{} → contains the configuration object passed to the function.
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
});