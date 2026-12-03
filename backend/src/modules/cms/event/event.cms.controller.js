// src/modules/cms/event/event.cms.controller.js
const eventCmsService = require('./event.cms.service');
const logger = require('../../../core/utils/logger');

class EventCmsController {
  
  // --- 1. EVENT CRUD ---
  async getList(req, res) {
    try {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 50;
      const status = req.query.status || 'all';

      const result = await eventCmsService.getList(page, limit, status);
      return res.json({ status: 'success', error_code: null, message: 'Lấy dữ liệu thành công', data: result });
    } catch (error) {
      logger.error('❌ [CMS EVENT] Lỗi getList:', error.message);
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }

  async getDetail(req, res) {
    try {
      const id = req.query.id;
      if (!id) return res.status(400).json({ status: 'failed', message: 'Thiếu mã định danh id' });

      const result = await eventCmsService.getDetail(id);
      return res.json({ status: 'success', error_code: null, message: 'Lấy dữ liệu thành công', data: result });
    } catch (error) {
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }

  async create(req, res) {
    try {
      const result = await eventCmsService.create(req.body);
      return res.json({ status: 'success', error_code: null, message: 'Khởi tạo thành công', data: result });
    } catch (error) {
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }

  async update(req, res) {
    try {
      if (!req.body.id) return res.status(400).json({ status: 'failed', message: 'Thiếu ID cần cập nhật' });
      await eventCmsService.update(req.body);
      return res.json({ status: 'success', error_code: null, message: 'Cập nhật dữ liệu thành công' });
    } catch (error) {
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }

  // --- 2. TICKET & CHECK-IN ---
  async getTicketList(req, res) {
    try {
      const eventId = req.query.Event_id; 
      if (!eventId) return res.status(400).json({ status: 'failed', message: 'Thiếu Event_id' });

      const result = await eventCmsService.getTicketList(eventId);
      return res.json({ status: 'success', error_code: null, message: 'Lấy dữ liệu thành công', data: result });
    } catch (error) {
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }

  async importParticipants(req, res) {
    try {
      const { Event_id, participants } = req.body;
      if (!Event_id) return res.status(400).json({ status: 'failed', message: 'Thiếu Event_id' });
      if (!Array.isArray(participants) || participants.length === 0) {
        return res.status(400).json({ status: 'failed', message: 'Danh sách người tham dự trống' });
      }

      const result = await eventCmsService.importParticipants(Event_id, participants);
      return res.json({ status: 'success', error_code: null, message: `Đã thêm ${result.length} người tham dự`, data: result });
    } catch (error) {
      logger.error('❌ [CMS EVENT] Lỗi importParticipants:', error.message);
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }

  async updateTicket(req, res) {
    try {
      const { Ticket_id, Status_ticket } = req.body;
      if (!Ticket_id || !Status_ticket) {
        return res.status(400).json({ status: 'failed', message: 'Thiếu mã vé hoặc trạng thái' });
      }

      const result = await eventCmsService.updateTicket(Ticket_id, Status_ticket);
      return res.json({ status: 'success', error_code: null, message: 'Cập nhật thành công', data: result });
    } catch (error) {
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }

  async updateParticipantInfo(req, res) {
    try {
      const { Ticket_id, ...body } = req.body;
      if (!Ticket_id) return res.status(400).json({ status: 'failed', message: 'Thiếu mã vé' });

      const result = await eventCmsService.updateParticipantInfo(Ticket_id, body);
      return res.json({ status: 'success', error_code: null, message: 'Cập nhật thông tin thành công', data: result });
    } catch (error) {
      logger.error('❌ [CMS EVENT] Lỗi updateParticipantInfo:', error.message);
      return res.status(error.status || 500).json({ status: 'failed', error_code: error.errorCode || null, message: error.message });
    }
  }

  async addGuests(req, res) {
    try {
      const { Event_id, guests, confirm_duplicates } = req.body;
      const result = await eventCmsService.addGuests(Event_id, guests, confirm_duplicates === true);
      return res.json({ status: 'success', error_code: null, message: `Đã thêm ${result.length} khách`, data: result });
    } catch (error) {
      logger.error('❌ [CMS EVENT] Lỗi addGuests:', error.message);
      return res.status(error.status || 500).json({ status: 'failed', error_code: error.errorCode || null, message: error.message, details: error.details || null });
    }
  }

  async queueInvites(req, res) {
    try {
      const { Ticket_ids, action } = req.body;
      const result = await eventCmsService.queueInvites(Ticket_ids, action);
      const n = result.changed.length;
      return res.json({ status: 'success', error_code: null, message: `Đã cập nhật ${n} thiệp mời`, data: result });
    } catch (error) {
      logger.error('❌ [CMS EVENT] Lỗi queueInvites:', error.message);
      return res.status(error.status || 500).json({ status: 'failed', message: error.message });
    }
  }

  async updateInviteStatus(req, res) {
    try {
      const { Ticket_id, Invite_status } = req.body;
      if (!Ticket_id || !Invite_status) return res.status(400).json({ status: 'failed', message: 'Thiếu mã vé hoặc trạng thái' });

      const result = await eventCmsService.updateInviteStatus(Ticket_id, Invite_status);
      return res.json({ status: 'success', error_code: null, message: 'Đã cập nhật trạng thái thiệp mời', data: result });
    } catch (error) {
      logger.error('❌ [CMS EVENT] Lỗi updateInviteStatus:', error.message);
      return res.status(error.status || 500).json({ status: 'failed', message: error.message });
    }
  }

  async updateTicketInfo(req, res) {
    try {
      const { Ticket_id, ...body } = req.body;
      if (!Ticket_id) return res.status(400).json({ status: 'failed', message: 'Thiếu mã vé' });

      const result = await eventCmsService.updateTicketInfo(Ticket_id, body);
      return res.json({ status: 'success', error_code: null, message: 'Cập nhật vé thành công', data: result });
    } catch (error) {
      logger.error('❌ [CMS EVENT] Lỗi updateTicketInfo:', error.message);
      return res.status(error.status || 500).json({ status: 'failed', message: error.message });
    }
  }

  // --- 3. LED SCREEN REALTIME ---
  async updateLedScreen(req, res) {
    try {
      const payload = req.body; // Bắt toàn bộ dữ liệu bắn lên từ UI
      if (!payload.event_id) {
        return res.status(400).json({ status: 'failed', message: 'Thiếu mã sự kiện (event_id) để bắn LED' });
      }

      await eventCmsService.updateLedScreen(payload);
      return res.json({ status: 'success', error_code: null, message: 'Đã bắn tín hiệu lên màn hình LED' });
    } catch (error) {
      logger.error('❌ [CMS EVENT] Lỗi updateLedScreen:', error.message);
      return res.status(500).json({ status: 'failed', message: error.message });
    }
  }

  async deleteTickets(req, res) {
    try {
      const { Ticket_ids, Event_id } = req.body;
      const result = await eventCmsService.deleteTickets(Ticket_ids, Event_id, req.admin?.Fullname);
      return res.json({ status: 'success', error_code: null, message: `Đã xóa ${result.deleted.length} đăng ký`, data: result });
    } catch (error) {
      logger.error('❌ [CMS EVENT] Lỗi deleteTickets:', error.message);
      return res.status(error.status || 500).json({ status: 'failed', message: error.message });
    }
  }
}

module.exports = new EventCmsController();
