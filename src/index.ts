#!/usr/bin/env node
import { createRequire } from "node:module";
import { Command } from "commander";
import pc from "picocolors";
import { runSyncApi } from "./commands/sync-api.js";
import { runWebhook } from "./commands/webhook.js";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { version: string };

const program = new Command();

program
  .name("wallet-cli")
  .description("CLI interna para flujo de Beland")
  .version(pkg.version);

program
  .command("sync-api")
  .description(
    "Sincroniza tipos TypeScript desde el OpenAPI/Swagger json de tu backend",
  )
  .option(
    "-u, --url <url>",
    "URL del JSON de Swagger",
    process.env.WALLET_SWAGGER_URL || "http://localhost:3000/api-json",
  )
  .option(
    "-o, --out <path>",
    "Ruta de salida de los tipos generados",
    "./generated/wallet-api.ts",
  )
  .option(
    "-s, --spec-out <path>",
    "Ruta donde guardar el snapshot del OpenAPI JSON",
    "./generated/openapi.json",
  )
  .option("--json", "Emite un resultado JSON mínimo para automatización")
  .action(async (opts) => {
    try {
      const result = await runSyncApi(opts);
      if (opts.json) console.log(JSON.stringify(result));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (opts.json) {
        console.error(JSON.stringify({ ok: false, command: "sync-api", error: message }));
      } else {
        console.error(pc.red(`✖ Error en sync-api: ${message}`));
      }
      process.exitCode = 1;
    }
  });

program
  .command("webhook")
  .description("Envía un evento de webhook firmado con HMAC-SHA256 al backend")
  .argument(
    "<event>",
    "Evento a simular: deposit.settled | transfer.settled | transfer.failed",
  )
  .option(
    "-u, --url <url>",
    "URL del endpoint de webhooks en NestJS",
    process.env.WALLET_WEBHOOK_URL || "http://localhost:3000/webhooks/psp",
  )
  .option(
    "-s, --secret <secret>",
    "Secreto compartido para firmar con HMAC-SHA256",
    process.env.WALLET_WEBHOOK_SECRET || "",
  )
  .option("--user-id <id>", "ID de usuario de prueba")
  .option("--tx-id <id>", "ID de transacción de prueba")
  .option("--amount <amount>", "Monto de la operación (ej. 50.00)")
  .option("--currency <code>", "Código de moneda ISO", "EUR")
  .option("--reason <reason>", "Motivo de fallo para transfer.failed")
  .option(
    "--header-name <name>",
    "Nombre de la cabecera de firma",
    "X-Wallet-Signature",
  )
  .action(async (event, opts) => {
    try {
      await runWebhook({ ...opts, event });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(pc.red(`✖ Error en webhook: ${message}`));
      process.exitCode = 1;
    }
  });

await program.parseAsync();
