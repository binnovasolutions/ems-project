// src/modules/cms/upload/upload.cms.controller.js
const uploadCmsService = require('./upload.cms.service');
const logger = require('../../../core/utils/logger');

class UploadCmsController {
  async getUrlUpload(req, res, next) {
    try {
      const { fileName, contentType, folder } = req.body;

      if (!fileName || !contentType) {
        return res.status(400).json({ status: 'failed', message: 'Thiếu thông tin file' });
      }

      // Gọi service sinh link nội tại
      const result = await uploadCmsService.generatePresignedUrl(req.body);
      
      // ✅ ĐÃ SỬA: Bọc lót dữ liệu trả về chuẩn form của toàn hệ thống
      return res.json({
        status: 'success',
        error_code: null,
        message: 'Khởi tạo link tải tệp thành công',
        data: result
      });
      
    } catch (error) {
      logger.error('❌ [CMS UPLOAD CONTROLLER] Lỗi sinh link R2:', error.message);
      return res.status(500).json({ status: 'failed', message: 'Không thể tạo liên kết tải tệp' });
    }
  }
}

module.exports = new UploadCmsController();