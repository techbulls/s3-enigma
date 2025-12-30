# encrypted-s3-store

A TypeScript library that provides transparent end-to-end encryption for AWS S3 objects using AES-256-GCM encryption with scrypt key derivation.

## Features

- **AES-256-GCM Encryption** - Military-grade encryption for all stored objects
- **Configurable Modes** - Choose between `encrypt` (with encryption) or `passthrough` (without encryption)
- **Scrypt Key Derivation** - Secure memory-hard key derivation using Node.js built-in crypto
- **Transparent Encryption/Decryption** - Automatic handling during upload and download
- **Full AWS SDK Compatibility** - Wraps the official AWS S3 client
- **TypeScript Support** - Complete type definitions with strict mode
- **Zero External Dependencies** - Uses only Node.js built-in crypto modules for encryption

## Installation

```bash
npm install @techbulls/encrypted-s3-store
```

or

```bash
pnpm install @techbulls/encrypted-s3-store
```

or

```bash
yarn add @techbulls/encrypted-s3-store
```

## Quick Start

```typescript
import { S3ObjectStore, S3Client } from '@techbulls/encrypted-s3-store';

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

| Parameter | Type       | Required | Description                                                    |
| --------- | ---------- | -------- | -------------------------------------------------------------- |
| `client`  | `S3Client` | Yes      | An initialized AWS S3Client instance                           |
| `key`     | `string`   | Yes\*    | Encryption key for AES-256-GCM                                 |
| `mode`    | `ModeType` | No       | Operation mode (`'encrypt'` or `'passthrough'`). Default: `'encrypt'` |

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
  mode: 'passthrough', // Skip encryption for this upload
});
```

**Parameters:**

- `input` - `IUpload` object (extends `PutObjectCommandInput`)
  - `Bucket` (required) - S3 bucket name
  - `Key` (required) - S3 object key
  - `Body` (required) - Content to encrypt and upload (string, Buffer, or Uint8Array)
  - `mode` (optional) - Per-operation mode override (`'encrypt'` or `'passthrough'`)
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
  mode: 'passthrough', // Skip decryption for this download
});

// result.Body is a Readable stream with decrypted content
```

**Parameters:**

- `input` - `IDownload` object (extends `GetObjectCommandInput`)
  - `Bucket` (required) - S3 bucket name
  - `Key` (required) - S3 object key
  - `mode` (optional) - Per-operation mode override (`'encrypt'` or `'passthrough'`)
  - All other `GetObjectCommandInput` options are supported

**Returns:**

- `Body` - Decrypted readable stream
- `ContentType` - Original content type
- `ContentLength` - Content length
- `Metadata` - S3 object metadata

## Examples

### Basic Usage

```typescript
import { S3ObjectStore, S3Client } from '@techbulls/encrypted-s3-store';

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
  mode: 'passthrough',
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
  mode: 'passthrough',
});
```

### Environment-based Configuration

```typescript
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

- `x-amz-iv` - Base64-encoded initialization vector
- `x-amz-salt` - Base64-encoded salt for key derivation
- `x-amz-auth-tag` - Base64-encoded authentication tag
- `x-amz-encryption` - Encryption algorithm identifier

## Error Handling

The library throws descriptive errors for common issues:

```typescript
try {
  await store.upload({ Bucket: 'my-bucket', Key: 'test.txt', Body: 'content' });
} catch (error) {
  // Handle errors:
  // - "Encryption key not provided."
  // - "Body is required for upload"
  // - "No body returned from S3"
}
```

## TypeScript

The library is written in TypeScript and exports all types:

```typescript
import { S3ObjectStore } from '@techbulls/encrypted-s3-store';
import type { ModeType, IUpload, IDownload } from '@techbulls/encrypted-s3-store';
import type { PutObjectCommandInput, GetObjectCommandInput } from '@techbulls/encrypted-s3-store';
```

## Using the Underlying S3 Client

The `S3ObjectStore` wraps an S3 client, which you can access for standard S3 operations:

```typescript
import { S3Client, ListObjectsV2Command, DeleteObjectCommand } from '@techbulls/encrypted-s3-store';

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

## Requirements

- Node.js 18+
- AWS credentials with S3 access

## Author

**Aditya Chaphekar** - [aditya.chaphekar@techbulls.com](mailto:aditya.chaphekar@techbulls.com)

## License

Licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE) for details.
