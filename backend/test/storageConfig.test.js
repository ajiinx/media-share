import assert from "node:assert/strict";
import test from "node:test";
import { getStorageConfig } from "../src/config/storageConfig.js";

const awsEnv = {
  AWS_ACCESS_KEY_ID: "aws-key",
  AWS_SECRET_ACCESS_KEY: "aws-secret",
  AWS_REGION: "us-east-1",
  AWS_BUCKET_NAME: "aws-bucket",
};

const r2Env = {
  R2_ACCOUNT_ID: "account-id",
  R2_ACCESS_KEY_ID: "r2-key",
  R2_SECRET_ACCESS_KEY: "r2-secret",
  R2_BUCKET_NAME: "r2-bucket",
};

test("defaults to AWS and preserves the existing AWS settings", () => {
  assert.deepEqual(getStorageConfig(awsEnv), {
    provider: "aws",
    region: "us-east-1",
    bucketName: "aws-bucket",
    credentials: {
      accessKeyId: "aws-key",
      secretAccessKey: "aws-secret",
    },
  });
});

test("selects AWS when explicitly configured, ignoring R2 settings", () => {
  assert.equal(
    getStorageConfig({ ...awsEnv, ...r2Env, STORAGE_PROVIDER: "AWS" }).provider,
    "aws",
  );
});

test("builds the default Cloudflare R2 endpoint and uses its S3 settings", () => {
  assert.deepEqual(getStorageConfig({ ...r2Env, STORAGE_PROVIDER: "r2" }), {
    provider: "r2",
    endpoint: "https://account-id.r2.cloudflarestorage.com",
    region: "auto",
    bucketName: "r2-bucket",
    forcePathStyle: true,
    credentials: {
      accessKeyId: "r2-key",
      secretAccessKey: "r2-secret",
    },
  });
});

test("allows an explicit R2-compatible endpoint without an account ID", () => {
  const storage = getStorageConfig({
    ...r2Env,
    R2_ACCOUNT_ID: "",
    R2_ENDPOINT: "https://storage.example.test/",
    STORAGE_PROVIDER: "r2",
  });

  assert.equal(storage.endpoint, "https://storage.example.test");
});

test("requires only the selected provider's credentials", () => {
  assert.throws(
    () => getStorageConfig({ STORAGE_PROVIDER: "aws" }),
    /AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, AWS_BUCKET_NAME/,
  );
  assert.throws(
    () => getStorageConfig({ STORAGE_PROVIDER: "r2" }),
    /R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME/,
  );
});

test("rejects invalid providers and malformed R2 endpoints", () => {
  assert.throws(
    () => getStorageConfig({ STORAGE_PROVIDER: "azure" }),
    /Unsupported STORAGE_PROVIDER/,
  );
  assert.throws(
    () =>
      getStorageConfig({
        ...r2Env,
        R2_ENDPOINT: "ftp://storage.example.test",
        STORAGE_PROVIDER: "r2",
      }),
    /R2_ENDPOINT must be a valid HTTP or HTTPS URL/,
  );
});
