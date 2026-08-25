# Project Architecture & Explanation

## What is s3-enigma?

`@techbulls/s3-enigma` is a **Node.js TypeScript library** that wraps the official AWS S3 SDK client to provide **transparent, client-side end-to-end encryption** for objects stored in Amazon S3.

The core idea is simple: instead of calling `s3Client.send(new PutObjectCommand(...))` directly, you use `store.upload(...)` instead — and the library automatically encrypts your data **before** it leaves your application. On the way back out, `store.download(...)` automatically decrypts it. The encryption is entirely client-side, which means AWS never sees your plaintext data.

---

## Why it exists

S3 provides server-side encryption (SSE), but the encryption happens inside AWS — AWS holds the keys and can (in principle) read your data. `s3-enigma` encrypts data **before it leaves the calling process**, so only code with the correct encryption key can ever read the stored content.

---

## Repository layout

```
s3-enigma/
├── src/
│   ├── index.ts          # Public entry point — re-exports client.ts and types.ts
│   ├── client.ts         # S3ObjectStore class (upload + download with encryption)
│   ├── types.ts          # All TypeScript interfaces and type aliases
│   └── utils.ts          # deriveKey() — scrypt-based key derivation
│   └── __tests__/
│       ├── client.test.ts      # Unit tests (mocked S3)
│       ├── utils.test.ts       # Unit tests for key derivation
│       └── integration.test.ts # End-to-end tests against real S3
├── CLAUDE.md             # Guidance for AI coding tools
├── CHANGELOG.md          # Version history
├── package.json          # ESM-only package, pnpm workspace
└── tsconfig.json         # Strict TypeScript configuration
```

---

## Core concepts

### 1. S3ObjectStore — the main class (`src/client.ts`)

This is the only class consumers need to know about. It takes an `S3Client` instance and wraps it:

```
constructor(
  client:           S3Client          — your configured AWS SDK client
  key?:             string            — encryption password (or set ENCRYPTION_KEY env var)
  mode?:            'encrypt'|'passthrough'  — default 'encrypt'
  customEncryption?: CustomEncryption — optional bring-your-own cipher
  scryptOptions?:   ScryptOptions     — tune scrypt cost parameters
)
```

The class exposes two methods — `upload()` and `download()` — and the underlying `client` property for any other S3 operations (list, delete, copy, etc.).

### 2. Encryption algorithm — AES-256-GCM

When `mode === 'encrypt'` and no custom cipher is provided, every upload goes through these steps:

| Step | Detail |
|------|--------|
| **1. Buffer conversion** | `string` / `Buffer` / `Uint8Array` body normalised to `Buffer` |
| **2. IV generation** | `crypto.randomBytes(12)` — 96-bit initialisation vector, unique per upload |
| **3. Salt generation** | `crypto.randomBytes(16)` — 128-bit salt, unique per upload |
| **4. Key derivation** | scrypt(password, salt) → 32-byte key (see below) |
| **5. Encryption** | AES-256-GCM produces ciphertext + a 16-byte authentication tag |
| **6. Metadata storage** | IV, salt, and auth tag are base64-encoded and stored in S3 object metadata headers |

On download, the process reverses: metadata is read back, the key is re-derived from the stored salt, and AES-256-GCM decrypts and **verifies integrity** via the auth tag. If the data has been tampered with, GCM authentication fails and an error is thrown.

### 3. Key derivation — scrypt (`src/utils.ts`)

Raw passwords are rarely suitable as AES keys. `deriveKey()` runs the **scrypt** memory-hard KDF to stretch the user's password into a 32-byte key:

```
scrypt(password, salt, keyLen=32, { N=16384, r=8, p=1 })
```

- **N (cost factor)** — higher values require more CPU and RAM, making brute-force attacks expensive. Can be increased to `65536` (2^16) or more via `scryptOptions`.
- Per-upload random salt means two uploads of the same plaintext produce completely different ciphertexts and derived keys.

### 4. S3 metadata headers

All encryption parameters travel alongside the object, stored in S3 user-defined metadata:

| Header | Value |
|--------|-------|
| `x-amz-encryption` | `aes-256-gcm` or `custom` |
| `x-amz-iv` | Base64 initialisation vector |
| `x-amz-salt` | Base64 salt |
| `x-amz-auth-tag` | Base64 GCM authentication tag |
| `x-amz-custom-*` | Arbitrary metadata from a custom cipher |

The library validates that total metadata size stays within S3's 2 KB limit.

### 5. Mode system

| Mode | Upload | Download |
|------|--------|----------|
| `encrypt` | Encrypts with AES-256-GCM (or custom) | Decrypts; throws if metadata missing |
| `passthrough` | Passes body straight to S3 | Returns S3 stream unmodified |

Mode is set at construction time but can be overridden **per-operation** by passing `Mode` inside the `upload()` or `download()` options object.

### 6. Custom encryption (`CustomEncryption`)

