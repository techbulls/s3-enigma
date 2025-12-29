import {
  S3Client as BaseS3Client,
  GetObjectCommand,
  GetObjectCommandInput,
  PutObjectCommand,
  PutObjectCommandInput,
} from '@aws-sdk/client-s3';
import { SdkStream } from '@aws-sdk/types';
import { MakeOptional, ModeType, S3Config } from './types';
import { deriveKey, getAwsCredentials } from './utils';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';

export * from '@aws-sdk/client-s3';

export class S3ObjectStore extends BaseS3Client {
  mode: ModeType;
  key: string;
  bucket?: string;
  algorithm = 'aes-256-gcm';

  private constructor(config: S3Config) {
    super({ ...config, credentials: config.credentials ?? getAwsCredentials() });
    this.key = config.encryptionKey || process.env.ENCRYPTION_KEY || '';
    this.mode = config.defaultMode || (this.key ? 'encrypt' : 'passthrough');
    this.bucket = config.bucket;
    if (!this.bucket) {
      throw new Error('Bucket not provided in object store config');
    }
    if (this.mode === 'encrypt' && !this.key) {
      throw new Error('Encryption key not provided.');
    }
  }

  async upload(input: MakeOptional<PutObjectCommandInput, 'Bucket'>) {
    if (!input.Body) {
      throw new Error('Body is required for upload');
    }

    // Passthrough mode: upload without encryption
    if (this.mode === 'passthrough') {
      return this.send(
        new PutObjectCommand({
          ...input,
          Bucket: input.Bucket || this.bucket,
        })
      );
    }

    // Encrypt mode: encrypt before uploading
    const iv = randomBytes(12);
    const secretKey = await deriveKey(this.key);

    const cipher = createCipheriv('aes-256-gcm', secretKey, iv);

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

    const encryptedBody = Buffer.concat([cipher.update(data), cipher.final()]);

    const authTag = cipher.getAuthTag();

    return this.send(
      new PutObjectCommand({
        ...input,
        Bucket: input.Bucket || this.bucket,
        Body: encryptedBody,
        ContentLength: encryptedBody.length,
        Metadata: {
          ...(input.Metadata || {}),
          'x-amz-iv': iv.toString('base64'),
          'x-amz-auth-tag': authTag.toString('base64'),
          'x-amz-encryption': 'aes-256-gcm',
        },
      })
    );
  }

  async download(input: MakeOptional<GetObjectCommandInput, 'Bucket'>) {
    const response = await this.send(
      new GetObjectCommand({ ...input, Bucket: input.Bucket || this.bucket })
    );

    if (!response.Body) {
      throw new Error('No body returned from S3');
    }

    // Passthrough mode: return without decryption
    if (this.mode === 'passthrough') {
      return {
        Body: response.Body as SdkStream<Readable>,
        ContentType: response.ContentType,
        ContentLength: response.ContentLength,
        Metadata: response.Metadata,
      };
    }

    // Encrypt mode: decrypt the response
    const metadata = response.Metadata || {};
    const ivBase64 = metadata['x-amz-iv'];
    const authTagBase64 = metadata['x-amz-auth-tag'];
    const encryption = metadata['x-amz-encryption'];

    if (!ivBase64 || !authTagBase64 || encryption !== 'aes-256-gcm') {
      throw new Error('Missing or invalid encryption metadata');
    }

    const iv = Buffer.from(ivBase64, 'base64');
    const authTag = Buffer.from(authTagBase64, 'base64');
    const secretKey = await deriveKey(this.key);

    const decipher = createDecipheriv('aes-256-gcm', secretKey, iv);
    decipher.setAuthTag(authTag);

    const decryptedStream = (response.Body as SdkStream<Readable>).pipe(decipher);

    return {
      Body: decryptedStream,
      ContentType: response.ContentType,
      ContentLength: response.ContentLength,
      Metadata: response.Metadata,
    };
  }
}
