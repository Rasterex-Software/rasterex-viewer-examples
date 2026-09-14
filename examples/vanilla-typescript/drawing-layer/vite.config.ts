import { defineConfig } from "vite";

// Single-file build: everything inlined so the result can be dropped on any static host,
// or served from a Business Central control add-in's declared Scripts/StyleSheets.
export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } }
  }
});
