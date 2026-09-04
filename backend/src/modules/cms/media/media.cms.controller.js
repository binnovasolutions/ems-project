// src/modules/cms/media/media.cms.controller.js
const mediaCmsService = require('./media.cms.service');
const logger = require('../../../core/utils/logger');

class MediaCmsController {
  
  // API: GET /cms/media/get
  async getMediaList(req, res) {
    try {
      const folder = req.query.folder || 'other';
      logger.debug(`🔍 [CMS MEDIA] Đang tải danh sách ảnh cho thư mục: [${folder}]`);
      
      const result = await mediaCmsService.getMediaByFolder(folder);
      
      return res.json({ 
        status: 'success', 
        error_code: null, 
        message: 'Lấy dữ liệu thành công', 
        data: result 
      });
    } catch (error) {
      logger.error('❌ [CMS MEDIA] Lỗi truy vấn danh sách:', error.message);
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }

  // API: POST /cms/media/action
  async mediaAction(req, res) {
    try {
      // Bọc lót lấy action từ body
      const action = req.body.action;
      let result = [];

      logger.debug(`🔍 [CMS MEDIA] Yêu cầu Action: [${action}] | Body gửi lên:`, req.body);

      if (action === 'create') {
        result = await mediaCmsService.createMedia(req.body);
      } 
      else if (action === 'delete') {
        // Hỗ trợ cả 2 chuẩn file_key và fileKey
        const id = req.body.id;
        const fileKey = req.body.file_key || req.body.fileKey || 'key_none';
        await mediaCmsService.deleteMedia(id, fileKey);
      } 
      else {
        return res.status(400).json({ status: 'failed', message: 'Hành động không hợp lệ' });
      }

      return res.json({ 
        status: 'success', 
        error_code: null, 
        message: 'Cập nhật dữ liệu thành công', 
        data: result 
      });
    } catch (error) {
      logger.error('❌ [CMS MEDIA] Lỗi xử lý Action:', error.message);
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }
}

module.exports = new MediaCmsController();