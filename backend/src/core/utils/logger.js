// src/core/utils/logger.js

/**
 * Hàm lấy thời gian hiện tại theo định dạng Việt Nam (Múi giờ ICT)
 * Đầu ra có dạng: "26/05/2026, 08:15:30"
 */
const getTimestamp = () => {
  return new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
};

const logger = {
  /**
   * 🔍 LOG DEBUG: Chỉ hiển thị ở môi trường DEVELOPMENT.
   * Dùng để in ra Payload, câu lệnh Query DB chi tiết...
   */
  debug: (...args) => {
    if (process.env.NODE_ENV === 'development') {
      console.log(`🔍 [${getTimestamp()}] [DEV-DEBUG]`, ...args);
    }
  },

  /**
   * ℹ️ LOG INFO: Hiển thị ở CẢ HAI môi trường.
   * Dùng để ghi nhận các sự kiện vận hành quan trọng ở mức tổng quát.
   */
  info: (...args) => {
    console.log(`ℹ️ [${getTimestamp()}] [INFO]`, ...args);
  },

  /**
   * ⚠️ LOG WARN: Hiển thị ở CẢ HAI môi trường.
   * Dùng để ghi nhận các cảnh báo, lỗi không làm sập hệ thống (như user bị chặn, sai mật khẩu...)
   */
  warn: (...args) => {
    console.warn(`⚠️ [${getTimestamp()}] [WARN]`, ...args);
  },

  /**
   * ❌ LOG ERROR: BẮT BUỘC hiển thị ở cả hai môi trường.
   * Dùng để ghi lại các lỗi crash hệ thống, lỗi kết nối DB... để anh biết đường vào VPS kiểm tra và sửa lỗi.
   */
  error: (...args) => {
    console.error(`❌ [${getTimestamp()}] [ERROR-CRITICAL]`, ...args);
  }
};

module.exports = logger;