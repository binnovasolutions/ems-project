// src/modules/cms/upload/upload.cms.service.js
const { PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const logger = require('../../../core/utils/logger');
const r2Client = require('../../../core/utils/r2.util');

class UploadCmsService {
  /**
   * Sinh mã ký hạn Presigned URL dành riêng cho màn hình CMS Admin (Khớp logic n8n)
   */
  async generatePresignedUrl(payload) {
    const { fileName, contentType, folder } = payload;
    
    // 1. Tạo chuỗi thời gian định dạng ddMMyyyyHHmmssSSS 
    const date = new Date();
    const dd = String(date.getDate()).padStart(2, '0');
    const MM = String(date.getMonth() + 1).padStart(2, '0');
    const yyyy = date.getFullYear();
    const HH = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    const SSS = String(date.getMilliseconds()).padStart(3, '0');
    const formattedDate = `${dd}${MM}${yyyy}${HH}${mm}${ss}${SSS}`;
    
    // 2. Quy hoạch thư mục và tên file chuẩn n8n
    const targetFolder = folder && folder.trim() !== "" ? folder.trim().toLowerCase() : 'other';
    const finalFileName = `${targetFolder}_${formattedDate}_${fileName}`;
    const prefix = process.env.R2_UPLOAD_PREFIX || 'Project_Binh';
    const fileKey = `uploads/${prefix}/${targetFolder}/${finalFileName}`;

    logger.debug(`📦 [CMS UPLOAD] Khởi tạo cấu trúc fileKey trên R2: [${fileKey}]`);

    try {
      // 3. Ký số URL trực tiếp bằng AWS SDK dùng chung
      const command = new PutObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME,
        Key: fileKey,
        ContentType: contentType, 
      });

      const uploadUrl = await getSignedUrl(r2Client, command, { expiresIn: 300 });
      const fileUrl = `${process.env.R2_PUBLIC_DOMAIN}/${fileKey}`;

      // 4. Trả về cấu trúc JSON y chang Res True của n8n để API Frontend không bị gãy
      return {
        uploadUrl,
        fileUrl,
        fileKey,
        fileName: finalFileName
      };
    } catch (error) {
      logger.error('❌ [CMS UPLOAD] Lỗi sinh link R2:', error.message);
      throw new Error('Không thể tạo liên kết tải tệp lên hệ thống');
    }
  }
}

module.exports = new UploadCmsService();