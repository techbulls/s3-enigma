/**
 * @fileoverview Core S3ObjectStore client implementation.
 * Provides transparent encryption/decryption for S3 objects using AES-256-GCM.
 *
 * @author Aditya Chaphekar <aditya.chaphekar@techbulls.com>
 * @license MIT
 */

import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { SdkStream } from '@aws-sdk/types';
import {
  CustomEncryption,
  DownloadResult,
  EncryptionMetadata,
  DownloadOptions,
  UploadOptions,
  ModeType,
  ScryptOptions,
} from './types.js';
import { deriveKey } from './utils.js';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';

/** S3 metadata size limit in bytes */
const S3_METADATA_SIZE_LIMIT = 2048;

/**
 * Calculates the total size of S3 metadata in bytes.
 * S3 counts both keys and values toward the 2KB limit.
 */
function calculateMetadataSize(metadata: Record<string, string>): number {
  return Object.entries(metadata).reduce((sum, [key, value]) => sum + key.length + value.length, 0);
}

/**
 * Validates that S3 metadata size doesn't exceed the 2KB limit.
 * @throws {Error} If metadata exceeds the limit
 */
function validateMetadataSize(metadata: Record<string, string>): void {
  const size = calculateMetadataSize(metadata);
  if (size > S3_METADATA_SIZE_LIMIT) {
    throw new Error(
      `S3 metadata size (${size} bytes) exceeds the 2KB limit. ` +
        'Reduce custom metadata or encryption metadata size.'
    );
  }
}

/**
 * S3 client wrapper with transparent end-to-end encryption support.
 *
 * Wraps an AWS S3 client to provide automatic encryption on upload
 * and decryption on download using AES-256-GCM with scrypt key derivation.
 *
 * @example
 * ```typescript
 * // Create an S3 client
 * const s3Client = new S3Client({ region: 'us-east-1' });
 *
 * // Create an encrypted store wrapper
 * const store = new S3ObjectStore(s3Client, 'my-secret-key');
 *
 * // Upload encrypted data
 * await store.upload({ Bucket: 'my-bucket', Key: 'secret.txt', Body: 'Sensitive data' });
 *
 * // Download and decrypt
 * const { Body } = await store.download({ Bucket: 'my-bucket', Key: 'secret.txt' });
 * ```
 */
export class S3ObjectStore {
  /** @type {ModeType} Current operation mode - 'encrypt' or 'passthrough' */
  readonly mode: ModeType;

  /** @type {string} Encryption key used for AES-256-GCM encryption */
  private readonly key: string;

  /** @type {string | undefined} Default S3 bucket for all operations */
  readonly bucket?: string;

  /** @type {S3Client} The underlying AWS S3 client instance */
  readonly client: S3Client;

  /** @type {CustomEncryption | undefined} Optional custom encryption/decryption functions */
  private readonly customEncryption?: CustomEncryption;

  /** @type {ScryptOptions | undefined} Optional scrypt parameters for key derivation */
  private readonly scryptOptions?: ScryptOptions;

