// src/modules/cms/event/event.cms.service.js
const supabase = require('../../../database/supabaseClient');
const logger = require('../../../core/utils/logger');
const ttsHelper = require('../../../core/utils/tts.helper');

class EventCmsService {

  // ==========================================
  // NHÓM 1: QUẢN LÝ SỰ KIỆN
  // ==========================================

  async getList(page = 1, limit = 50, status = 'all') {
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase.from('binh_event')
      .select('id, Event_id, Title, Priority, Status_event, Event_active, Start_time, End_time, Deadline_time');

    if (status === 'active') {
      query = query.eq('Event_active', 'active');
    } else if (status === 'inactive' || status === 'close') {
      query = query.eq('Event_active', 'inactive');
    }

    const { data, error } = await query
      .order('Priority', { ascending: false })
      .order('Start_time', { ascending: false })
      .range(from, to);

    if (error) throw error;
    return data || [];
  }

  async getDetail(id) {
    const { data, error } = await supabase
      .from('binh_event')
      .select('id, Event_id, Title, Description, Content, Img_url, Event_background, Event_intro_audio, Target_audience, Priority, Start_time, End_time, Deadline_time, Status_event, Doc_private, Enable_doc, Event_feedback, Event_active, Created_at, Last_update')
      .eq('id', id)
      .single();

    if (error) throw error;
    return [data];
  }

  async create(payload) {
    const { data, error } = await supabase
      .from('binh_event')
      .insert([{
        Title: payload.Title,
        Description: payload.Description,
        Content: payload.Content,
        Img_url: payload.Img_url,
        Event_background: payload.Event_background || null,
        Event_intro_audio: payload.Event_intro_audio || null,
        Target_audience: payload.Target_audience,
        Priority: payload.Priority || 1,
        Start_time: payload.Start_time || null,
        End_time: payload.End_time || null,
        Deadline_time: payload.Deadline_time || null,
        Status_event: payload.Status_event,
        Doc_private: payload.Doc_private,
        Enable_doc: payload.Enable_doc,
        Event_feedback: payload.Event_feedback,
        Event_active: payload.Event_active || 'active'
      }])
      .select('id')
      .single();

    if (error) throw error;
    return [data];
  }

  async update(payload) {
    const { data, error } = await supabase
      .from('binh_event')
      .update({
        Title: payload.Title,
        Description: payload.Description,
        Content: payload.Content,
        Img_url: payload.Img_url,
        Event_background: payload.Event_background || null,
        Event_intro_audio: payload.Event_intro_audio || null,
        Target_audience: payload.Target_audience,
        Priority: payload.Priority,
        Start_time: payload.Start_time || null,
        End_time: payload.End_time || null,
        Deadline_time: payload.Deadline_time || null,
        Status_event: payload.Status_event,
        Doc_private: payload.Doc_private,
        Enable_doc: payload.Enable_doc,
        Event_feedback: payload.Event_feedback,
        Event_active: payload.Event_active
      })
      .eq('id', payload.id)
      .select('id');

    if (error) throw error;
    return data;
  }

  // ==========================================
  // NHÓM 2: VÉ & CHECK-IN
  // (1 danh sách người tham dự duy nhất — binh_participant, không còn guest/member)
  // ==========================================

