const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { config } = require("../config/env");

const s3 = new S3Client({
  region: config.aws.region,
  credentials: {
    accessKeyId: config.aws.accessKeyId,
    secretAccessKey: config.aws.secretAccessKey,
  },
});

const uploadToS3 = async (fileBuffer, fileName, mimetype) => {
  const key = `thesis_pdfs/${Date.now()}-${fileName}`;
  const params = {
    Bucket: config.aws.bucket,
    Key: key,
    Body: fileBuffer,
    ContentType: mimetype,
  };

  const command = new PutObjectCommand(params);
  await s3.send(command);

  return params.Key;
};

module.exports = { uploadToS3 };