  /**
   * Creates a new S3ObjectStore instance.
   *
   * @param client - An initialized AWS S3Client instance
   * @param key - Encryption key for AES-256-GCM. Falls back to ENCRYPTION_KEY environment variable if not provided.
   * @param mode - Operation mode ('encrypt' or 'passthrough'). Defaults to 'encrypt'.
   * @param customEncryption - Optional custom encryption/decryption functions to replace the default AES-256-GCM implementation.
   * @param scryptOptions - Optional scrypt parameters for key derivation (N, r, p). Defaults: N=16384, r=8, p=1.
   * @throws {Error} If no encryption key is provided in 'encrypt' mode and ENCRYPTION_KEY environment variable is not set
   *
   * @example
   * ```typescript
   * // With explicit key
   * const store = new S3ObjectStore(s3Client, 'my-secret-key');
   *
   * // With environment variable (ENCRYPTION_KEY)
   * const store = new S3ObjectStore(s3Client);
   *
   * // With passthrough mode (no encryption key required)
   * const store = new S3ObjectStore(s3Client, undefined, 'passthrough');
   *
   * // With custom encryption
   * const store = new S3ObjectStore(s3Client, 'key', 'encrypt', {
   *   encrypt: (data, key) => ({ data: myEncrypt(data, key), metadata: { myParam: '...' } }),
   *   decrypt: (data, key, metadata) => myDecrypt(data, key, metadata.myParam)
   * });
   *
   * // With custom scrypt parameters for higher security
   * const store = new S3ObjectStore(s3Client, 'key', 'encrypt', undefined, {
   *   N: 65536, // 2^16, 4x more secure than default
   *   r: 8,
   *   p: 1,
   * });
   * ```
   */
  constructor(
    client: S3Client,
    key?: string,
    mode?: ModeType,
    customEncryption?: CustomEncryption,
    scryptOptions?: ScryptOptions
  ) {
    this.client = client;
    this.mode = mode ?? 'encrypt';
    this.customEncryption = customEncryption;
    this.scryptOptions = scryptOptions;

    const envEncryptionKey = process.env.ENCRYPTION_KEY;

    // Only require encryption key in 'encrypt' mode
    if (this.mode === 'encrypt' && !key && !envEncryptionKey) {
      throw new Error('Encryption key is required when mode is "encrypt".');
    }

    this.key = (key ?? envEncryptionKey ?? '') as string;
  }

