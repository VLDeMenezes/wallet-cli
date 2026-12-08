# wallet-cli

An open-source CLI for streamlining wallet-backend development workflows. It currently provides two commands: generating TypeScript types from an OpenAPI specification and sending signed test webhooks.

## Requirements

- Node.js 20 or newer
- npm

## Getting started

Clone the repository, install its dependencies, and build the CLI:

```bash
npm install
npm run build
```

Run the CLI from the repository with:

```bash
node dist/index.js --help
```

## Commands

### `sync-api`

Fetches an OpenAPI JSON document, saves a local copy, and generates TypeScript types from it.

```bash
node dist/index.js sync-api \
  --url https://example.com/api-json \
  --out ./generated/wallet-api.ts \
  --spec-out ./generated/openapi.json
```

Options:

| Option                  | Description                              | Default                                                                               |
| ----------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------- |
| `-u, --url <url>`       | URL of the OpenAPI JSON document         | `WALLET_SWAGGER_URL`, or `http://localhost:3000/api-json`                             |
| `-o, --out <path>`      | Path for the generated TypeScript types  | `./generated/wallet-api.ts`                                                           |
| `-s, --spec-out <path>` | Path for the saved OpenAPI JSON document | `./generated/openapi.json`                                                            |
| `--json`                | Emit a minimal JSON result for automation | Disabled                                                                              |

The URL must return JSON, not the Swagger UI page. Set `WALLET_SWAGGER_URL` to your backend's OpenAPI JSON endpoint to change the default.

Output paths may be relative or absolute, and `~` / `~/...` is expanded to your home directory. Missing parent directories are created automatically.

With `--json`, stdout contains exactly one JSON object and no progress messages. On success it contains `ok`, `command`, the absolute output `files`, and `endpointCount`. On failure, stdout is empty, stderr contains `ok`, `command`, and `error`, and the process exits with code `1`. Without `--json`, the human-readable output remains unchanged.

### `webhook`

Builds and sends a test webhook, signed with HMAC-SHA256. The shared secret is required. Supported events are `deposit.settled`, `transfer.settled`, and `transfer.failed`.

```bash
WALLET_WEBHOOK_SECRET=your-local-secret \
  node dist/index.js webhook deposit.settled \
  --url http://localhost:3000/webhooks/psp \
  --user-id usr_demo_001 \
  --amount 50.00 \
  --currency EUR
```

Options:

| Option                  | Description                           | Default                                                       |
| ----------------------- | ------------------------------------- | ------------------------------------------------------------- |
| `-u, --url <url>`       | Webhook endpoint URL                  | `WALLET_WEBHOOK_URL`, or `http://localhost:3000/webhooks/psp` |
| `-s, --secret <secret>` | Shared HMAC secret                    | `WALLET_WEBHOOK_SECRET`                                       |
| `--user-id <id>`        | Test user ID                          | `usr_demo_001`                                                |
| `--tx-id <id>`          | Transaction ID                        | Generated for each request                                    |
| `--amount <amount>`     | Transaction amount                    | Event-specific test amount                                    |
| `--currency <code>`     | Currency code                         | `EUR`                                                         |
| `--reason <reason>`     | Failure reason for `transfer.failed`  | `INSUFFICIENT_FUNDS`                                          |
| `--header-name <name>`  | Request header used for the signature | `X-Wallet-Signature`                                          |

The command also sends an `X-Webhook-Id` header. Use a test endpoint and test credentials when experimenting.

## Platform support

The CLI runs on macOS, Linux, and Windows with Node.js 20 or newer.

- Runtime code uses only `node:fs/promises`, `node:path`, `node:os`, and `node:crypto`. There are no native or OS-specific runtime dependencies.
- Relative and absolute paths work on every platform. On Windows, both `/` and `\` separators are accepted.
- `~` and `~/...` are expanded to the home directory via `os.homedir()`.
- When installed globally or run through `npx`, npm provides the Windows `.cmd`/`.ps1` shims for the `wallet-cli` binary.

## Development

Source code is in `src/`. After making changes, run `npm run build` to compile the CLI and generate its type declarations.

### Tests

`npm test` builds the CLI and runs the black-box validation suite in `test/` using the Node.js built-in test runner. The suite covers nested output paths, `~` expansion, the default URL, webhook HMAC signing, and error handling.

## License

This project is licensed under the [MIT License](./LICENSE). You may use, copy, modify, distribute, sublicense, and sell copies of the software, provided the copyright and license notices are included.

## Build and Develop BY VLDM
