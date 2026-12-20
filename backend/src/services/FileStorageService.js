import fs from "fs/promises";
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config } from "../config/config.js";

const storage = config.STORAGE;
const s3 = new S3Client({
  region: storage.region,
  credentials: storage.credentials,
  ...(storage.endpoint && { endpoint: storage.endpoint }),
  ...(storage.forcePathStyle && { forcePathStyle: true }),
});

export const FileStorageService = {
  async store(tempPath, storageKey, contentType) {
    try {
      const fileBuffer = await fs.readFile(tempPath);
      const command = new PutObjectCommand({
        Bucket: storage.bucketName,
        Key: storageKey,
        Body: fileBuffer,
        ContentType: contentType || "application/octet-stream",
      });

      await s3.send(command);
      
      const stats = await fs.stat(tempPath);
      const sizeBytes = stats.size;
      
      // Clean up the temp file
      await fs.unlink(tempPath);

      return {
        storageKey,
        sizeBytes,
      };
    } catch (err) {
      console.error(`Failed to store file using ${storage.provider}:`, err);
      throw err;
    }
  },

  async deleteQuietly(storageKey) {
    if (!storageKey) return false;
    try {
      const command = new DeleteObjectCommand({
        Bucket: storage.bucketName,
        Key: storageKey,
      });
      await s3.send(command);
      return true;
    } catch (err) {
      console.warn(
        `Failed to delete ${storage.provider} object ${storageKey}:`,
        err.message,
      );
      return false;
    }
  },

  async getPresignedUrl(storageKey, download, filename, contentType) {
    if (!storageKey) throw new Error("Storage key must not be blank");
    
    let disposition = download ? "attachment" : "inline";
    if (!download) {
      const DANGEROUS_MIME_TYPES = new Set([
        "text/html", "application/xhtml+xml", "application/javascript",
        "text/javascript", "image/svg+xml", "application/xml", "text/xml",
      ]);
      if (DANGEROUS_MIME_TYPES.has(contentType)) {
        disposition = "attachment";
      }
    }
    
    const command = new GetObjectCommand({
      Bucket: storage.bucketName,
      Key: storageKey,
      ResponseContentDisposition: `${disposition}; filename="${encodeURIComponent(filename)}"`,
      ResponseContentType: contentType || "application/octet-stream",
    });

    // URL expires in 15 minutes
    return await getSignedUrl(s3, command, { expiresIn: 900 });
  },
};
