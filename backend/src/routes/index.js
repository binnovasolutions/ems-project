// src/routes/index.js
const express = require('express');
const router = express.Router();

const adminAuthMiddleware = require('../core/middlewares/admin.auth.middleware');
const { requirePerm } = require('../core/middlewares/admin.auth.middleware');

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

// --- TIỆN ÍCH UPLOAD & MEDIA (cần quyền event.edit hoặc media.manage) ---
router.post('/img/url-upload', requirePerm('event.edit', 'media.manage'), uploadController.getUrlUpload);
router.get('/media/get', requirePerm('event.edit', 'media.manage'), mediaController.getMediaList);
router.post('/media/action', requirePerm('event.edit', 'media.manage'), mediaController.mediaAction);

// --- SỰ KIỆN ---
// 1. Quản lý sự kiện (tạo/sửa: chỉ admin)
router.get('/event/get-list', requirePerm('event.view'), eventController.getList);
router.get('/event/get-detail', requirePerm('event.view'), eventController.getDetail);
router.post('/event/create', requirePerm('event.edit'), eventController.create);
router.post('/event/update', requirePerm('event.edit'), eventController.update);

// 2. Đăng ký / Quét QR / Check-in (admin + staff)
router.get('/event/get-ticket', requirePerm('ticket.view'), eventController.getTicketList);
router.post('/event/update-ticket', requirePerm('ticket.checkin'), eventController.updateTicket);
router.post('/event/update-invite', requirePerm('ticket.edit'), eventController.updateInviteStatus);
router.post('/event/add-guests', requirePerm('ticket.add'), eventController.addGuests);
router.post('/event/invite-queue', requirePerm('ticket.invite'), eventController.queueInvites);
router.post('/event/update-participant', requirePerm('ticket.edit'), eventController.updateParticipantInfo);
router.post('/event/update-ticket-info', requirePerm('ticket.pay'), eventController.updateTicketInfo);
router.post('/event/import-participants', requirePerm('ticket.add'), eventController.importParticipants);
// Xóa đăng ký: chỉ tài khoản có quyền 'ticket.delete' (admin có '*' nên mặc định chỉ admin)
router.post('/event/delete-tickets', requirePerm('ticket.delete'), eventController.deleteTickets);

// 3. Tín hiệu màn hình LED (admin + staff)
router.post('/event/update-led-screen', requirePerm('led.use'), eventController.updateLedScreen);

module.exports = router;
