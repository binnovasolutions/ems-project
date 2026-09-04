// src/core/utils/r2.util.js
const { S3Client } = require('@aws-sdk/client-s3');

// Khởi tạo 1 instance duy nhất (Singleton Pattern) dùng chung cho toàn server
const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
  requestChecksumCalculation: "WHEN_REQUIRED",
  forcePathStyle: true, 
});

module.exports = r2Client;