# s3-enigma

[![CI/CD](https://github.com/techbulls/s3-enigma/actions/workflows/ci.yml/badge.svg)](https://github.com/techbulls/s3-enigma/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@techbulls/s3-enigma.svg)](https://www.npmjs.com/package/@techbulls/s3-enigma)
[![npm downloads](https://img.shields.io/npm/dm/@techbulls/s3-enigma.svg)](https://www.npmjs.com/package/@techbulls/s3-enigma)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/)
[![pnpm](https://img.shields.io/badge/maintained%20with-pnpm-cc00ff.svg)](https://pnpm.io/)

[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=techbulls_s3-enigma&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=techbulls_s3-enigma)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=techbulls_s3-enigma&metric=coverage)](https://sonarcloud.io/summary/new_code?id=techbulls_s3-enigma)
[![Maintainability Rating](https://sonarcloud.io/api/project_badges/measure?project=techbulls_s3-enigma&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=techbulls_s3-enigma)
[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=techbulls_s3-enigma&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=techbulls_s3-enigma)
[![Reliability Rating](https://sonarcloud.io/api/project_badges/measure?project=techbulls_s3-enigma&metric=reliability_rating)](https://sonarcloud.io/summary/new_code?id=techbulls_s3-enigma)
[![Vulnerabilities](https://sonarcloud.io/api/project_badges/measure?project=techbulls_s3-enigma&metric=vulnerabilities)](https://sonarcloud.io/summary/new_code?id=techbulls_s3-enigma)
[![Bugs](https://sonarcloud.io/api/project_badges/measure?project=techbulls_s3-enigma&metric=bugs)](https://sonarcloud.io/summary/new_code?id=techbulls_s3-enigma)
[![Code Smells](https://sonarcloud.io/api/project_badges/measure?project=techbulls_s3-enigma&metric=code_smells)](https://sonarcloud.io/summary/new_code?id=techbulls_s3-enigma)

A TypeScript library that provides transparent end-to-end encryption for AWS S3 objects using AES-256-GCM encryption with scrypt key derivation.

## Features

- **AES-256-GCM Encryption** - Military-grade encryption for all stored objects
- **Custom Encryption Support** - Bring your own encryption/decryption functions
- **Configurable Modes** - Choose between `encrypt` (with encryption) or `passthrough` (without encryption)
- **Scrypt Key Derivation** - Secure memory-hard key derivation using Node.js built-in crypto
- **Transparent Encryption/Decryption** - Automatic handling during upload and download
- **Full AWS SDK Compatibility** - Wraps the official AWS S3 client
- **TypeScript Support** - Complete type definitions with strict mode
- **Zero External Dependencies** - Uses only Node.js built-in crypto modules for encryption

## Installation

```bash
npm install @techbulls/s3-enigma
```

or

```bash
pnpm install @techbulls/s3-enigma
```

or

```bash
yarn add @techbulls/s3-enigma
```

## Quick Start

```typescript
import { S3Client } from '@aws-sdk/client-s3';
import { S3ObjectStore } from '@techbulls/s3-enigma';

// Create an AWS S3 client
const s3Client = new S3Client({ region: 'us-east-1' });

// Create the encrypted store wrapper
const store = new S3ObjectStore(s3Client, 'your-secret-encryption-key');

// Upload encrypted data
await store.upload({
  Bucket: 'my-secure-bucket',
  Key: 'secret-file.txt',
  Body: 'This content will be encrypted automatically',
  ContentType: 'text/plain',
});

// Download and decrypt data
const result = await store.download({
  Bucket: 'my-secure-bucket',
  Key: 'secret-file.txt',
});

// result.Body is a readable stream with decrypted content
```

## Configuration

### Constructor Parameters

The `S3ObjectStore` constructor accepts the following parameters:

| Parameter          | Type               | Required | Description                                                           |
| ------------------ | ------------------ | -------- | --------------------------------------------------------------------- |
| `client`           | `S3Client`         | Yes      | An initialized AWS S3Client instance                                  |
| `key`              | `string`           | Yes\*    | Encryption key for AES-256-GCM or custom encryption                   |
| `mode`             | `ModeType`         | No       | Operation mode (`'encrypt'` or `'passthrough'`). Default: `'encrypt'` |
| `customEncryption` | `CustomEncryption` | No       | Custom encrypt/decrypt functions to replace default AES-256-GCM       |
| `scryptOptions`    | `ScryptOptions`    | No       | Custom scrypt parameters for key derivation (N, r, p)                 |

\*Required when using `encrypt` mode. Can also be provided via `ENCRYPTION_KEY` environment variable.

### Modes

- **`encrypt`** (default): Data is encrypted before upload and decrypted on download using AES-256-GCM.
- **`passthrough`**: Data is uploaded and downloaded without any encryption. Useful for non-sensitive data or when using S3's built-in encryption.

### Environment Variables

The library supports the following environment variables:

| Variable         | Description                                       |
| ---------------- | ------------------------------------------------- |
| `ENCRYPTION_KEY` | Fallback encryption key if not provided in config |

## API Reference

### `upload(input)`

Encrypts and uploads data to S3.

```typescript
await store.upload({
  Bucket: 'my-bucket',
  Key: 'path/to/file.txt',
  Body: 'content to encrypt', // string, Buffer, or Uint8Array
  ContentType: 'text/plain',
});

// Or with per-operation mode override
await store.upload({
  Bucket: 'my-bucket',
  Key: 'file.txt',
  Body: 'content',
  Mode: 'passthrough', // Skip encryption for this upload
});
```

**Parameters:**

- `input` - `UploadOptions` object (extends `PutObjectCommandInput`)
  - `Bucket` (required) - S3 bucket name
  - `Key` (required) - S3 object key
  - `Body` (required) - Content to encrypt and upload (string, Buffer, or Uint8Array)
  - `Mode` (optional) - Per-operation mode override (`'encrypt'` or `'passthrough'`)
  - All other `PutObjectCommandInput` options are supported

**Returns:** `PutObjectCommandOutput` from AWS SDK

### `download(input)`

Downloads and decrypts data from S3.

```typescript
const result = await store.download({
  Bucket: 'my-bucket',
  Key: 'path/to/file.txt',
});

// Or with per-operation mode override
const result = await store.download({
  Bucket: 'my-bucket',
  Key: 'file.txt',
  Mode: 'passthrough', // Skip decryption for this download
});

// result.Body is a Readable stream with decrypted content
```

**Parameters:**

- `input` - `DownloadOptions` object (extends `GetObjectCommandInput`)
  - `Bucket` (required) - S3 bucket name
  - `Key` (required) - S3 object key
  - `Mode` (optional) - Per-operation mode override (`'encrypt'` or `'passthrough'`)
  - All other `GetObjectCommandInput` options are supported

**Returns:**

- `Body` - Decrypted readable stream
- `ContentType` - Original content type
- `ContentLength` - Content length
- `Metadata` - S3 object metadata

## Examples

### Basic Usage

```typescript
import { S3Client } from '@aws-sdk/client-s3';
import { S3ObjectStore } from '@techbulls/s3-enigma';

const s3Client = new S3Client({ region: 'us-west-2' });
const store = new S3ObjectStore(s3Client, process.env.ENCRYPTION_KEY!);

// Upload a JSON object
const data = { userId: 123, sensitiveInfo: 'secret' };
await store.upload({
  Bucket: 'my-bucket',
  Key: 'users/123/data.json',
  Body: JSON.stringify(data),
  ContentType: 'application/json',
});
```

### Reading Downloaded Content

```typescript
import { Readable } from 'stream';

const result = await store.download({
  Bucket: 'my-bucket',
  Key: 'users/123/data.json',
});

// Convert stream to string
const chunks: Buffer[] = [];
for await (const chunk of result.Body as Readable) {
  chunks.push(Buffer.from(chunk));
}
const content = Buffer.concat(chunks).toString('utf-8');
const data = JSON.parse(content);
```

### Using with Buffer

```typescript
// Upload binary data
const imageBuffer = fs.readFileSync('photo.jpg');
await store.upload({
  Bucket: 'my-bucket',
  Key: 'images/photo.jpg',
  Body: imageBuffer,
  ContentType: 'image/jpeg',
});
```

### Passthrough Mode (No Encryption)

```typescript
import { S3Client } from '@aws-sdk/client-s3';
import { S3ObjectStore } from '@techbulls/s3-enigma';

// Use passthrough mode for non-sensitive data
const s3Client = new S3Client({ region: 'us-west-2' });
const store = new S3ObjectStore(s3Client, 'unused-key', 'passthrough');

// Data is uploaded without encryption
await store.upload({
  Bucket: 'my-public-bucket',
  Key: 'public/readme.txt',
  Body: 'This content is not encrypted',
  ContentType: 'text/plain',
});
```

### Per-Operation Mode Override

```typescript
const store = new S3ObjectStore(s3Client, 'my-secret-key'); // Default: encrypt

// This upload will skip encryption
await store.upload({
  Bucket: 'my-bucket',
  Key: 'public-file.txt',
  Body: 'Not sensitive',
  Mode: 'passthrough',
});

// This upload will use encryption (default)
await store.upload({
  Bucket: 'my-bucket',
  Key: 'secret-file.txt',
  Body: 'Sensitive data',
});

// Download without decryption
const result = await store.download({
  Bucket: 'my-bucket',
  Key: 'unencrypted-file.txt',
  Mode: 'passthrough',
});
```

### Custom Encryption

You can provide your own encryption/decryption functions to replace the default AES-256-GCM implementation:

```typescript
import { S3Client } from '@aws-sdk/client-s3';
import { S3ObjectStore, CustomEncryption } from '@techbulls/s3-enigma';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const customEncryption: CustomEncryption = {
  encrypt: (data: Buffer, key: string) => {
    // Your custom encryption logic
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-cbc', Buffer.from(key.padEnd(32)), iv);
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);

    return {
      data: encrypted,
      metadata: {
        iv: iv.toString('base64'),
        algorithm: 'aes-256-cbc',
      },
    };
  },
  decrypt: (data: Buffer, key: string, metadata) => {
    // Your custom decryption logic using the metadata
    const iv = Buffer.from(metadata.iv, 'base64');
    const decipher = createDecipheriv('aes-256-cbc', Buffer.from(key.padEnd(32)), iv);
    return Buffer.concat([decipher.update(data), decipher.final()]);
  },
};

const store = new S3ObjectStore(s3Client, 'my-secret-key', 'encrypt', customEncryption);

// Upload using custom encryption
await store.upload({
  Bucket: 'my-bucket',
  Key: 'file.txt',
  Body: 'Sensitive data',
});

// Download using custom decryption
const result = await store.download({
  Bucket: 'my-bucket',
  Key: 'file.txt',
});
```

**Custom Encryption Interface:**

```typescript
interface CustomEncryption {
  encrypt: (data: Buffer, key: string) => EncryptResult | Promise<EncryptResult>;
  decrypt: (data: Buffer, key: string, metadata: EncryptionMetadata) => Buffer | Promise<Buffer>;
}

interface EncryptResult {
  data: Buffer; // The encrypted data
  metadata: EncryptionMetadata; // Metadata to store for decryption
}

interface EncryptionMetadata {
  [key: string]: string; // Key-value pairs stored in S3 object metadata
}
```

**Notes:**

- Both `encrypt` and `decrypt` functions must be provided together
- Metadata keys are automatically prefixed with `x-amz-custom-` when stored in S3
- Custom encryption uses `x-amz-encryption: 'custom'` as the marker in S3 metadata
- Functions can be synchronous or asynchronous (return Promise)

### Environment-based Configuration

```typescript
import { S3Client } from '@aws-sdk/client-s3';
import { S3ObjectStore } from '@techbulls/s3-enigma';

// Set environment variable:
// ENCRYPTION_KEY=your-secret-key

const s3Client = new S3Client({ region: 'us-east-1' });
const store = new S3ObjectStore(s3Client);
// encryptionKey will be read from ENCRYPTION_KEY env var
```

## Security

### Encryption Details

- **Algorithm:** AES-256-GCM (Advanced Encryption Standard, 256-bit key, Galois/Counter Mode)
- **IV:** Random 12-byte initialization vector per upload
- **Authentication:** GCM authentication tag for integrity verification

### Key Derivation

Uses scrypt with the following parameters:

- **N (cost):** 16384 (2^14)
- **r (blockSize):** 8
- **p (parallelization):** 1
- **Output:** 32 bytes (256-bit key)

### Metadata Storage

Encryption metadata is stored in S3 object metadata:

**Default AES-256-GCM:**

- `x-amz-iv` - Base64-encoded initialization vector
- `x-amz-salt` - Base64-encoded salt for key derivation
- `x-amz-auth-tag` - Base64-encoded authentication tag
- `x-amz-encryption` - Set to `aes-256-gcm`

**Custom Encryption:**

- `x-amz-custom-*` - Custom metadata keys (prefixed automatically)
- `x-amz-encryption` - Set to `custom`

## TypeScript

The library is written in TypeScript and exports all types:

```typescript
import { S3ObjectStore } from '@techbulls/s3-enigma';
import type {
  ModeType,
  UploadOptions,
  DownloadOptions,
  DownloadResult,
  UploadBody,
  CustomEncryption,
  EncryptFunction,
  DecryptFunction,
  EncryptResult,
  EncryptionMetadata,
  ScryptOptions,
} from '@techbulls/s3-enigma';

// AWS SDK types should be imported directly from the AWS SDK
import type { PutObjectCommandInput, GetObjectCommandInput } from '@aws-sdk/client-s3';
```

## Using the Underlying S3 Client

The `S3ObjectStore` wraps an S3 client, which you can access for standard S3 operations:

```typescript
import { S3Client, ListObjectsV2Command, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { S3ObjectStore } from '@techbulls/s3-enigma';

const s3Client = new S3Client({ region: 'us-east-1' });
const store = new S3ObjectStore(s3Client, 'my-key');

// List objects (use the underlying client directly)
const listResult = await store.client.send(
  new ListObjectsV2Command({
    Bucket: 'my-bucket',
    Prefix: 'users/',
  })
);

// Delete object
await store.client.send(
  new DeleteObjectCommand({
    Bucket: 'my-bucket',
    Key: 'old-file.txt',
  })
);
```

## Advanced Configuration

### Custom Scrypt Parameters

For higher security requirements, you can configure the scrypt key derivation parameters:

```typescript
const store = new S3ObjectStore(
  s3Client,
  'your-key',
  'encrypt',
  undefined, // no custom encryption
  {
    N: 65536, // 2^16, 4x more secure than default (16384)
    r: 8, // block size (default)
    p: 1, // parallelization (default)
  }
);
```

Higher `N` values increase security but also increase computation time and memory usage.

## Error Handling

The library throws descriptive errors. Here's how to handle common cases:

```typescript
try {
  await store.upload({
    Bucket: 'my-bucket',
    Key: 'file.txt',
    Body: 'content',
  });
} catch (error) {
  if (error instanceof Error) {
    if (error.message.includes('Bucket is required')) {
      console.error('Missing bucket name');
    } else if (error.message.includes('encryption metadata is missing')) {
      console.error('Trying to decrypt an unencrypted file - use passthrough mode');
    } else if (error.message.includes('Failed to upload')) {
      console.error('S3 upload failed - check credentials and permissions');
    } else {
      console.error('Error:', error.message);
    }
  }
}
```

## Security Best Practices

1. **Key Management**
   - Never hardcode encryption keys in source code
   - Use environment variables or secret management services (AWS Secrets Manager, HashiCorp Vault)
   - Rotate keys periodically

2. **Key Storage**
   - Store keys in encrypted form when at rest
   - Never commit keys to version control

3. **Defense in Depth**
   - Consider using this library WITH S3 server-side encryption for additional protection
   - Use HTTPS for all S3 operations (default with AWS SDK)
   - Enable AWS CloudTrail for audit logs

4. **Access Control**
   - Use least-privilege IAM policies
   - Enable S3 bucket versioning for recovery

## Platform Support

This library is **Node.js only** and does not support browsers. It uses Node.js built-in modules:

- `node:crypto` (for AES-256-GCM encryption and scrypt)
- `node:stream` (for streaming)
- `node:util` (for promisify)

For browser environments, consider using server-side encryption or alternative libraries that use the Web Crypto API.

## Requirements

- Node.js 18+
- AWS credentials with S3 access

## Author

**Aditya Chaphekar** - [aditya.chaphekar@techbulls.com](mailto:aditya.chaphekar@techbulls.com)

## License

Licensed under the MIT License. See [LICENSE.md](LICENSE.md) for details.
