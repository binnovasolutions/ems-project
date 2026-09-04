// src/routes/index.js
const express = require('express');
const router = express.Router();

const adminAuthMiddleware = require('../core/middlewares/admin.auth.middleware');
const { requireAdmin } = require('../core/middlewares/admin.auth.middleware');

const authController = require('../modules/cms/auth/auth.cms.controller');
const uploadController = require('../modules/cms/upload/upload.cms.controller');
const mediaController = require('../modules/cms/media/media.cms.controller');
const eventController = require('../modules/cms/event/event.cms.controller');

// ==========================================
// 1. PUBLIC
// ==========================================
router.post('/auth/login', authController.login);

// ==========================================
// 2. PROTECTED (bắt buộc qua middleware admin)
// ==========================================
router.use(adminAuthMiddleware);

// --- TIỆN ÍCH UPLOAD & MEDIA (chỉ admin) ---
router.post('/img/url-upload', requireAdmin, uploadController.getUrlUpload);
router.get('/media/get', requireAdmin, mediaController.getMediaList);
router.post('/media/action', requireAdmin, mediaController.mediaAction);

// --- SỰ KIỆN ---
// 1. Quản lý sự kiện (tạo/sửa: chỉ admin)
router.get('/event/get-list', eventController.getList);
router.get('/event/get-detail', eventController.getDetail);
router.post('/event/create', requireAdmin, eventController.create);
router.post('/event/update', requireAdmin, eventController.update);

// 2. Đăng ký / Quét QR / Check-in (admin + staff)
router.get('/event/get-ticket', eventController.getTicketList);
router.post('/event/update-ticket', eventController.updateTicket);

// 3. Tín hiệu màn hình LED (admin + staff)
router.post('/event/update-led-screen', eventController.updateLedScreen);

module.exports = router;
