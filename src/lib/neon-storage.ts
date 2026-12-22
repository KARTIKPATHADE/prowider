import crypto from 'node:crypto';
import { parseEnv } from '@neon/env';
import { Files, type Body, type ListResult } from 'files-sdk';
import { neon } from 'files-sdk/neon';
import neonConfig from '../../neon';

export const UPLOADS_BUCKET = 'uploads';

let cachedFiles: Files | undefined;

export function getNeonStorageFiles(): Files {
  if (!cachedFiles) {
    const { storage } = parseEnv(neonConfig, [
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
      'AWS_ENDPOINT_URL_S3',
      'AWS_REGION',
    ]);

    cachedFiles = new Files({
      adapter: neon({
        bucket: UPLOADS_BUCKET,
        endpoint: storage.endpoint,
        region: storage.region,
        accessKeyId: storage.accessKeyId,
        secretAccessKey: storage.secretAccessKey,
      }),
    });
  }
  return cachedFiles;
}

export function sanitizeStorageFileName(fileName: string): string {
  const cleaned = fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 80) || 'attachment.bin';
}

export async function uploadRequirementAttachment(params: {
  fileName: string;
  contentType: string;
  body: Body;
  prefix?: string;
}): Promise<{
  key: string;
  presignedUrl: string;
  etag?: string;
}> {
  const files = getNeonStorageFiles();
  const folder = params.prefix ?? 'enquiries';
  const safeName = sanitizeStorageFileName(params.fileName);
  const key = `${folder}/${crypto.randomUUID()}-${safeName}`;

  const result = await files.upload(key, params.body, {
    contentType: params.contentType || 'application/octet-stream',
  });

  const presignedUrl = await files.url(key, {
    expiresIn: 3600,
    responseContentDisposition: `attachment; filename="${safeName}"`,
  });

  return {
    key,
    presignedUrl,
    etag: result.etag,
  };
}

export async function getAttachmentPresignedUrl(key: string, expiresIn = 3600): Promise<string> {
  const files = getNeonStorageFiles();
  const baseName = key.split('/').pop() ?? 'attachment';
  return files.url(key, {
    expiresIn,
    responseContentDisposition: `attachment; filename="${sanitizeStorageFileName(baseName)}"`,
  });
}

export async function listAttachments(prefix = 'enquiries/'): Promise<ListResult> {
  const files = getNeonStorageFiles();
  return files.list({ prefix, limit: 50 });
}

export async function downloadAttachmentBytes(key: string): Promise<{
  bytes: Uint8Array;
  contentType: string | undefined;
}> {
  const files = getNeonStorageFiles();
  const stored = await files.download(key);
  const bytes = new Uint8Array(await stored.arrayBuffer());
  return {
    bytes,
    contentType: stored.contentType,
  };
}

export async function deleteAttachment(key: string): Promise<void> {
  const files = getNeonStorageFiles();
  await files.delete(key);
}
