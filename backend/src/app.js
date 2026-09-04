// src/app.js
const express = require('express');
const cors = require('cors');
const routes = require('./routes'); 
const logger = require('./core/utils/logger'); // <-- 1. IMPORT LOGGER CHUẨN MỚI VÀO ĐÂY

const app = express();

app.use(cors()); 
app.use(express.json()); 
app.use(express.urlencoded({ extended: true }));

// ==========================================
// 📸 LOGGER MIDDLEWARE (BỘ GHI HÌNH REQUEST THÔNG MINH)
// Tự động phân cấp luồng hiển thị theo môi trường Dev/Production
// ==========================================
app.use((req, res, next) => {
  const timestamp = new Date().toLocaleTimeString('vi-VN');
  
  // ℹ️ INFO: Môi trường nào cũng in dòng này để anh biết có request đi vào hệ thống
  logger.info(`[${timestamp}] 📥 Nhận Request: ${req.method} ${req.originalUrl}`);
  
  // 🔍 DEBUG: Toàn bộ mớ thông tin thô nhạy cảm/cồng kềnh dưới đây sẽ TỰ ĐỘNG ẨN khi lên Production
  logger.debug('🔑 Headers Authorization:', req.headers.authorization || 'Không có');
  
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    logger.debug('📦 Body Data:', JSON.stringify(req.body, null, 2));
  }

  // Bắt lại khoảnh khắc Backend trả kết quả (Response)
  const originalSend = res.send;
  res.send = function (body) {
    // Chuyển sang debug để tránh spam in cục dữ liệu trả về cồng kềnh ra terminal ngoài Production
    logger.debug(`[${timestamp}] 📤 Trả Response (Status: ${res.statusCode}):`, body);
    originalSend.call(this, body);
  };

  next();
});
// ==========================================

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'binh-event-backend', time: new Date().toISOString() }));

// Gắn kết Router
app.use('/api/v1', routes);

// Error Handling (Bộ hứng lỗi tập trung hệ thống)
app.use((err, req, res, next) => {
  // ❌ ERROR: Lỗi sập hệ thống luôn luôn phải in ra ở mọi môi trường để vào VPS cứu hộ kịp thời
  logger.error('❌ [CRITICAL SYSTEM ERROR]:', err);
  res.status(500).json({ status: 'error', message: err.message });
});

module.exports = app;