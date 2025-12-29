import { AwsCredentialIdentity, Provider } from '@aws-sdk/types';
import { fromInstanceMetadata } from '@aws-sdk/credential-providers';
import argon2 from 'argon2';

export const getAwsCredentials = (): AwsCredentialIdentity | Provider<AwsCredentialIdentity> => {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (accessKeyId && secretAccessKey) {
    return {
      accessKeyId,
      secretAccessKey,
    } as AwsCredentialIdentity;
  }

  return fromInstanceMetadata({
    timeout: 1000,
    maxRetries: 3,
  });
};

export const deriveKey = async (key: string): Promise<Buffer> => {
  if (!key) {
    throw new Error('Encryption key is required');
  }

  const hash = await argon2.hash(key, {
    type: argon2.argon2id,
    memoryCost: 131072, // 128 MiB
    timeCost: 3,
    parallelism: 1,
    hashLength: 32, // 32 bytes for AES-256
  });

  return Buffer.from(hash.split('$')[4], 'base64');
};
