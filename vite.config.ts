import { rmSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { hashPackKeys } from "./scripts/i18n-hash-keys";

// PSI "Render blocking requests": inline the generated entry CSS into index.html.
function inlineEntryCss(): Plugin {
  return {
    name: "inline-entry-css",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        return html.replace(/<link rel="stylesheet"[^>]*? href="([^"]+\.css)"[^>]*>/g, (tag, href: string) => {
          const asset = bundle[href.replace(/^\//, "")];
          if (!asset || asset.type !== "asset") return tag;
          const css = typeof asset.source === "string" ? asset.source : new TextDecoder().decode(asset.source);
          return `<style>${css.replace(/<\/style/gi, "<\\/style")}</style>`;
        });
      },
    },
  };
}

// Exclude promo-only font files from the production bundle.
function excludePromoFonts(): Plugin {
  let outDir = "dist";
  return {
    name: "exclude-promo-fonts",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      rmSync(path.join(outDir, "fonts"), { recursive: true, force: true });
    },
  };
}

// English packs (src/i18n/en/*.ts): ship hashKey(thai) instead of the Thai text as keys (spec §6.2 budget).
// Build only; in dev the packs keep readable keys and t() hashes them when they are registered.
function hashI18nPackKeys(): Plugin {
  return {
    name: "i18n-hash-pack-keys",
    apply: "build",
    enforce: "pre",
    transform(code, id) {
      const file = id.split("?")[0].replace(/\\/g, "/");
      if (!/\/src\/i18n\/en\/[^/]+\.ts$/.test(file)) return null;
      return { code: hashPackKeys(code, file), map: null };
    },
  };
}

export default defineConfig({
  plugins: [hashI18nPackKeys(), react(), tailwindcss(), inlineEntryCss(), excludePromoFonts()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
