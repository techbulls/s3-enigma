# s3-object-store

A TypeScript library that provides transparent end-to-end encryption for AWS S3 objects using AES-256-GCM encryption with Argon2id key derivation.

## Features

- **AES-256-GCM Encryption** - Military-grade encryption for all stored objects
- **Configurable Modes** - Choose between `encrypt` (with encryption) or `passthrough` (without encryption)
- **Argon2id Key Derivation** - Secure password-based key derivation (128 MiB memory, 3 iterations)
- **Transparent Encryption/Decryption** - Automatic handling during upload and download
- **Full AWS SDK Compatibility** - Extends the official AWS S3 client
- **TypeScript Support** - Complete type definitions with strict mode
- **Flexible Credentials** - Supports environment variables and instance metadata

## Installation

```bash
npm install s3-object-store
```

or

```bash
pnpm install s3-object-store
```

or

```bash
yarn add s3-object-store
```

## Quick Start

```typescript
import { S3ObjectStore } from 's3-object-store';

const store = new S3ObjectStore({
  bucket: 'my-secure-bucket',
  encryptionKey: 'your-secret-encryption-key',
  region: 'us-east-1',
});

// Upload encrypted data
await store.upload({
  Key: 'secret-file.txt',
  Body: 'This content will be encrypted automatically',
  ContentType: 'text/plain',
});

// Download and decrypt data
const result = await store.download({
  Key: 'secret-file.txt',
});

// result.Body is a readable stream with decrypted content
```

## Configuration

### Constructor Options

The `S3ObjectStore` constructor accepts all standard AWS S3 client options, plus:

| Option          | Type                          | Required | Description                                           |
| --------------- | ----------------------------- | -------- | ----------------------------------------------------- |
| `bucket`        | `string`                      | Yes      | Default S3 bucket for operations                      |
| `encryptionKey` | `string`                      | Yes\*    | Key used for encryption/decryption                    |
| `defaultMode`   | `'encrypt'` \| `'passthrough'` | No       | Mode of operation (default: `'encrypt'` if key provided) |
| `region`        | `string`                      | No       | AWS region (e.g., 'us-east-1')                        |
| `credentials`   | `object`                      | No       | AWS credentials object                                |

\*Required when using `encrypt` mode. Can also be provided via `ENCRYPTION_KEY` environment variable.

### Modes

- **`encrypt`** (default when encryption key is provided): Data is encrypted before upload and decrypted on download using AES-256-GCM.
- **`passthrough`**: Data is uploaded and downloaded without any encryption. Useful for non-sensitive data or when using S3's built-in encryption.

### Environment Variables

The library supports the following environment variables:

| Variable                | Description                                       |
| ----------------------- | ------------------------------------------------- |
| `ENCRYPTION_KEY`        | Fallback encryption key if not provided in config |
| `AWS_ACCESS_KEY_ID`     | AWS access key ID                                 |
| `AWS_SECRET_ACCESS_KEY` | AWS secret access key                             |

### AWS Credentials

Credentials are resolved in the following order:

