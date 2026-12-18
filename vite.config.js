import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import Pages from "vite-plugin-pages";
import viteCompression from "vite-plugin-compression";

// https://vitejs.dev/config/
export default defineConfig({
  base: "/",
  plugins: [
    react(),
    Pages({
      dirs: "src/pages",
      extensions: ["jsx", "js"],
    }),
    viteCompression({ algorithm: "gzip", ext: ".gz" }),
    viteCompression({ algorithm: "brotliCompress", ext: ".br" }),
  ],
  server: {
    // Dev uniquement : proxy l'API vers le backend Express local.
    proxy: {
      "/api": { target: "http://localhost:5500", changeOrigin: true },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@assets": path.resolve(__dirname, "./src/assets"),
      "@components": path.resolve(__dirname, "./src/components"),
      "@pages": path.resolve(__dirname, "./src/pages"),
      "@styles": path.resolve(__dirname, "./src/styles"),
      "@layout": path.resolve(__dirname, "./src/components/layout"),
    },
  },
  build: {
    // Le front est buildé DANS le backend, qui sert ces fichiers statiques.
    emptyOutDir: true,
    outDir: "./BACK/assets",
    sourcemap: false,
    cssCodeSplit: true,
    minify: "esbuild",
    rollupOptions: {
      output: {
        entryFileNames: "plugin.js",
        assetFileNames: "[name][extname]",
        chunkFileNames: "[name]-[hash].js",
        manualChunks(id) {
          if (id.includes("/src/pages/")) {
            const name = id.split("/src/pages/")[1].split(".")[0];
            return `page-${name}`;
          }
          // Tout node_modules dans UN SEUL chunk vendor : pas de dépendance
          // circulaire entre chunks, react + react-dom garantis dans le même
          // module (évite l'erreur __SECRET_INTERNALS_DO_NOT_USE...).
          if (id.includes("/node_modules/")) return "vendor";
        },
      },
    },
    target: ["es2022", "edge92", "firefox91", "chrome92", "safari15"],
  },
});
