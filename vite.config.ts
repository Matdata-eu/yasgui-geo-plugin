import { defineConfig } from "vite";

// leaflet-draw is an IIFE that reads the global L; expose Leaflet on
// window before it executes.
const leafletPluginInterop = {
  name: "leaflet-plugin-interop",
  transform(code: string, id: string) {
    if (id.includes("leaflet-draw") && id.includes("leaflet.draw.js")) {
      return { code: `import L from 'leaflet';\nwindow.L = L;\n` + code, map: null };
    }
  },
};

export default defineConfig({
  root: "demo",
  publicDir: false,
  server: {
    host: "0.0.0.0",
    port: 3000,
    open: false,
  },
  optimizeDeps: {
    exclude: ["leaflet-draw"],
  },
  plugins: [leafletPluginInterop],
});
