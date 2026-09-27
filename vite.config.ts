import { defineConfig } from "vite";
import { sites } from "@openai/sites-vite-plugin";

export default defineConfig({
  base: process.env.BASE_PATH || "./",
  plugins: [
    ...(process.env.PAGES_BUILD === "true" ? [] : [sites()]),
    {
      name: "site-metadata",
      transformIndexHtml(html: string) {
        return html.replaceAll("__SITE_ORIGIN__", process.env.SITE_URL || "__SITE_ORIGIN__");
      },
    },
  ],
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1200,
  },
});
