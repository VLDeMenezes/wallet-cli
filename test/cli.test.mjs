import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const CLI = path.join(ROOT, "dist", "index.js");
const pkg = JSON.parse(await fs.readFile(path.join(ROOT, "package.json"), "utf8"));

const SPEC = {
  openapi: "3.0.0",
  info: { title: "Wallet Test API", version: "1.0.0" },
  paths: {
    "/ping": {
      get: { responses: { "200": { description: "ok" } } },
    },
  },
};

/** Ejecuta la CLI y devuelve código, stdout y stderr sin lanzar. */
async function runCli(args, { cwd = ROOT, env = {}, timeout = 15_000 } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [CLI, ...args],
      { cwd, env: { ...process.env, ...env }, timeout },
    );
    return { code: 0, stdout, stderr };
  } catch (error) {
    return {
      code: typeof error.code === "number" ? error.code : 1,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
    };
  }
}

async function makeTempDir(prefix = "wallet-cli-") {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

async function cleanup(dir) {
  await fs.rm(dir, { recursive: true, force: true });
}

let specServer;
let specBase;

before(async () => {
  specServer = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(SPEC));
  });
  await new Promise((resolve) => specServer.listen(0, "127.0.0.1", resolve));
  specBase = `http://127.0.0.1:${specServer.address().port}`;
});

after(async () => {
  if (specServer) {
    await new Promise((resolve) => specServer.close(resolve));
  }
});

test("--version coincide con package.json", async () => {
  const { code, stdout } = await runCli(["--version"]);
  assert.equal(code, 0);
  assert.equal(stdout.trim(), pkg.version);
});

test("sync-api crea directorios anidados y genera spec + tipos", async () => {
  const cwd = await makeTempDir();
  try {
    const { code, stderr } = await runCli(
      [
        "sync-api",
        "--url",
        `${specBase}/api-json`,
        "--out",
        "./nested/deep/wallet-api.ts",
        "--spec-out",
        "./nested/spec/openapi.json",
      ],
      { cwd },
    );

    assert.equal(code, 0, stderr);

    const specPath = path.join(cwd, "nested", "spec", "openapi.json");
    const typesPath = path.join(cwd, "nested", "deep", "wallet-api.ts");

    const savedSpec = JSON.parse(await fs.readFile(specPath, "utf8"));
    assert.deepEqual(savedSpec, SPEC);

    const types = await fs.readFile(typesPath, "utf8");
    assert.match(types, /"\/ping"/);
  } finally {
    await cleanup(cwd);
  }
});

test("sync-api --json emite solo un resultado JSON en stdout", async () => {
  const cwd = await makeTempDir();
  try {
    const result = await runCli([
      "sync-api", "--json", "--url", `${specBase}/api-json`,
      "--out", "./generated/types.ts", "--spec-out", "./generated/spec.json",
    ], { cwd });

    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stderr, "");
    const realCwd = await fs.realpath(cwd);
    assert.deepEqual(JSON.parse(result.stdout), {
      ok: true,
      command: "sync-api",
      files: {
        types: path.join(realCwd, "generated/types.ts"),
        spec: path.join(realCwd, "generated/spec.json"),
      },
      endpointCount: 1,
    });
  } finally {
    await cleanup(cwd);
  }
});

test("sync-api --json envía los errores a stderr como JSON", async () => {
  const cwd = await makeTempDir();
  try {
    const result = await runCli([
      "sync-api", "--json", "--url", "http://127.0.0.1:1/api-json",
    ], { cwd });

    assert.equal(result.code, 1);
    assert.equal(result.stdout, "");
    assert.deepEqual(JSON.parse(result.stderr), {
      ok: false,
      command: "sync-api",
      error: "fetch failed",
    });
  } finally {
    await cleanup(cwd);
  }
});

test("sync-api expande ~ al home del usuario", async () => {
  const cwd = await makeTempDir();
  const home = await makeTempDir("wallet-cli-home-");
  try {
    const { code, stderr } = await runCli(
      [
        "sync-api",
        "--url",
        `${specBase}/api-json`,
        "--out",
        "~/wallet-out/wallet-api.ts",
        "--spec-out",
        "./spec.json",
      ],
      { cwd, env: { HOME: home, USERPROFILE: home } },
    );

    assert.equal(code, 0, stderr);

    const expanded = path.join(home, "wallet-out", "wallet-api.ts");
    await fs.access(expanded);

    // No debe haberse creado una carpeta literal "~" en el cwd.
    const literal = path.join(cwd, "~");
    await assert.rejects(fs.access(literal));
  } finally {
    await cleanup(cwd);
    await cleanup(home);
  }
});

test("sync-api usa un default de URL válido (con esquema y ruta)", async () => {
  const cwd = await makeTempDir();
  try {
    // Sin --url debe intentar http://localhost:3000/api-json, no "localhost:3000".
    const { stdout } = await runCli(["sync-api"], {
      cwd,
      env: { WALLET_SWAGGER_URL: "" },
      timeout: 8_000,
    });
    assert.match(stdout, /http:\/\/localhost:3000\/api-json/);
  } finally {
    await cleanup(cwd);
  }
});

test("webhook firma con HMAC-SHA256 y envía el payload correcto", async () => {
  let resolveCaptured;
  const captured = new Promise((resolve) => {
    resolveCaptured = resolve;
  });

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    resolveCaptured({
      headers: req.headers,
      body: Buffer.concat(chunks).toString("utf8"),
    });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ received: true }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const { code, stderr } = await runCli([
      "webhook",
      "deposit.settled",
      "--url",
      `${base}/webhooks/psp`,
      "--secret",
      "super-secret",
      "--amount",
      "10",
      "--currency",
      "usd",
    ]);

    assert.equal(code, 0, stderr);

    const { headers, body } = await captured;

    const signature = headers["x-wallet-signature"];
    assert.match(signature, /^t=\d+,v1=[a-f0-9]{64}$/);

    const [, timestamp, digest] = signature.match(
      /^t=(\d+),v1=([a-f0-9]{64})$/,
    );
    const expected = crypto
      .createHmac("sha256", "super-secret")
      .update(`${timestamp}.${body}`, "utf8")
      .digest("hex");
    assert.equal(digest, expected);

    assert.match(headers["x-webhook-id"], /^evt_[a-f0-9]{12}$/);

    const payload = JSON.parse(body);
    assert.equal(payload.type, "deposit.settled");
    assert.equal(payload.livemode, false);
    assert.equal(payload.data.amount, 10);
    assert.equal(payload.data.currency, "USD");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("webhook rechaza eventos no soportados con exit code 1", async () => {
  const { code, stderr } = await runCli([
    "webhook",
    "bogus.event",
    "--secret",
    "x",
    "--url",
    "http://127.0.0.1:1/webhooks",
  ]);
  assert.equal(code, 1);
  assert.match(stderr, /no válido/);
});

test("webhook exige el secreto HMAC", async () => {
  const { code, stderr } = await runCli(
    ["webhook", "deposit.settled", "--url", "http://127.0.0.1:1/webhooks"],
    { env: { WALLET_WEBHOOK_SECRET: "" } },
  );
  assert.equal(code, 1);
  assert.match(stderr, /Falta el secreto HMAC/);
});
