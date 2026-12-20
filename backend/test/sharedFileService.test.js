import assert from "node:assert/strict";
import test from "node:test";

process.env.MONGO_URI ||= "mongodb://127.0.0.1:27017/media-share-test";
process.env.APP_PUBLIC_BASE_URL ||= "http://localhost:5173";
process.env.APP_API_BASE_URL ||= "http://localhost:8081";
process.env.STORAGE_PROVIDER ||= "aws";
process.env.AWS_ACCESS_KEY_ID ||= "test-access-key";
process.env.AWS_SECRET_ACCESS_KEY ||= "test-secret-key";
process.env.AWS_REGION ||= "us-east-1";
process.env.AWS_BUCKET_NAME ||= "test-bucket";

const [{ SharedFileService }, { default: SharedFile }, { FileStorageService }] =
  await Promise.all([
    import("../src/services/SharedFileService.js"),
    import("../src/models/SharedFile.js"),
    import("../src/services/FileStorageService.js"),
  ]);
const { generateFileToken, isValidFileToken } = await import(
  "../src/utils/fileToken.js"
);

function findOneResult(file) {
  return { lean: async () => file };
}

function makeFile(overrides = {}) {
  return {
    token: "Ab123",
    name: "test.txt",
    contentType: "text/plain",
    sizeBytes: 12,
    storageKey: "Ab123-test.txt",
    expiryTime: new Date(Date.now() + 60_000),
    maxViews: 2,
    currentViews: 0,
    passwordHash: null,
    ...overrides,
  };
}

test("prepareAccess atomically consumes a view for an available file", async (t) => {
  const file = makeFile();
  const updated = { ...file, currentViews: 1 };
  let updateQuery;
  let update;

  t.mock.method(SharedFile, "findOne", () => findOneResult(file));
  t.mock.method(SharedFile, "findOneAndUpdate", async (query, changes) => {
    updateQuery = query;
    update = changes;
    return updated;
  });

  const access = await SharedFileService.prepareAccess(file.token);

  assert.deepEqual(updateQuery, {
    token: file.token,
    currentViews: { $lt: file.maxViews },
  });
  assert.deepEqual(update, { $inc: { currentViews: 1 } });
  assert.equal(access.storageKey, file.storageKey);
});

test("prepareAccess rejects expired files without incrementing a view", async (t) => {
  const file = makeFile({ expiryTime: new Date(Date.now() - 1) });
  t.mock.method(SharedFile, "findOne", () => findOneResult(file));
  const increment = t.mock.method(SharedFile, "findOneAndUpdate", async () => file);

  await assert.rejects(
    SharedFileService.prepareAccess(file.token),
    { statusCode: 410 },
  );
  assert.equal(increment.mock.calls.length, 0);
});

test("prepareAccess rejects a reached view limit when the atomic update fails", async (t) => {
  const file = makeFile({ currentViews: 2 });
  t.mock.method(SharedFile, "findOne", () => findOneResult(file));
  t.mock.method(SharedFile, "findOneAndUpdate", async () => null);

  await assert.rejects(
    SharedFileService.prepareAccess(file.token),
    { statusCode: 410 },
  );
});

test("cleanup deletes expired objects and their MongoDB records", async (t) => {
  const file = makeFile({ expiryTime: new Date(Date.now() - 1) });
  const deletedObjects = [];
  const deletedRecords = [];
  t.mock.method(SharedFile, "find", async () => [file]);
  t.mock.method(FileStorageService, "deleteQuietly", async (key) => {
    deletedObjects.push(key);
    return true;
  });
  t.mock.method(SharedFile, "deleteOne", async (query) => {
    deletedRecords.push(query);
  });

  const count = await SharedFileService.cleanupExpiredAndExhausted();

  assert.equal(count, 1);
  assert.deepEqual(deletedObjects, [file.storageKey]);
  assert.deepEqual(deletedRecords, [{ _id: file._id }]);
});

test("cleanup retains records after object deletion failure for a later retry", async (t) => {
  const file = makeFile({ expiryTime: new Date(Date.now() - 1) });
  let deleteAttempt = 0;
  const deletedRecords = [];
  t.mock.method(SharedFile, "find", async () => [file]);
  t.mock.method(FileStorageService, "deleteQuietly", async () => {
    deleteAttempt += 1;
    return deleteAttempt > 1;
  });
  t.mock.method(SharedFile, "deleteOne", async (query) => {
    deletedRecords.push(query);
  });

  const firstCleanup = await SharedFileService.cleanupExpiredAndExhausted();
  assert.equal(firstCleanup, 0);
  assert.deepEqual(deletedRecords, []);

  const retryCleanup = await SharedFileService.cleanupExpiredAndExhausted();
  assert.equal(retryCleanup, 1);
  assert.deepEqual(deletedRecords, [{ _id: file._id }]);
  assert.equal(deleteAttempt, 2);
});

test("new file tokens are longer while legacy tokens remain valid", () => {
  const token = generateFileToken();
  assert.equal(token.length, 12);
  assert.equal(isValidFileToken(token), true);
  assert.equal(isValidFileToken("Ab123"), true);
  assert.equal(isValidFileToken("Ab123456"), false);
});

test("upload retries a unique-index token collision without re-uploading the object", async (t) => {
  let saveAttempts = 0;
  const storedKeys = [];
  t.mock.method(SharedFile, "findOne", () => findOneResult(null));
  t.mock.method(SharedFile.prototype, "save", async function () {
    saveAttempts += 1;
    if (saveAttempts === 1) {
      const error = new Error("duplicate token");
      error.code = 11000;
      error.keyPattern = { token: 1 };
      throw error;
    }
    return this;
  });
  t.mock.method(FileStorageService, "store", async (_path, key) => {
    storedKeys.push(key);
    return { storageKey: key, sizeBytes: 12 };
  });

  const response = await SharedFileService.upload(
    { path: "/tmp/test-upload", originalname: "test.txt", mimetype: "text/plain" },
    60_000,
    1,
  );

  assert.equal(saveAttempts, 2);
  assert.equal(storedKeys.length, 1);
  assert.equal(response.token.length, 12);
  assert.equal(response.shareUrl.includes(response.token), true);
});
