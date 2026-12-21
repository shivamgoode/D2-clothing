import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, mode }) => {
  if (command === "build" && mode === "static") {
    const { VITE_API_URL } = loadEnv(mode, process.cwd(), "VITE_");
    const endpoint = URL.canParse(VITE_API_URL) ? new URL(VITE_API_URL) : null;
    if (endpoint?.protocol !== "https:" || endpoint.pathname.replace(/\/+$/, "") !== "/api"
      || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
      throw new Error("Set VITE_API_URL to the live D2 API URL ending in /api, such as https://your-api.onrender.com/api, before building the static storefront.");
    }
  }

  return {
    plugins: [react()],
    server: {
      host: "0.0.0.0",
      port: 5173,
      proxy: {
        "/api": { target: "http://localhost:4000", changeOrigin: false },
      },
    },
  };
});
