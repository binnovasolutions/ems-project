// src/modules/cms/media/media.cms.service.js
const supabase = require('../../../database/supabaseClient');
const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
const r2Client = require('../../../core/utils/r2.util'); // ✅ SỬA IMPORT
const logger = require('../../../core/utils/logger');

class MediaCmsService {
  
  // =====================================
  // 1. LẤY ẢNH (SELECT)
  // =====================================
  async getMediaByFolder(folder) {
    // Gọi chính xác cột "Folder" và "Created_at" như trong Node Postgres của n8n
    const { data, error } = await supabase
      .from('binh_media')
      .select('*')
      .eq('Folder', folder)
      .order('Created_at', { ascending: false });

    if (error) {
      logger.error('❌ [CMS MEDIA DB] Lỗi Select bảng binh_media:', error.message);
      throw error;
    }
    
    logger.info(`✅ [CMS MEDIA] Đã tải được ${data?.length || 0} file trong thư mục [${folder}]`);
    return data || [];
  }

  // =====================================
  // 2. THÊM ẢNH (INSERT)
  // =====================================
  async createMedia(payload) {
    // Bọc lót cực mạnh: Quét cả 2 trường hợp Frontend gửi lên bằng snake_case hoặc camelCase
    const payloadDB = {
      File_name: payload.file_name || payload.fileName,
      File_key: payload.file_key || payload.fileKey,
      File_url: payload.file_url || payload.fileUrl,
      Folder: payload.folder || payload.Folder || 'other'
    };

    logger.debug(`📦 [CMS MEDIA DB] Chuẩn bị Insert dữ liệu:`, payloadDB);

    const { data, error } = await supabase
      .from('binh_media')
      .insert([payloadDB])
      .select('*')
      .single(); 

    if (error) {
      logger.error('❌ [CMS MEDIA DB] Lỗi Insert vào binh_media:', error.message);
      throw error;
    }
    
    return [data]; 
  }

  // =====================================
  // 3. XÓA ẢNH (DELETE)
  // =====================================
  async deleteMedia(id, fileKey) {
    logger.debug(`🗑️ [CMS MEDIA DB] Đang xóa file ID: [${id}]`);
    
    // Xóa trong DB trước
    const { error } = await supabase
      .from('binh_media')
      .delete()
      .eq('id', id);

    if (error) {
      logger.error('❌ [CMS MEDIA DB] Lỗi Delete dòng trong binh_media:', error.message);
      throw error;
    }

    // Sau đó vươn tay lên R2 xóa file cứng
    if (fileKey && fileKey !== 'key_none') {
      try {
        const command = new DeleteObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME,
          Key: fileKey,
        });
        await r2Client.send(command); // ✅ ĐÃ SỬA: s3Client -> r2Client
        logger.info(`✅ [CMS MEDIA] Đã dọn dẹp file vật lý [${fileKey}] trên R2 Storage.`);
      } catch (err) {
        logger.warn(`⚠️ [CMS MEDIA] Không tìm thấy hoặc không thể xóa file trên R2 (Có thể đã bị xóa trước đó)`);
      }
    }
    return [];
  }
}

module.exports = new MediaCmsService();