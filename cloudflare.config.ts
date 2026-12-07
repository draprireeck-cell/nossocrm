import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "crm-tag-klinik",
    entrypoint: "./worker/entry.ts",
    compatibilityDate: "2026-12-07",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
    },
    // Alertas TAG (P11): envia os e-mails pendentes a cada 15 minutos.
    triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
  }),
});
