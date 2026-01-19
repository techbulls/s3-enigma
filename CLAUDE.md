# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is `@techbulls/s3-enigma`, a TypeScript library providing transparent end-to-end encryption for AWS S3 objects using AES-256-GCM with scrypt key derivation. It wraps the AWS S3 SDK client to automatically encrypt on upload and decrypt on download.

## Commands

```bash
pnpm install            # Install dependencies
pnpm run build          # Compile TypeScript to dist/
pnpm run lint           # Run ESLint
pnpm run lint:fix       # Run ESLint with auto-fix
pnpm run format         # Format code with Prettier
pnpm run format:check   # Check formatting without changes
pnpm run clean          # Remove dist directory
pnpm run test           # Run all tests
pnpm run test:unit      # Run unit tests only (no AWS credentials needed)
pnpm run test:integration # Run integration tests (requires AWS credentials)
pnpm run test:watch     # Run tests in watch mode
pnpm run test:coverage  # Run tests with coverage report
```

## Architecture

The library consists of four source files in `src/`:

- **index.ts** - Entry point that re-exports `client.ts` and `types.ts`
- **client.ts** - `S3ObjectStore` class that wraps `S3Client` with `upload()` and `download()` methods
- **types.ts** - TypeScript interfaces: `UploadOptions`, `DownloadOptions`, `ModeType`, `CustomEncryption`, etc.
- **utils.ts** - `deriveKey()` function using scrypt for key derivation

### Encryption Flow

**Upload (encrypt mode):**

1. Convert body to Buffer
2. Generate random 12-byte IV and 16-byte salt
3. Derive 256-bit key via scrypt
4. Encrypt with AES-256-GCM
5. Store IV, salt, and auth tag in S3 object metadata (`x-amz-*` headers)

**Download (encrypt mode):**

1. Fetch object and extract encryption metadata
2. Derive key using stored salt
3. Decrypt stream using stored IV and auth tag

### Mode System

- `'encrypt'` (default): Full AES-256-GCM encryption
- `'passthrough'`: Direct S3 operations without encryption
- Mode can be set at constructor level or per-operation via `Mode` property

### Custom Encryption

Users can provide custom `encrypt`/`decrypt` functions. Custom metadata is stored with `x-amz-custom-*` prefix.

## Key Technical Details

- ESM-only package (`"type": "module"` in package.json)
- Peer dependency on `@aws-sdk/client-s3` ^3.0.0
- Node.js 18+ required
- Uses pnpm as package manager
- Encryption key can be passed to constructor or read from `ENCRYPTION_KEY` env var
- Scrypt parameters are configurable via constructor's 5th argument
- Tests use vitest with aws-sdk-client-mock for mocking
