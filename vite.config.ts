import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  server: {
    port: 3000,
    open: true
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        "01-basic-loading": resolve(__dirname, "vanilla-typescript/01-basic-document-loading/index.html"),
        "02-annotations": resolve(__dirname, "vanilla-typescript/02-annotations-and-styling/index.html"),
        "03-calibration": resolve(__dirname, "vanilla-typescript/03-measurement-calibration/index.html"),
        "04-layers-blocks": resolve(__dirname, "vanilla-typescript/04-cad-layers-and-blocks/index.html"),
        "05-compare-align": resolve(__dirname, "vanilla-typescript/05-compare-and-align/index.html"),
        "06-annotations-mgmt": resolve(__dirname, "vanilla-typescript/06-annotations-management/index.html"),
        "07-styling-override": resolve(__dirname, "vanilla-typescript/07-styling-and-properties/index.html")
      }
    }
  }
});