1. Explicit credentials passed in config
2. Environment variables (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`)
3. EC2/ECS instance metadata (for Lambda, ECS, EC2 environments)

## API Reference

### `upload(input)`

Encrypts and uploads data to S3.

```typescript
await store.upload({
  Key: 'path/to/file.txt',
  Body: 'content to encrypt', // string, Buffer, or Uint8Array
  ContentType: 'text/plain',
  Bucket: 'optional-bucket', // Uses default bucket if omitted
});
```

**Parameters:**

- `Key` (required) - S3 object key
- `Body` (required) - Content to encrypt and upload (string, Buffer, or Uint8Array)
- `Bucket` (optional) - Overrides the default bucket
- All other `PutObjectCommandInput` options are supported

**Returns:** `PutObjectCommandOutput` from AWS SDK

### `download(input)`

Downloads and decrypts data from S3.

```typescript
const result = await store.download({
  Key: 'path/to/file.txt',
  Bucket: 'optional-bucket', // Uses default bucket if omitted
});

// result.Body is a Readable stream with decrypted content
```

**Parameters:**

- `Key` (required) - S3 object key
- `Bucket` (optional) - Overrides the default bucket
- All other `GetObjectCommandInput` options are supported

**Returns:**

- `Body` - Decrypted readable stream
- `ContentType` - Original content type
- `ContentLength` - Content length
- `Metadata` - S3 object metadata

## Examples

### Basic Usage

```typescript
import { S3ObjectStore } from 's3-object-store';

const store = new S3ObjectStore({
  bucket: 'my-bucket',
  encryptionKey: process.env.ENCRYPTION_KEY!,
  region: 'us-west-2',
});

// Upload a JSON object
const data = { userId: 123, sensitiveInfo: 'secret' };
await store.upload({
  Key: 'users/123/data.json',
  Body: JSON.stringify(data),
  ContentType: 'application/json',
});
```

### Reading Downloaded Content

```typescript
import { Readable } from 'stream';

const result = await store.download({ Key: 'users/123/data.json' });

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
  Key: 'images/photo.jpg',
  Body: imageBuffer,
  ContentType: 'image/jpeg',
});
```

### Passthrough Mode (No Encryption)

```typescript
// Use passthrough mode for non-sensitive data
const store = new S3ObjectStore({
  bucket: 'my-public-bucket',
  region: 'us-west-2',
  defaultMode: 'passthrough',
});

// Data is uploaded without encryption
await store.upload({
  Key: 'public/readme.txt',
  Body: 'This content is not encrypted',
  ContentType: 'text/plain',
});
```

### Environment-based Configuration

```typescript
// Set environment variables:
// ENCRYPTION_KEY=your-secret-key
// AWS_ACCESS_KEY_ID=AKIA...
// AWS_SECRET_ACCESS_KEY=...

const store = new S3ObjectStore({
  bucket: 'my-bucket',
  region: 'us-east-1',
  // encryptionKey will be read from ENCRYPTION_KEY env var
  // AWS credentials will be read from environment
});
```

## Security

### Encryption Details

- **Algorithm:** AES-256-GCM (Advanced Encryption Standard, 256-bit key, Galois/Counter Mode)
- **IV:** Random 12-byte initialization vector per upload
- **Authentication:** GCM authentication tag for integrity verification

### Key Derivation

Uses Argon2id with the following parameters:

- **Memory:** 128 MiB
- **Iterations:** 3
- **Parallelism:** 1
- **Output:** 32 bytes (256-bit key)

### Metadata Storage

Encryption metadata is stored in S3 object metadata:

- `x-amz-iv` - Base64-encoded initialization vector
- `x-amz-auth-tag` - Base64-encoded authentication tag
- `x-amz-encryption` - Encryption algorithm identifier

## Error Handling

The library throws descriptive errors for common issues:

```typescript
try {
  await store.upload({ Key: 'test.txt', Body: 'content' });
} catch (error) {
  // Handle errors:
  // - "Bucket not provided in object store config"
  // - "Encryption key not provided."
  // - "Body is required for encrypted upload"
  // - "Missing or invalid encryption metadata"
}
```

## TypeScript

The library is written in TypeScript and exports all types:

```typescript
import { S3ObjectStore } from 's3-object-store';
import type { PutObjectCommandInput, GetObjectCommandInput } from 's3-object-store';
```

## AWS SDK Compatibility

`S3ObjectStore` extends the AWS SDK S3 client, so you can use any standard S3 operations:

```typescript
// List objects (unencrypted operation)
const listResult = await store.send(
  new ListObjectsV2Command({
    Bucket: 'my-bucket',
    Prefix: 'users/',
  })
);

// Delete object
await store.send(
  new DeleteObjectCommand({
    Bucket: 'my-bucket',
    Key: 'old-file.txt',
  })
);
```

## Requirements

- Node.js 18+
- AWS credentials with S3 access

## License

Licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE) for details.