  async getTicketList(eventId) {
    const { data: tickets, error: ticketErr } = await supabase
      .from('binh_event_ticket')
      .select('*')
      .eq('Event_id', eventId);

    if (ticketErr) throw ticketErr;
    if (!tickets || tickets.length === 0) return [];

    const participantIds = [...new Set(tickets.map(t => t.Participant_id).filter(Boolean))];

    let participantsMap = {};
    if (participantIds.length > 0) {
      const { data: participants, error: partErr } = await supabase
        .from('binh_participant')
        .select('*')
        .in('Participant_code', participantIds);
      if (partErr) throw partErr;
      (participants || []).forEach(p => participantsMap[p.Participant_code] = p);
    }

    const result = tickets.map(t => {
      const p = participantsMap[t.Participant_id] || {};

      return {
        ticket_record_id: t.id,
        Ticket_id: t.Ticket_id,
        Participant_id: t.Participant_id,
        Status_ticket: t.Status_ticket,
        Registered_at: t.Registered_at,
        Checked_in_at: t.Checked_in_at,

        participant_record_id: p.id || null,
        Fullname: p.Fullname || null,
        Alt_name: p.Alt_name || null,
        Role: p.Role || null,
        Avatar_url: p.Avatar_url || null,
        Keyword: p.Keyword || null,
        Company: p.Company || null,
        Position: p.Position || null,

        Phone: p.Phone || null,
        Email: p.Email || null,
        Note: p.Note || null
      };
    });

    return result.sort((a, b) => new Date(b.Registered_at || 0) - new Date(a.Registered_at || 0));
  }

  async updateTicket(ticketId, statusTicket) {
    const checkedInAt = statusTicket === 'checked-in' ? new Date().toISOString() : null;
    const { error: updateErr } = await supabase
      .from('binh_event_ticket')
      .update({ Status_ticket: statusTicket, Checked_in_at: checkedInAt })
      .eq('Ticket_id', ticketId);

    if (updateErr) throw updateErr;

    const { data: ticket } = await supabase.from('binh_event_ticket').select('*').eq('Ticket_id', ticketId).single();
    if (!ticket) return [];

    let p = {}, e = {};
    if (ticket.Participant_id) {
      const { data } = await supabase.from('binh_participant').select('*').eq('Participant_code', ticket.Participant_id).single();
      p = data || {};
    }
    if (ticket.Event_id) {
      const { data } = await supabase.from('binh_event').select('*').eq('Event_id', ticket.Event_id).single();
      e = data || {};
    }

    return [{
      Ticket_id: ticket.Ticket_id,
      Fullname: p.Fullname || null,
      Avatar_url: p.Avatar_url || null,
      Role: p.Role || 'Đại biểu',
      Company: p.Company || null,
      Position: p.Position || null,
      Title: e.Title || null,
      Event_background: e.Event_background || null,
      Event_intro_audio: e.Event_intro_audio || null,
      Gender: p.Gender || null
    }];
  }

  // ==========================================
  // NHÓM 3: MÀN HÌNH LED (Bảng binh_led_display)
  // ==========================================
  async updateLedScreen(payloadBody) {
    // 1. Chạy helper tạo giọng đọc mp3, truyền thêm thuộc tính giới tính
    const mp3Url = await ttsHelper.generateAndUploadTTS(
      payloadBody.Fullname,
      payloadBody.Gender
    );

    let honorific = 'Quý khách';
    if (payloadBody.Gender === 'male') honorific = 'Ông';
    else if (payloadBody.Gender === 'female') honorific = 'Bà';

    const displayName = `${honorific} ${payloadBody.Fullname || ''}`.trim();

    // 2. Gom toàn bộ link vào payload
    const displayPayload = {
      event_id: payloadBody.event_id || '',
      gate: payloadBody.gate || '',
      name: displayName,
      role: payloadBody.Role || '',
      avatar: payloadBody.Avatar_url || '',
      company: payloadBody.Company || '',
      position: payloadBody.Position || '',
      event_title: payloadBody.Title || '',
      event_background: payloadBody.Event_background || '',

      intro_url: payloadBody.Event_intro_audio || '',
      sound_welcome: mp3Url || ''
    };

    const { error } = await supabase
      .from('binh_led_display')
      .update({ Payload: displayPayload })
      .eq('id', 1);

    if (error) {
      logger.error('❌ [CMS EVENT DB] Lỗi cập nhật binh_led_display:', error.message);
      throw error;
    }
    return [];
  }
}

module.exports = new EventCmsService();
