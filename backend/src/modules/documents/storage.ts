import {
  DeleteObjectCommand,
  GetBucketCorsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { MAX_DOCUMENT_UPLOAD_BYTES } from "@jobtrail/contracts";
import type { Env } from "../../config/env.js";
import type { Logger } from "../../logger/logger.js";

export interface DocumentStorage {
  readonly isConfigured: boolean;
  ensureBucketCors(allowedOrigins: string[]): Promise<void>;
  createPresignedPutUrl(input: {
    key: string;
    contentType: string;
    expiresInSeconds: number;
  }): Promise<string>;
  createPresignedGetUrl(input: {
    key: string;
    fileName: string;
    expiresInSeconds: number;
  }): Promise<string>;
  inspectPdfObject(key: string): Promise<{ sizeBytes: number; isPdf: boolean } | null>;
  deleteObject(key: string): Promise<void>;
}

export function sanitizePdfFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? "document.pdf";
  const cleaned = base.replace(/[^A-Za-z0-9._ -]/g, "_").trim();
  if (!cleaned) return "document.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

async function readStreamPrefix(body: unknown, maxBytes: number): Promise<Buffer> {
  if (!body || typeof body !== "object") return Buffer.alloc(0);

  if (
    "transformToByteArray" in body &&
    typeof (body as { transformToByteArray?: unknown }).transformToByteArray === "function"
  ) {
    const arr = await (body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray();
    return Buffer.from(arr.subarray(0, maxBytes));
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of body as AsyncIterable<Uint8Array | string>) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk);
    chunks.push(buf);
    total += buf.length;
    if (total >= maxBytes) break;
  }
  return Buffer.concat(chunks).subarray(0, maxBytes);
}

export function createDisabledDocumentStorage(): DocumentStorage {
  return {
    isConfigured: false,
    async ensureBucketCors() {},
    async createPresignedPutUrl() {
      throw new Error("Object storage is not configured");
    },
    async createPresignedGetUrl() {
      throw new Error("Object storage is not configured");
    },
    async inspectPdfObject() {
      return null;
    },
    async deleteObject() {},
  };
}

export function createS3DocumentStorage(env: Env, logger: Logger): DocumentStorage {
  const bucket = env.S3_BUCKET.trim();
  const endpoint = env.AWS_ENDPOINT_URL_S3.trim();
  const accessKeyId = env.AWS_ACCESS_KEY_ID.trim();
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY.trim();
  const region = env.AWS_REGION.trim() || "us-east-2";

  if (!bucket || !endpoint || !accessKeyId || !secretAccessKey) {
    return createDisabledDocumentStorage();
  }

  const client = new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
  });

  let corsConfigured = false;

  return {
    isConfigured: true,

    async ensureBucketCors(allowedOrigins: string[]) {
      if (corsConfigured || allowedOrigins.length === 0) return;
      const normalized = [...new Set(allowedOrigins.map((o) => o.replace(/\/+$/, "")))];

      try {
        const existing = await client
          .send(new GetBucketCorsCommand({ Bucket: bucket }))
          .catch(() => null);
        const alreadyAllowed = existing?.CORSRules?.some(
          (rule) =>
            rule.AllowedMethods?.includes("PUT") &&
            normalized.every((origin) => rule.AllowedOrigins?.includes(origin)),
        );
        if (alreadyAllowed) {
          corsConfigured = true;
          return;
        }

        await client.send(
          new PutBucketCorsCommand({
            Bucket: bucket,
            CORSConfiguration: {
              CORSRules: [
                {
                  AllowedOrigins: normalized,
                  AllowedMethods: ["GET", "PUT", "HEAD"],
                  AllowedHeaders: ["*"],
                  ExposeHeaders: ["ETag"],
                  MaxAgeSeconds: 3000,
                },
              ],
            },
          }),
        );
        corsConfigured = true;
      } catch (err) {
        logger.warn("s3_cors_setup_skipped", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },

    async createPresignedPutUrl({ key, contentType, expiresInSeconds }) {
      const cmd = new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: contentType,
      });
      return getSignedUrl(client, cmd, { expiresIn: expiresInSeconds });
    },

    async createPresignedGetUrl({ key, fileName, expiresInSeconds }) {
      const safeName = sanitizePdfFileName(fileName);
      const cmd = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentType: "application/pdf",
        ResponseContentDisposition: `inline; filename="${safeName}"`,
      });
      return getSignedUrl(client, cmd, { expiresIn: expiresInSeconds });
    },

    async inspectPdfObject(key) {
      try {
        const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        const sizeBytes = Number(head.ContentLength ?? 0);
        if (sizeBytes <= 0 || sizeBytes > MAX_DOCUMENT_UPLOAD_BYTES) {
          return { sizeBytes, isPdf: false };
        }
        const obj = await client.send(
          new GetObjectCommand({ Bucket: bucket, Key: key, Range: "bytes=0-4" }),
        );
        const prefix = await readStreamPrefix(obj.Body, 5);
        const isPdf = prefix.length >= 5 && prefix.subarray(0, 5).toString("ascii") === "%PDF-";
        return { sizeBytes, isPdf };
      } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata
          ?.httpStatusCode;
        const name = (err as { name?: string })?.name;
        if (status === 404 || name === "NotFound" || name === "NoSuchKey") {
          return null;
        }
        throw err;
      }
    },

    async deleteObject(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}
