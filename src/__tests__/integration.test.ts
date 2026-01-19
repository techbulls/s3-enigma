/**
 * Integration tests that require real AWS credentials and S3 access.
 *
 * These tests are skipped by default. To run them:
 * 1. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY environment variables
 * 2. Set TEST_S3_BUCKET environment variable (optional, defaults to creating a temp bucket)
 * 3. Run: pnpm test:integration
 *
 * Note: These tests will create and delete objects in S3.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { S3ObjectStore } from '../client.js';
import { Readable } from 'node:stream';
import { config } from 'dotenv';

config();
// Check if we have AWS credentials for integration tests
const hasAwsCredentials = process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY;
const testBucket = process.env.TEST_S3_BUCKET || 'test-encrypted-s3-store-integration';
const testKeyPrefix = `integration-test-${Date.now()}/`;

// Helper to read stream to string
async function streamToString(stream: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

// Helper to read stream to buffer
async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe.skipIf(!hasAwsCredentials)('Integration Tests', () => {
  let s3Client: S3Client;
  let store: S3ObjectStore;
  const testKeys: string[] = [];

  beforeAll(() => {
    s3Client = new S3Client({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    store = new S3ObjectStore(s3Client, 'integration-test-encryption-key-32!');
  });

  afterAll(async () => {
    // Clean up test objects
    for (const key of testKeys) {
      try {
        await s3Client.send(
          new DeleteObjectCommand({
            Bucket: testBucket,
            Key: key,
          })
        );
      } catch {
        // Ignore errors during cleanup
      }
    }
  });

  describe('upload and download', () => {
    it('should upload and download a string', async () => {
      const key = `${testKeyPrefix}string-test.txt`;
      testKeys.push(key);

      const originalContent = 'Hello, encrypted world! This is a test string.';

      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: originalContent,
        ContentType: 'text/plain',
      });

      const result = await store.download({
        Bucket: testBucket,
        Key: key,
      });

      expect(result.ContentType).toBe('text/plain');

      const content = await streamToString(result.Body);
      expect(content).toBe(originalContent);
    });

    it('should upload and download binary data', async () => {
      const key = `${testKeyPrefix}binary-test.bin`;
      testKeys.push(key);

      const originalBuffer = Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0xfd]);

      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: originalBuffer,
        ContentType: 'application/octet-stream',
      });

      const result = await store.download({
        Bucket: testBucket,
        Key: key,
      });

      const downloadedBuffer = await streamToBuffer(result.Body);
      expect(downloadedBuffer.equals(originalBuffer)).toBe(true);
    });

    it('should upload and download JSON', async () => {
      const key = `${testKeyPrefix}json-test.json`;
      testKeys.push(key);

      const originalData = {
        name: 'Test User',
        email: 'test@example.com',
        settings: { theme: 'dark', notifications: true },
      };

      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: JSON.stringify(originalData),
        ContentType: 'application/json',
      });

      const result = await store.download({
        Bucket: testBucket,
        Key: key,
      });

      const content = await streamToString(result.Body);
      const parsedData = JSON.parse(content);
      expect(parsedData).toEqual(originalData);
    });

    it('should preserve custom metadata', async () => {
      const key = `${testKeyPrefix}metadata-test.txt`;
      testKeys.push(key);

      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: 'Content with metadata',
        Metadata: {
          'custom-header-1': 'value1',
          'custom-header-2': 'value2',
        },
      });

      const result = await store.download({
        Bucket: testBucket,
        Key: key,
      });

      expect(result.Metadata?.['custom-header-1']).toBe('value1');
      expect(result.Metadata?.['custom-header-2']).toBe('value2');
    });
  });

  describe('passthrough mode', () => {
    it('should upload and download without encryption in passthrough mode', async () => {
      const key = `${testKeyPrefix}passthrough-test.txt`;
      testKeys.push(key);

      const passthroughStore = new S3ObjectStore(s3Client, undefined, 'passthrough');
      const originalContent = 'Unencrypted content';

      await passthroughStore.upload({
        Bucket: testBucket,
        Key: key,
        Body: originalContent,
      });

      const result = await passthroughStore.download({
        Bucket: testBucket,
        Key: key,
      });

      const content = await streamToString(result.Body);
      expect(content).toBe(originalContent);
    });

    it('should support per-operation passthrough override', async () => {
      const key = `${testKeyPrefix}override-test.txt`;
      testKeys.push(key);

      const originalContent = 'Content uploaded without encryption via override';

      // Store is in encrypt mode, but we override to passthrough
      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: originalContent,
        Mode: 'passthrough',
      });

      const result = await store.download({
        Bucket: testBucket,
        Key: key,
        Mode: 'passthrough',
      });

      const content = await streamToString(result.Body);
      expect(content).toBe(originalContent);
    });
  });

  describe('custom encryption', () => {
    it('should work with custom encryption functions', async () => {
      const key = `${testKeyPrefix}custom-encryption-test.txt`;
      testKeys.push(key);

      const customStore = new S3ObjectStore(s3Client, 'custom-key', 'encrypt', {
        encrypt: (data, _key) => ({
          // Simple XOR "encryption" for testing
          data: Buffer.from(data.map((byte) => byte ^ 0x42)),
          metadata: { algorithm: 'xor', mask: '0x42' },
        }),
        decrypt: (data, _key, _metadata) => {
          return Buffer.from(data.map((byte) => byte ^ 0x42));
        },
      });

      const originalContent = 'Custom encrypted content';

      await customStore.upload({
        Bucket: testBucket,
        Key: key,
        Body: originalContent,
      });

      const result = await customStore.download({
        Bucket: testBucket,
        Key: key,
      });

      const content = await streamToString(result.Body);
      expect(content).toBe(originalContent);
    });
  });

  describe('error handling', () => {
    it('should fail with wrong encryption key', async () => {
      const key = `${testKeyPrefix}wrong-key-test.txt`;
      testKeys.push(key);

      // Upload with one key
      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: 'Secret content',
      });

      // Try to download with different key
      const wrongKeyStore = new S3ObjectStore(s3Client, 'wrong-encryption-key-32-chars!!');

      const result = await wrongKeyStore.download({
        Bucket: testBucket,
        Key: key,
      });

      // Reading the stream should fail due to authentication tag mismatch
      await expect(streamToString(result.Body)).rejects.toThrow();
    });

    it('should fail to download encrypted file in passthrough mode as unencrypted', async () => {
      const key = `${testKeyPrefix}mode-mismatch-test.txt`;
      testKeys.push(key);

      // Upload encrypted
      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: 'Encrypted content',
      });

      // Download in passthrough mode - should get encrypted bytes
      const passthroughStore = new S3ObjectStore(s3Client, undefined, 'passthrough');
      const result = await passthroughStore.download({
        Bucket: testBucket,
        Key: key,
      });

      const content = await streamToString(result.Body);
      // Content should NOT match original (it's encrypted)
      expect(content).not.toBe('Encrypted content');
    });

    it('should throw when downloading unencrypted file in encrypt mode', async () => {
      const key = `${testKeyPrefix}unencrypted-download-test.txt`;
      testKeys.push(key);

      // Upload without encryption
      const passthroughStore = new S3ObjectStore(s3Client, undefined, 'passthrough');
      await passthroughStore.upload({
        Bucket: testBucket,
        Key: key,
        Body: 'Plain text content',
      });

      // Try to download with encryption mode
      await expect(
        store.download({
          Bucket: testBucket,
          Key: key,
        })
      ).rejects.toThrow('encryption metadata is missing');
    });
  });

  describe('large content', () => {
    it('should handle larger content (1MB)', async () => {
      const key = `${testKeyPrefix}large-content-test.bin`;
      testKeys.push(key);

      // Create 1MB of random-ish data
      const size = 1024 * 1024;
      const originalBuffer = Buffer.alloc(size);
      for (let i = 0; i < size; i++) {
        originalBuffer[i] = i % 256;
      }

      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: originalBuffer,
      });

      const result = await store.download({
        Bucket: testBucket,
        Key: key,
      });

      const downloadedBuffer = await streamToBuffer(result.Body);
      expect(downloadedBuffer.length).toBe(size);
      expect(downloadedBuffer.equals(originalBuffer)).toBe(true);
    });
  });

  describe('special characters in key', () => {
    it('should handle keys with spaces', async () => {
      const key = `${testKeyPrefix}file with spaces.txt`;
      testKeys.push(key);

      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: 'Content',
      });

      const result = await store.download({
        Bucket: testBucket,
        Key: key,
      });

      const content = await streamToString(result.Body);
      expect(content).toBe('Content');
    });

    it('should handle keys with unicode characters', async () => {
      const key = `${testKeyPrefix}fichier-été-日本語.txt`;
      testKeys.push(key);

      await store.upload({
        Bucket: testBucket,
        Key: key,
        Body: 'Unicode key content',
      });

      const result = await store.download({
        Bucket: testBucket,
        Key: key,
      });

      const content = await streamToString(result.Body);
      expect(content).toBe('Unicode key content');
    });
  });
});
