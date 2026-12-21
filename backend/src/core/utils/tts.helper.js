// src/core/utils/tts.helper.js
const { PutObjectCommand } = require('@aws-sdk/client-s3');
const r2Client = require('./r2.util'); 
const logger = require('./logger');

// Viettel chậm hoặc treo thì bỏ qua giọng đọc sau ngần này mili giây để màn hình LED vẫn lên tên khách ngay (chỉ thiếu tiếng).
// Chỉnh được bằng biến môi trường TTS_TIMEOUT_MS.
const TTS_TIMEOUT_MS = Number(process.env.TTS_TIMEOUT_MS) || 8000;

class TtsHelper {
  // Hàm dọn dẹp văn bản (Gỡ emoji, ký tự lạ)
  cleanText(text) {
    if (!text) return '';
    let cleaned = text.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '');
    cleaned = cleaned.replace(/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/g, ' ');
    return cleaned.trim();
  }

  async generateAndUploadTTS(fullname, gender, customHonorific) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TTS_TIMEOUT_MS);
    try {
      const safeName = this.cleanText(fullname);
      if (!safeName) return null;

      // Xử lý danh xưng chuẩn phong cách phóng sự chuyên nghiệp
      let honorific = 'Quý khách';
      if (gender === 'male') {
        honorific = 'Anh';
      } else if (gender === 'female') {
        honorific = 'Chị';
      }
      // Danh xưng tự ghi (xưng hô "Khác") được ưu tiên
      const custom = this.cleanText(customHonorific);
      if (custom) honorific = custom;

      // Cấu trúc câu ghép mới theo yêu cầu (dấu phẩy để TTS ngắt nghỉ giữa 3 đoạn, đỡ đọc liền một hơi)
      const textToRead = `Chào mừng, ${honorific} ${safeName}, tham dự sự kiện`;
      logger.info(`🔊 [TTS] Bắt đầu gọi Viettel AI cho text: "${textToRead}"`);

      // 1. Gọi API Viettel AI
      const response = await fetch('https://viettelai.vn/tts/speech_synthesis', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'accept': '*/*',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          text: textToRead,
          voice: "hn-thanhtung",
          speed: 0.9,
          tts_return_option: 3, 
          token: process.env.VIETTEL_AI_ACCESS_KEY,
          without_filter: false
        })
      });

      if (!response.ok) {
        const hint = [401, 403].includes(response.status) ? ' (token VIETTEL_AI_ACCESS_KEY sai hoặc hết hạn / hết tiền)' : '';
        throw new Error(`Lỗi API Viettel: ${response.status}${hint}`);
      }
      logger.info(`🔊 [TTS] Đã nhận âm thanh từ Viettel. Đang upload lên R2...`);

      // 2. Trích xuất ngày tháng hiện tại (ddmm) để cấu hình thư mục động
      const date = new Date();
      const dd = String(date.getDate()).padStart(2, '0');
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const folderName = `event_welcome_${dd}${mm}`;

      const arrayBuffer = await response.arrayBuffer();
      clearTimeout(timer); // đã nhận đủ âm thanh, phần còn lại là upload R2
      const audioBuffer = Buffer.from(arrayBuffer);
      
      // Định vị tệp tin nằm gọn trong thư mục tạm của sự kiện ngày hôm đó
      const fileKey = `uploads/${process.env.R2_UPLOAD_PREFIX || 'Project_Binh'}/${folderName}/tts_${Date.now()}_${Math.random().toString(36).substring(7)}.mp3`;

      // 3. Đẩy lên R2
      const command = new PutObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME,
        Key: fileKey,
        Body: audioBuffer,
        ContentType: 'audio/mpeg'
      });

      await r2Client.send(command);

      const finalUrl = `${process.env.R2_PUBLIC_DOMAIN}/${fileKey}`;
      logger.info(`🔊 [TTS] Thành công! Lưu tại thư mục [${folderName}] - Link: ${finalUrl}`);
      
      return finalUrl;

    } catch (error) {
      const msg = error.name === 'AbortError' ? `Viettel không phản hồi sau ${TTS_TIMEOUT_MS / 1000}s, bỏ qua giọng đọc` : error.message;
      logger.error(`❌ [TTS] Lỗi xử lý giọng đọc: ${msg}`);
      return null; 
    } finally {
      clearTimeout(timer);
    }
  }
}

module.exports = new TtsHelper();