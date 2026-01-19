import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  PutObjectCommandOutput,
} from '@aws-sdk/client-s3';
import { S3ObjectStore } from '../client.js';
import { Readable } from 'node:stream';
import { sdkStreamMixin } from '@smithy/util-stream';

// Create mock S3 client
const s3Mock = mockClient(S3Client);

describe('S3ObjectStore', () => {
  beforeEach(() => {
    s3Mock.reset();
  });

  afterEach(() => {
    // Clean up environment variables
    delete process.env.ENCRYPTION_KEY;
  });

  describe('constructor', () => {
    it('should create instance with explicit key in encrypt mode', () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key');

      expect(store.mode).toBe('encrypt');
      expect(store.client).toBe(client);
    });

    it('should use ENCRYPTION_KEY environment variable if key not provided', () => {
      process.env.ENCRYPTION_KEY = 'env-test-key';
      const client = new S3Client({});
      const store = new S3ObjectStore(client);

      expect(store.mode).toBe('encrypt');
    });

    it('should throw if no key provided in encrypt mode', () => {
      const client = new S3Client({});

      expect(() => new S3ObjectStore(client)).toThrow(
        'Encryption key is required when mode is "encrypt"'
      );
    });

    it('should allow no key in passthrough mode', () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, undefined, 'passthrough');

      expect(store.mode).toBe('passthrough');
    });

    it('should accept custom scrypt options', () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key', 'encrypt', undefined, { N: 32768 });

      expect(store.mode).toBe('encrypt');
    });
  });

  describe('upload', () => {
    it('should throw if Body is missing', async () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key');

      await expect(store.upload({ Bucket: 'test-bucket', Key: 'test.txt' })).rejects.toThrow(
        'Body is required for upload'
      );
    });

    it('should throw if Bucket is missing', async () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key');

      await expect(store.upload({ Key: 'test.txt', Body: 'content' })).rejects.toThrow(
        'Bucket is required'
      );
    });

    it('should throw if Key is missing', async () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key');

      await expect(
        store.upload({ Bucket: 'test-bucket', Body: 'content' } as never)
      ).rejects.toThrow('Key is required for upload');
    });

    it('should throw if Key starts with /', async () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key');

      await expect(
        store.upload({ Bucket: 'test-bucket', Key: '/bad/key.txt', Body: 'content' })
      ).rejects.toThrow('S3 Key should not start with "/"');
    });

    it('should throw if Key contains backslash', async () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key');

      await expect(
        store.upload({ Bucket: 'test-bucket', Key: 'bad\\key.txt', Body: 'content' })
      ).rejects.toThrow('S3 Key should not contain backslashes');
    });

    it('should upload encrypted data with metadata', async () => {
      const mockResponse: PutObjectCommandOutput = {
        $metadata: { httpStatusCode: 200 },
        ETag: '"abc123"',
      };
      s3Mock.on(PutObjectCommand).resolves(mockResponse);

      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key-32-characters-long!!');

      await store.upload({
        Bucket: 'test-bucket',
        Key: 'test.txt',
        Body: 'Hello World',
      });

      // Verify the command was called
      const calls = s3Mock.commandCalls(PutObjectCommand);
      expect(calls.length).toBe(1);

      const input = calls[0]?.args[0]?.input;
      expect(input?.Bucket).toBe('test-bucket');
      expect(input?.Key).toBe('test.txt');
      expect(input?.Metadata?.['x-amz-encryption']).toBe('aes-256-gcm');
      expect(input?.Metadata?.['x-amz-iv']).toBeDefined();
      expect(input?.Metadata?.['x-amz-salt']).toBeDefined();
      expect(input?.Metadata?.['x-amz-auth-tag']).toBeDefined();
      // Body should be encrypted (different from original)
      expect(input?.Body).not.toBe('Hello World');
    });

    it('should upload unencrypted data in passthrough mode', async () => {
      const mockResponse: PutObjectCommandOutput = {
        $metadata: { httpStatusCode: 200 },
        ETag: '"abc123"',
      };
      s3Mock.on(PutObjectCommand).resolves(mockResponse);

      const client = new S3Client({});
      const store = new S3ObjectStore(client, undefined, 'passthrough');

      await store.upload({
        Bucket: 'test-bucket',
        Key: 'test.txt',
        Body: 'Hello World',
      });

      const calls = s3Mock.commandCalls(PutObjectCommand);
      expect(calls.length).toBe(1);

      const input = calls[0]?.args[0]?.input;
      expect(input?.Body).toBe('Hello World');
      expect(input?.Metadata?.['x-amz-encryption']).toBeUndefined();
    });

    it('should respect per-operation mode override', async () => {
      const mockResponse: PutObjectCommandOutput = {
        $metadata: { httpStatusCode: 200 },
        ETag: '"abc123"',
      };
      s3Mock.on(PutObjectCommand).resolves(mockResponse);

      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key', 'encrypt');

      await store.upload({
        Bucket: 'test-bucket',
        Key: 'test.txt',
        Body: 'Hello World',
        Mode: 'passthrough',
      });

      const calls = s3Mock.commandCalls(PutObjectCommand);
      const input = calls[0]?.args[0]?.input;
      expect(input?.Body).toBe('Hello World');
    });

    it('should support Buffer body', async () => {
      const mockResponse: PutObjectCommandOutput = {
        $metadata: { httpStatusCode: 200 },
        ETag: '"abc123"',
      };
      s3Mock.on(PutObjectCommand).resolves(mockResponse);

      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key-32-characters-long!!');

      await store.upload({
        Bucket: 'test-bucket',
        Key: 'test.bin',
        Body: Buffer.from([0x01, 0x02, 0x03]),
      });

      const calls = s3Mock.commandCalls(PutObjectCommand);
      expect(calls.length).toBe(1);
    });

    it('should support Uint8Array body', async () => {
      const mockResponse: PutObjectCommandOutput = {
        $metadata: { httpStatusCode: 200 },
        ETag: '"abc123"',
      };
      s3Mock.on(PutObjectCommand).resolves(mockResponse);

      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key-32-characters-long!!');

      await store.upload({
        Bucket: 'test-bucket',
        Key: 'test.bin',
        Body: new Uint8Array([0x01, 0x02, 0x03]),
      });

      const calls = s3Mock.commandCalls(PutObjectCommand);
      expect(calls.length).toBe(1);
    });

    it('should use custom encryption when provided', async () => {
      const mockResponse: PutObjectCommandOutput = {
        $metadata: { httpStatusCode: 200 },
        ETag: '"abc123"',
      };
      s3Mock.on(PutObjectCommand).resolves(mockResponse);

      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key', 'encrypt', {
        encrypt: (data, _key) => ({
          data: Buffer.from('CUSTOM_ENCRYPTED:' + data.toString()),
          metadata: { algorithm: 'custom-algo' },
        }),
        decrypt: (data, _key, _metadata) => {
          return Buffer.from(data.toString().replace('CUSTOM_ENCRYPTED:', ''));
        },
      });

      await store.upload({
        Bucket: 'test-bucket',
        Key: 'test.txt',
        Body: 'Hello',
      });

      const calls = s3Mock.commandCalls(PutObjectCommand);
      const input = calls[0]?.args[0]?.input;
      expect(input?.Metadata?.['x-amz-encryption']).toBe('custom');
      expect(input?.Metadata?.['x-amz-custom-algorithm']).toBe('custom-algo');
    });

    it('should throw if custom encryption returns invalid result', async () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key', 'encrypt', {
        encrypt: () => ({ data: 'not a buffer', metadata: {} }) as never,
        decrypt: () => Buffer.from(''),
      });

      await expect(
        store.upload({ Bucket: 'test-bucket', Key: 'test.txt', Body: 'Hello' })
      ).rejects.toThrow('must return a Buffer');
    });

    it('should throw if custom metadata key starts with x-amz-', async () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key', 'encrypt', {
        encrypt: (_data, _key) => ({
          data: Buffer.from('encrypted'),
          metadata: { 'x-amz-reserved': 'value' },
        }),
        decrypt: () => Buffer.from(''),
      });

      await expect(
        store.upload({ Bucket: 'test-bucket', Key: 'test.txt', Body: 'Hello' })
      ).rejects.toThrow('cannot start with "x-amz-"');
    });
  });

  describe('download', () => {
    it('should throw if Bucket is missing', async () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key');

      await expect(store.download({ Key: 'test.txt' })).rejects.toThrow('Bucket is required');
    });

    it('should throw if Key is missing', async () => {
      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key');

      await expect(store.download({ Bucket: 'test-bucket' } as never)).rejects.toThrow(
        'Key is required for download'
      );
    });

    it('should throw if encryption metadata is missing in encrypt mode', async () => {
      // Create a mock stream
      const stream = new Readable();
      stream.push('unencrypted data');
      stream.push(null);
      const sdkStream = sdkStreamMixin(stream);

      s3Mock.on(GetObjectCommand).resolves({
        Body: sdkStream,
        Metadata: {}, // No encryption metadata
      });

      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key');

      await expect(store.download({ Bucket: 'test-bucket', Key: 'test.txt' })).rejects.toThrow(
        'encryption metadata is missing'
      );
    });

    it('should return raw stream in passthrough mode', async () => {
      const stream = new Readable();
      stream.push('raw data');
      stream.push(null);
      const sdkStream = sdkStreamMixin(stream);

      s3Mock.on(GetObjectCommand).resolves({
        Body: sdkStream,
        ContentType: 'text/plain',
        Metadata: {},
      });

      const client = new S3Client({});
      const store = new S3ObjectStore(client, undefined, 'passthrough');

      const result = await store.download({ Bucket: 'test-bucket', Key: 'test.txt' });

      expect(result.ContentType).toBe('text/plain');

      // Read the stream
      const chunks: Buffer[] = [];
      for await (const chunk of result.Body) {
        chunks.push(Buffer.from(chunk));
      }
      const content = Buffer.concat(chunks).toString();
      expect(content).toBe('raw data');
    });

    it('should use custom decryption when provided', async () => {
      const stream = new Readable();
      stream.push('CUSTOM_ENCRYPTED:Hello World');
      stream.push(null);
      const sdkStream = sdkStreamMixin(stream);

      s3Mock.on(GetObjectCommand).resolves({
        Body: sdkStream,
        Metadata: {
          'x-amz-encryption': 'custom',
          'x-amz-custom-algorithm': 'custom-algo',
        },
      });

      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key', 'encrypt', {
        encrypt: (data, _key) => ({
          data: Buffer.from('CUSTOM_ENCRYPTED:' + data.toString()),
          metadata: { algorithm: 'custom-algo' },
        }),
        decrypt: (data, _key, _metadata) => {
          return Buffer.from(data.toString().replace('CUSTOM_ENCRYPTED:', ''));
        },
      });

      const result = await store.download({ Bucket: 'test-bucket', Key: 'test.txt' });

      const chunks: Buffer[] = [];
      for await (const chunk of result.Body) {
        chunks.push(Buffer.from(chunk));
      }
      const content = Buffer.concat(chunks).toString();
      expect(content).toBe('Hello World');
    });

    it('should throw if custom decryption returns non-Buffer', async () => {
      const stream = new Readable();
      stream.push('encrypted data');
      stream.push(null);
      const sdkStream = sdkStreamMixin(stream);

      s3Mock.on(GetObjectCommand).resolves({
        Body: sdkStream,
        Metadata: { 'x-amz-encryption': 'custom' },
      });

      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key', 'encrypt', {
        encrypt: () => ({ data: Buffer.from(''), metadata: {} }),
        decrypt: () => 'not a buffer' as never,
      });

      await expect(store.download({ Bucket: 'test-bucket', Key: 'test.txt' })).rejects.toThrow(
        'must return a Buffer'
      );
    });
  });

  describe('round-trip encryption/decryption', () => {
    it('should encrypt and decrypt data correctly', async () => {
      const originalContent = 'Hello, encrypted world!';
      let uploadedBody: Buffer | undefined;
      let uploadedMetadata: Record<string, string> | undefined;

      // Capture the uploaded data
      s3Mock.on(PutObjectCommand).callsFake((input) => {
        uploadedBody = input.Body as Buffer;
        uploadedMetadata = input.Metadata;
        return { $metadata: { httpStatusCode: 200 }, ETag: '"abc"' };
      });

      const client = new S3Client({});
      const store = new S3ObjectStore(client, 'test-key-32-characters-long!!');

      // Upload
      await store.upload({
        Bucket: 'test-bucket',
        Key: 'test.txt',
        Body: originalContent,
      });

      // Setup mock for download with the captured encrypted data
      s3Mock.on(GetObjectCommand).callsFake(() => {
        const stream = new Readable();
        stream.push(uploadedBody);
        stream.push(null);
        return {
          Body: sdkStreamMixin(stream),
          Metadata: uploadedMetadata,
        };
      });

      // Download
      const result = await store.download({
        Bucket: 'test-bucket',
        Key: 'test.txt',
      });

      // Read the decrypted content
      const chunks: Buffer[] = [];
      for await (const chunk of result.Body) {
        chunks.push(Buffer.from(chunk));
      }
      const decryptedContent = Buffer.concat(chunks).toString('utf8');

      expect(decryptedContent).toBe(originalContent);
    });
  });
});
