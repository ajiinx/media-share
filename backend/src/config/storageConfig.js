const PROVIDERS = new Set(["aws", "r2"]);

function requiredValues(env, names) {
  const missing = names.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `Missing required ${env.STORAGE_PROVIDER?.toUpperCase() || "AWS"} storage environment variable(s): ${missing.join(", ")}`,
    );
  }
}

function normalizeEndpoint(endpoint) {
  let parsedEndpoint;
  try {
    parsedEndpoint = new URL(endpoint);
  } catch {
    throw new Error("R2_ENDPOINT must be a valid HTTP or HTTPS URL");
  }

  if (!["http:", "https:"].includes(parsedEndpoint.protocol)) {
    throw new Error("R2_ENDPOINT must be a valid HTTP or HTTPS URL");
  }

  return endpoint.replace(/\/+$/, "");
}

export function getStorageConfig(env = process.env) {
  const provider = (env.STORAGE_PROVIDER || "aws").trim().toLowerCase();
  if (!PROVIDERS.has(provider)) {
    throw new Error(
      `Unsupported STORAGE_PROVIDER "${provider}". Use "aws" or "r2".`,
    );
  }

  if (provider === "aws") {
    requiredValues(env, [
      "AWS_ACCESS_KEY_ID",
      "AWS_SECRET_ACCESS_KEY",
      "AWS_REGION",
      "AWS_BUCKET_NAME",
    ]);

    return Object.freeze({
      provider,
      region: env.AWS_REGION.trim(),
      bucketName: env.AWS_BUCKET_NAME.trim(),
      credentials: {
        accessKeyId: env.AWS_ACCESS_KEY_ID.trim(),
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY.trim(),
      },
    });
  }

  requiredValues(env, [
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_BUCKET_NAME",
  ]);
  if (!env.R2_ENDPOINT?.trim() && !env.R2_ACCOUNT_ID?.trim()) {
    throw new Error(
      "Missing required R2 storage environment variable: R2_ACCOUNT_ID (or set R2_ENDPOINT)",
    );
  }

  const endpoint = env.R2_ENDPOINT?.trim()
    ? normalizeEndpoint(env.R2_ENDPOINT.trim())
    : `https://${env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com`;

  return Object.freeze({
    provider,
    endpoint,
    region: "auto",
    bucketName: env.R2_BUCKET_NAME.trim(),
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID.trim(),
      secretAccessKey: env.R2_SECRET_ACCESS_KEY.trim(),
    },
  });
}