For teams with specific compliance requirements, the built-in cipher can be replaced entirely:

```typescript
const customEncryption: CustomEncryption = {
  encrypt: (data: Buffer, key: string) => {
    // return { data: Buffer, metadata: Record<string, string> }
  },
  decrypt: (data: Buffer, key: string, metadata: Record<string, string>) => {
    // return Buffer
  },
};
const store = new S3ObjectStore(s3Client, 'key', 'encrypt', customEncryption);
```

Custom metadata keys are automatically prefixed with `x-amz-custom-` on the way in and stripped on the way out. Keys that start with `x-amz-` are rejected to prevent collisions.

---

## Data flow diagrams

### Upload (encrypt mode)

```
Application
    │
    │  upload({ Bucket, Key, Body, ... })
    ▼
S3ObjectStore.upload()
    │
    ├─ validate inputs (Bucket, Key, Body, Key path rules)
    │
    ├─ randomBytes(12) ──► IV
    ├─ randomBytes(16) ──► salt
    │
    ├─ deriveKey(password, salt) ──► secretKey  [scrypt]
    │
    ├─ AES-256-GCM encrypt(plaintext, secretKey, IV)
    │       └─► ciphertext + authTag
    │
    ├─ build Metadata: { x-amz-iv, x-amz-salt, x-amz-auth-tag, x-amz-encryption }
    │
    └─ S3Client.send(PutObjectCommand { Body: ciphertext, Metadata })
           │
           ▼
        AWS S3
```

### Download (encrypt mode)

```
AWS S3
    │
    │  GetObjectCommand response: { Body: stream, Metadata }
    ▼
S3ObjectStore.download()
    │
    ├─ extract x-amz-iv, x-amz-salt, x-amz-auth-tag from Metadata
    ├─ validate lengths (IV=12, salt=16, authTag=16)
    │
    ├─ deriveKey(password, salt) ──► secretKey  [scrypt]
    │
    ├─ AES-256-GCM decipher.setAuthTag(authTag)
    │
    ├─ pipe: S3 stream ──► AES-GCM decipher ──► decryptedStream
    │
    └─ return { Body: decryptedStream, ContentType, ContentLength, Metadata }
           │
           ▼
        Application
```

---

## TypeScript types (`src/types.ts`)

| Type / Interface | Purpose |
|-----------------|---------|
| `ModeType` | `'encrypt' \| 'passthrough'` |
| `UploadBody` | `string \| Buffer \| Uint8Array` |
| `UploadOptions` | Extends `PutObjectCommandInput`, adds `Body?: UploadBody`, `Mode?: ModeType` |
| `DownloadOptions` | Extends `GetObjectCommandInput`, adds `Mode?: ModeType` |
| `DownloadResult` | `{ Body: Readable, ContentType?, ContentLength?, Metadata? }` |
| `EncryptionMetadata` | `Record<string, string>` — custom cipher metadata |
| `EncryptResult` | `{ data: Buffer, metadata: EncryptionMetadata }` |
| `EncryptFunction` | Signature for a custom encrypt function |
| `DecryptFunction` | Signature for a custom decrypt function |
| `CustomEncryption` | `{ encrypt: EncryptFunction, decrypt: DecryptFunction }` |
| `ScryptOptions` | `{ N?, r?, p? }` — scrypt cost parameters |

---

## Testing strategy

| Test file | Scope | AWS credentials needed? |
|-----------|-------|------------------------|
| `utils.test.ts` | `deriveKey()` determinism, error cases | No |
| `client.test.ts` | `upload()` / `download()` — mocked S3 via `aws-sdk-client-mock` | No |
| `integration.test.ts` | Full round-trip against real S3 bucket | Yes |

Run unit tests only with:
```bash
pnpm run test:unit
```

---

## Package characteristics

- **ESM-only** (`"type": "module"`) — no CommonJS output
- **Zero production dependencies** — only Node.js built-ins (`node:crypto`, `node:stream`, `node:util`) plus the `@aws-sdk/client-s3` peer dependency
- **Node.js 18+** required (native `scrypt` async, ESM)
- Published to npm as `@techbulls/s3-enigma`

---

## Security considerations

1. **Key management** — the encryption key is stored as a private, readonly field. It is not exposed on the `store` object. Use environment variables or a secrets manager (AWS Secrets Manager, HashiCorp Vault) rather than hardcoding keys.
2. **GCM authentication** — AES-256-GCM provides both confidentiality and integrity. Any bit-flip in the ciphertext or metadata causes decryption to throw, preventing silent data corruption.
3. **Per-upload randomness** — fresh IV and salt are generated for every upload using `crypto.randomBytes`, so identical plaintexts produce different ciphertexts.
4. **Metadata validation** — IV, salt, and auth-tag lengths are validated on download to detect corrupted objects early.
5. **Defence in depth** — this library can be used together with S3 server-side encryption (SSE-S3 or SSE-KMS) for an additional layer of protection.
