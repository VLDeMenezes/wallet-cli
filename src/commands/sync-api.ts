import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import openapiTS, { astToString } from "openapi-typescript";
import pc from "picocolors";

export interface SyncApiOptions {
  url: string;
  out: string;
  specOut: string;
  json?: boolean;
}

export interface SyncApiResult {
  ok: true;
  command: "sync-api";
  files: { types: string; spec: string };
  endpointCount: number;
}

/**
 * Resuelve una ruta de usuario de forma portable:
 * - Expande `~`, `~/...` y `~\...` al home del usuario (`os.homedir()`).
 * - Convierte rutas relativas a absolutas usando el directorio actual.
 * - Acepta `/` y `\` como separadores en Windows (lo hace `path.resolve`).
 */
export function resolveUserPath(input: string): string {
  let target = input;

  if (target === "~" || target.startsWith("~/") || target.startsWith("~\\")) {
    const rest = target.slice(1).replace(/^[\\/]+/, "");
    target = path.join(os.homedir(), rest);
  }

  return path.resolve(process.cwd(), target);
}

export async function runSyncApi(options: SyncApiOptions): Promise<SyncApiResult> {
  const { url, out, specOut, json = false } = options;

  if (!json) console.log(pc.cyan(`Descargando spec OpenAPI desde ${url}...`));
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(
      `Error al obtener Swagger (${response.status} ${response.statusText})`,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new Error(
      `La URL devolvió "${contentType}" en lugar de JSON. Verifica la ruta del JSON de Swagger (ej. /api-json).`,
    );
  }

  const rawSpecText = await response.text();
  const parsedSpec = JSON.parse(rawSpecText);

  const specPath = resolveUserPath(specOut);
  const outPath = resolveUserPath(out);

  await fs.mkdir(path.dirname(specPath), { recursive: true });
  await fs.mkdir(path.dirname(outPath), { recursive: true });

  await fs.writeFile(specPath, JSON.stringify(parsedSpec, null, 2), "utf8");

  const ast = await openapiTS(parsedSpec);
  const generatedTypes = astToString(ast);

  await fs.writeFile(outPath, generatedTypes, "utf8");

  const endpointCount = Object.keys(parsedSpec.paths ?? {}).length;
  if (!json) {
    console.log(pc.green(`✔ Tipos generados en: ${out}`));
    console.log(pc.dim(`  Spec guardada en: ${specOut} (${endpointCount} rutas detectadas)`));
  }

  return {
    ok: true,
    command: "sync-api",
    files: { types: outPath, spec: specPath },
    endpointCount,
  };
}