  /**
   * Uploads data to S3 with optional encryption.
   *
   * In 'encrypt' mode with custom encryption:
   * - Calls the custom encrypt function with data and key
   * - Stores returned metadata with 'x-amz-custom-' prefix in S3 object metadata
   * - Sets 'x-amz-encryption' to 'custom'
   *
   * In 'encrypt' mode (default AES-256-GCM):
   * - Generates a random 12-byte IV (Initialization Vector)
   * - Generates a random 16-byte salt for key derivation
   * - Derives a 256-bit key using scrypt
   * - Encrypts the data using AES-256-GCM
   * - Stores encryption metadata (IV, salt, auth tag) in S3 object metadata
   *
   * In 'passthrough' mode:
   * - Uploads data directly without encryption
   *
   * @param input - S3 PutObject parameters with optional mode override
   * @returns Promise resolving to the S3 PutObject response
   * @throws {Error} If Body is not provided
   * @throws {Error} If Body type is not supported (only string, Buffer, Uint8Array)
   *
   * @example
   * ```typescript
   * // Upload a string
   * await store.upload({ Bucket: 'my-bucket', Key: 'file.txt', Body: 'Hello World' });
   *
   * // Upload a Buffer
   * await store.upload({ Bucket: 'my-bucket', Key: 'data.bin', Body: Buffer.from([0x01, 0x02]) });
   *
   * // Upload with custom metadata
   * await store.upload({
   *   Bucket: 'my-bucket',
   *   Key: 'file.txt',
   *   Body: 'content',
   *   ContentType: 'text/plain',
   *   Metadata: { 'custom-header': 'value' }
   * });
   *
   * // Upload without encryption (per-operation override)
   * await store.upload({
   *   Bucket: 'my-bucket',
   *   Key: 'public.txt',
   *   Body: 'not sensitive',
   *   mode: 'passthrough'
   * });
   * ```
   */
  async upload(input: UploadOptions) {
    /** Validate required input parameters */
    const bucket = input.Bucket ?? this.bucket;
    if (!bucket) {
      throw new Error('Bucket is required. Provide it in upload() or set a default bucket.');
    }
    if (!input.Key) {
      throw new Error('Key is required for upload.');
    }
    if (input.Key.startsWith('/')) {
      throw new Error('S3 Key should not start with "/" - use relative paths only.');
    }
    if (input.Key.includes('\\')) {
      throw new Error('S3 Key should not contain backslashes - use forward slashes for paths.');
    }
    if (!input.Body) {
      throw new Error('Body is required for upload.');
    }

    /** Resolve mode: input.mode takes precedence, fallback to client default */
    const mode =
      input?.Mode === 'encrypt' || input?.Mode === 'passthrough' ? input.Mode : this.mode;

    /** Passthrough mode: upload without encryption */
    if (mode === 'passthrough') {
      try {
        return await this.client.send(
          new PutObjectCommand({
            ...input,
            Bucket: bucket,
          })
        );
      } catch (error) {
        throw new Error(
          `Failed to upload to s3://${bucket}/${input.Key}: ${error instanceof Error ? error.message : error}`
        );
      }
    }

    /** Encrypt mode: encrypt data before uploading */

    /** Convert input body to Buffer for encryption */
    let data: Buffer;
    if (typeof input.Body === 'string') {
      data = Buffer.from(input.Body, 'utf8');
    } else if (Buffer.isBuffer(input.Body)) {
      data = input.Body;
    } else if (input.Body instanceof Uint8Array) {
      data = Buffer.from(input.Body);
    } else {
      throw new Error('Unsupported Body type: only string, Buffer, or Uint8Array supported');
    }

    /** Use custom encryption if provided */
    if (this.customEncryption) {
      /** Call custom encryption function with validation */
      let result;
      try {
        result = await this.customEncryption.encrypt(data, this.key);
      } catch (error) {
        throw new Error(
          `Custom encryption function failed: ${error instanceof Error ? error.message : error}`
        );
      }

      /** Validate custom encryption result */
      if (!result || typeof result !== 'object') {
        throw new Error('Custom encryption function must return an object with data and metadata.');
      }
      if (!Buffer.isBuffer(result.data)) {
        throw new Error('Custom encryption function must return a Buffer in result.data.');
      }
      if (!result.metadata || typeof result.metadata !== 'object') {
        throw new Error('Custom encryption function must return a metadata object.');
      }

      /** Prefix custom metadata keys to avoid conflicts */
      const customMetadata: EncryptionMetadata = {};
      for (const [key, value] of Object.entries(result.metadata)) {
        /** Validate custom metadata keys don't use reserved prefix */
        if (key.startsWith('x-amz-')) {
          throw new Error(
            `Custom encryption metadata key "${key}" cannot start with "x-amz-" as it is reserved. ` +
              'Please use a different key name.'
          );
        }
        customMetadata[`x-amz-custom-${key}`] = value;
      }

      /** Construct final metadata and validate size */
      const finalMetadata = {
        ...(input.Metadata ?? {}),
        ...customMetadata,
        'x-amz-encryption': 'custom',
      };
      validateMetadataSize(finalMetadata);

      try {
        return await this.client.send(
          new PutObjectCommand({
            ...input,
            Bucket: bucket,
            Body: result.data,
            ContentLength: result.data.length,
            Metadata: finalMetadata,
          })
        );
      } catch (error) {
        throw new Error(
          `Failed to upload to s3://${bucket}/${input.Key}: ${error instanceof Error ? error.message : error}`
        );
      }
    }

    /** Default AES-256-GCM encryption */

    /** @type {Buffer} iv - 96-bit IV for GCM mode */
    const iv = randomBytes(12);
    /** @type {Buffer} salt - 128-bit salt for scrypt key derivation */
    const salt = randomBytes(16);

    /** Derive encryption key using scrypt (memory-hard, resistant to GPU attacks) */
    const secretKey = await deriveKey(this.key, salt, this.scryptOptions);

    /** Create AES-256-GCM cipher */
    const cipher = createCipheriv('aes-256-gcm', secretKey, iv);

    /** Encrypt the data */
    const encryptedBody = Buffer.concat([cipher.update(data), cipher.final()]);

    /** Get the GCM authentication tag (ensures data integrity and authenticity) */
    const authTag = cipher.getAuthTag();

    /** Construct final metadata and validate size */
    const finalMetadata = {
      ...(input.Metadata ?? {}),
      'x-amz-iv': iv.toString('base64'),
      'x-amz-salt': salt.toString('base64'),
      'x-amz-auth-tag': authTag.toString('base64'),
      'x-amz-encryption': 'aes-256-gcm',
    };
    validateMetadataSize(finalMetadata);

    /** Upload encrypted data with encryption metadata stored in S3 object metadata */
    try {
      return await this.client.send(
        new PutObjectCommand({
          ...input,
          Bucket: bucket,
          Body: encryptedBody,
          ContentLength: encryptedBody.length,
          Metadata: finalMetadata,
        })
      );
    } catch (error) {
      throw new Error(
        `Failed to upload to s3://${bucket}/${input.Key}: ${error instanceof Error ? error.message : error}`
      );
    }
  }

