// The only file that talks to S3. Everything else calls storage.put and
// storage.signedGetUrl, so swapping the bucket (or faking it in tests) is a
// change in one place. Callers must use `storage.put(...)`, not a
// destructured `put`, so that tests can replace the method with a stub.
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { config } = require('../../../config/env');

let client;
function s3() {
  // Created on first use, so loading the app (e.g. in tests) needs no AWS settings.
  client ||= new S3Client({
    region: config.aws.region,
    credentials: { accessKeyId: config.aws.accessKeyId, secretAccessKey: config.aws.secretAccessKey },
  });
  return client;
}

const storage = {
  // Uploads a PDF and returns its key in the bucket.
  async put(buffer, fileName, contentType) {
    const key = `thesis_pdfs/${Date.now()}-${fileName}`;
    await s3().send(
      new PutObjectCommand({ Bucket: config.aws.bucket, Key: key, Body: buffer, ContentType: contentType }),
    );
    return key;
  },

  // Deletes one object. S3 treats deleting a missing key as success, so this
  // is safe to run twice (Week 2 retries it from a background job).
  async remove(key) {
    await s3().send(new DeleteObjectCommand({ Bucket: config.aws.bucket, Key: key }));
  },

  // A temporary link to read one object, valid for `expiresIn` seconds.
  async signedGetUrl(key, expiresIn = 600) {
    return getSignedUrl(s3(), new GetObjectCommand({ Bucket: config.aws.bucket, Key: key }), { expiresIn });
  },
};

module.exports = { storage };