  /**
   * Downloads data from S3 with optional decryption.
   *
   * In 'encrypt' mode with custom encryption (x-amz-encryption: 'custom'):
   * - Extracts custom metadata (removes 'x-amz-custom-' prefix)
   * - Buffers the encrypted stream
   * - Calls the custom decrypt function with data, key, and metadata
   *
   * In 'encrypt' mode (default AES-256-GCM):
   * - Retrieves encryption metadata (IV, salt, auth tag) from S3 object metadata
   * - Derives the decryption key using scrypt with the stored salt
   * - Decrypts the data using AES-256-GCM
   * - Verifies data integrity using the authentication tag
   *
   * In 'passthrough' mode:
   * - Returns the data stream directly without decryption
   *
   * @param input - S3 GetObject parameters with optional mode override
   * @returns Promise resolving to an object containing the decrypted Body stream and metadata
   * @throws {Error} If no body is returned from S3
   * @throws {Error} If authentication tag verification fails (data tampering detected)
   *
   * @example
   * ```typescript
   * const { Body, ContentType } = await store.download({ Bucket: 'my-bucket', Key: 'file.txt' });
   *
   * // Read the stream
   * const chunks: Buffer[] = [];
   * for await (const chunk of Body) {
   *   chunks.push(chunk);
   * }
   * const content = Buffer.concat(chunks).toString('utf8');
   * ```
   */
  async download(input: DownloadOptions): Promise<DownloadResult> {
    /** Validate required input parameters */
    const bucket = input.Bucket ?? this.bucket;
    if (!bucket) {
      throw new Error('Bucket is required. Provide it in download() or set a default bucket.');
    }
    if (!input.Key) {
      throw new Error('Key is required for download.');
    }

    /** Fetch the object from S3 */
    let response;
    try {
      response = await this.client.send(new GetObjectCommand({ ...input, Bucket: bucket }));
    } catch (error) {
      throw new Error(
        `Failed to download from s3://${bucket}/${input.Key}: ${error instanceof Error ? error.message : error}`
      );
    }

    if (!response.Body) {
      throw new Error(`No body returned from S3 for s3://${bucket}/${input.Key}`);
    }

    /** Resolve mode: input.mode takes precedence, fallback to client default */
    const mode =
      input?.Mode === 'encrypt' || input?.Mode === 'passthrough' ? input.Mode : this.mode;

    /** Passthrough mode: download without encryption */
    if (mode === 'passthrough') {
      return {
        Body: Readable.from(response.Body as SdkStream<Readable>),
        ContentType: response.ContentType,
        ContentLength: response.ContentLength,
        Metadata: response.Metadata,
      };
    }

    /** Encrypt mode: decrypt the response */

    /** Extract encryption metadata from S3 object */
    const metadata = response.Metadata ?? {};
    const encryption = metadata['x-amz-encryption'];

    /** Handle custom encryption */
    if (encryption === 'custom' && this.customEncryption) {
      /** Extract custom metadata (remove x-amz-custom- prefix) */
      const customMetadata: EncryptionMetadata = {};
      for (const [key, value] of Object.entries(metadata)) {
        if (key.startsWith('x-amz-custom-')) {
          customMetadata[key.replace('x-amz-custom-', '')] = value;
        }
      }

      /** Buffer the stream to get the encrypted data */
      const chunks: Buffer[] = [];
      for await (const chunk of response.Body as SdkStream<Readable>) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const encryptedData = Buffer.concat(chunks);

      /** Decrypt using custom decryption function with validation */
      let decryptedData;
      try {
        decryptedData = await this.customEncryption.decrypt(
          encryptedData,
          this.key,
          customMetadata
        );
      } catch (error) {
        throw new Error(
          `Custom decryption function failed for s3://${bucket}/${input.Key}: ${error instanceof Error ? error.message : error}`
        );
      }

      if (!Buffer.isBuffer(decryptedData)) {
        throw new Error('Custom decryption function must return a Buffer.');
      }

      return {
        Body: Readable.from(decryptedData),
        ContentType: response.ContentType,
        ContentLength: response.ContentLength,
        Metadata: response.Metadata,
      };
    }

    /** Default AES-256-GCM decryption */
    const ivBase64 = metadata['x-amz-iv'];
    const saltBase64 = metadata['x-amz-salt'];
    const authTagBase64 = metadata['x-amz-auth-tag'];

    /** If encryption metadata is missing, throw error in encrypt mode */
    if (!ivBase64 || !saltBase64 || !authTagBase64 || encryption !== 'aes-256-gcm') {
      throw new Error(
        `Expected encrypted object but encryption metadata is missing for s3://${input.Bucket}/${input.Key}. ` +
          'This object may not be encrypted or was encrypted with a different method. ' +
          'Use mode: "passthrough" to download unencrypted objects.'
      );
    }

    /** Decode encryption parameters from Base64 */
    const iv = Buffer.from(ivBase64, 'base64');
    const salt = Buffer.from(saltBase64, 'base64');
    const authTag = Buffer.from(authTagBase64, 'base64');

    /** Validate encryption parameter lengths */
    if (iv.length !== 12) {
      throw new Error(
        `Invalid IV length: expected 12 bytes for GCM mode, got ${iv.length} bytes. ` +
          'The encrypted data may be corrupted.'
      );
    }
    if (salt.length !== 16) {
      throw new Error(
        `Invalid salt length: expected 16 bytes, got ${salt.length} bytes. ` +
          'The encrypted data may be corrupted.'
      );
    }
    if (authTag.length !== 16) {
      throw new Error(
        `Invalid authentication tag length: expected 16 bytes, got ${authTag.length} bytes. ` +
          'The encrypted data may be corrupted.'
      );
    }

    /** Derive the decryption key using the same salt used during encryption */
    const secretKey = await deriveKey(this.key, salt, this.scryptOptions);

    /** Create AES-256-GCM decipher and set the authentication tag */
    const decipher = createDecipheriv('aes-256-gcm', secretKey, iv);
    decipher.setAuthTag(authTag);

    /** Pipe the encrypted stream through the decipher to get decrypted output */
    const decryptedStream = (response.Body as SdkStream<Readable>).pipe(decipher);

    /** Add error handler for decryption stream errors */
    decryptedStream.on('error', (error: Error) => {
      const errorMessage =
        `Decryption failed for s3://${bucket}/${input.Key}. ` +
        'This may indicate data corruption or wrong encryption key. ' +
        `Error: ${error.message}`;
      decryptedStream.destroy(new Error(errorMessage));
    });

    return {
      Body: decryptedStream,
      ContentType: response.ContentType,
      ContentLength: response.ContentLength,
      Metadata: response.Metadata,
    };
  }
}
