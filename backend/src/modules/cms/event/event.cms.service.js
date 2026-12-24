// src/modules/cms/event/event.cms.service.js
const supabase = require('../../../database/supabaseClient');
const logger = require('../../../core/utils/logger');
const ttsHelper = require('../../../core/utils/tts.helper');
const { INVITE_ACTIONS, classifyInvite } = require('./invite.rules');
const { cleanGuest, randomCode, normalizeTier, cleanHonorific, HONORIFIC_MAX } = require('./guest.rules');

// Role trống thì hiện "Khách mời" thay vì để trắng (dùng cho pop-up/LED sau khi check-in qua vé)
function resolveRoleDisplay(rawRole) {
  const role = (rawRole || '').trim();
  return role || 'Khách mời';
}

class EventCmsService {

  // ==========================================
  // NHÓM 1: QUẢN LÝ SỰ KIỆN
  // ==========================================

  async getList(page = 1, limit = 50, status = 'all') {
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = supabase.from('event')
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
      .from('event')
      .select('id, Event_id, Title, Description, Content, Img_url, Event_background, Event_logo, Event_intro_audio, Target_audience, Priority, Start_time, End_time, Deadline_time, Status_event, Doc_private, Enable_doc, Event_feedback, Event_active, Created_at, Last_update')
      .eq('id', id)
      .single();

    if (error) throw error;
    return [data];
  }

  async create(payload) {
    const { data, error } = await supabase
      .from('event')
      .insert([{
        Title: payload.Title,
        Description: payload.Description,
        Content: payload.Content,
        Img_url: payload.Img_url,
        Event_background: payload.Event_background || null,
        Event_logo: payload.Event_logo || null,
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
      .from('event')
      .update({
        Title: payload.Title,
        Description: payload.Description,
        Content: payload.Content,
        Img_url: payload.Img_url,
        Event_background: payload.Event_background || null,
        Event_logo: payload.Event_logo || null,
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
  // (1 danh sách người tham dự duy nhất — participant, không còn guest/member)
  // ==========================================

  async getTicketList(eventId) {
    const { data: tickets, error: ticketErr } = await supabase
      .from('event_ticket')
      .select('*')
      .eq('Event_id', eventId);

    if (ticketErr) throw ticketErr;
    if (!tickets || tickets.length === 0) return [];

    const participantIds = [...new Set(tickets.map(t => t.Participant_id).filter(Boolean))];

    let participantsMap = {};
    if (participantIds.length > 0) {
      const { data: participants, error: partErr } = await supabase
        .from('participant')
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

        // Thông tin vé / Gala
        Attendee_type: t.Attendee_type || null,
        Guest_tier: t.Guest_tier || 'standard',
        Attend_gala: !!t.Attend_gala,
        Gala_fee: t.Gala_fee || 0,
        Paid_at: t.Paid_at || null,
        Invite_status: t.Invite_status || 'todo',
        Invite_sent_at: t.Invite_sent_at || null,
        Invite_links: Array.isArray(t.Invite_links) ? t.Invite_links : [],

        participant_record_id: p.id || null,
        Fullname: p.Fullname || null,
        Alt_name: p.Alt_name || null,
        Role: p.Role || null,
        Avatar_url: p.Avatar_url || null,
        Keyword: p.Keyword || null,
        Company: p.Company || null,
        Position: p.Position || null,
        Gender: p.Gender || null, Honorific: p.Honorific || null,

        Phone: p.Phone || null,
        Email: p.Email || null,
        Note: p.Note || null
      };
    });

    return result.sort((a, b) => new Date(b.Registered_at || 0) - new Date(a.Registered_at || 0));
  }

  /**
   * Thêm nhiều người tham dự cùng lúc (nhập tay / dán danh sách), tạo luôn participant + vé 'registered'.
   * Participant_code dùng tiền tố M (manual) + timestamp để không đụng dải mã P000x do landing page sinh ra.
   */
  async importParticipants(eventId, rows) {
    const genCode = () => `M${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();

    const cleanRows = (rows || [])
      .filter(r => r && r.Fullname && r.Fullname.trim())
      .map(r => ({
        Participant_code: genCode(),
        Fullname: r.Fullname.trim(),
        Alt_name: r.Alt_name || null,
        Phone: r.Phone || null,
        Email: r.Email || null,
        Avatar_url: r.Avatar_url || null,
        Gender: r.Gender || null,
        Honorific: r.Gender ? null : cleanHonorific(r.Honorific),
        Role: r.Role || null,
        Company: r.Company || null,
        Position: r.Position || null,
        Keyword: r.Keyword || null,
        Note: r.Note || null
      }));

    if (cleanRows.length === 0) {
      const err = new Error('Không có dòng hợp lệ (thiếu Họ tên)');
      throw err;
    }

    const { data: insertedParticipants, error: pErr } = await supabase
      .from('participant')
      .insert(cleanRows)
      .select('*');

    if (pErr) throw pErr;

    const tickets = insertedParticipants.map(p => ({
      Ticket_id: `${eventId}-${p.Participant_code}`,
      Event_id: eventId,
      Participant_id: p.Participant_code,
      Status_ticket: 'registered'
    }));

    const { data: insertedTickets, error: tErr } = await supabase
      .from('event_ticket')
      .insert(tickets)
      .select('*');

    if (tErr) {
      // Lỡ tạo vé thất bại thì dọn lại participant vừa tạo, tránh mồ côi không có vé
      await supabase.from('participant').delete().in('Participant_code', insertedParticipants.map(p => p.Participant_code));
      throw tErr;
    }

    // Trả về đúng hình dạng getTicketList() để FE chèn thẳng vào danh sách, khỏi phải gọi lại API
    return insertedTickets.map(t => {
      const p = insertedParticipants.find(x => x.Participant_code === t.Participant_id) || {};
      return {
        ticket_record_id: t.id,
        Ticket_id: t.Ticket_id,
        Participant_id: t.Participant_id,
        Status_ticket: t.Status_ticket,
        Registered_at: t.Registered_at,
        Checked_in_at: t.Checked_in_at,
        Attendee_type: t.Attendee_type || null,
        Guest_tier: t.Guest_tier || 'standard',
        Attend_gala: !!t.Attend_gala,
        Gala_fee: t.Gala_fee || 0,
        Paid_at: t.Paid_at || null,
        Invite_status: t.Invite_status || 'todo',
        Invite_sent_at: t.Invite_sent_at || null,
        Invite_links: Array.isArray(t.Invite_links) ? t.Invite_links : [],
        participant_record_id: p.id || null,
        Fullname: p.Fullname || null,
        Alt_name: p.Alt_name || null,
        Role: p.Role || null,
        Avatar_url: p.Avatar_url || null,
        Keyword: p.Keyword || null,
        Company: p.Company || null,
        Position: p.Position || null,
        Gender: p.Gender || null, Honorific: p.Honorific || null,
        Phone: p.Phone || null,
        Email: p.Email || null,
        Note: p.Note || null
      };
    });
  }

  /**
   * Sửa thông tin người tham dự của một vé (quyền ticket.edit).
   * body: { Fullname, Alt_name, Gender, Phone, Email, Role, Position, Company, Note } (field nào có mới sửa).
   * SĐT đổi thì kiểm tra trùng trong CÙNG sự kiện, giống form đăng ký trên web.
   */
  async updateParticipantInfo(ticketId, body) {
    const fail = (msg, status = 400) => { const e = new Error(msg); e.status = status; return e; };

    const { data: ticket, error: tErr } = await supabase
      .from('event_ticket')
      .select('Ticket_id, Event_id, Participant_id')
      .eq('Ticket_id', ticketId)
      .maybeSingle();
    if (tErr) throw tErr;
    if (!ticket) throw fail('Không tìm thấy vé', 404);

    const text = (v, max) => {
      const t = String(v ?? '').trim();
      return t === '' ? null : t.slice(0, max);
    };
    const patch = {};

    if (body.Fullname !== undefined) {
      const name = String(body.Fullname ?? '').trim();
      if (name.length < 2 || name.length > 60) throw fail('Họ tên phải từ 2 đến 60 ký tự');
      patch.Fullname = name;
    }
    if (body.Alt_name !== undefined) patch.Alt_name = text(body.Alt_name, 60);
    if (body.Role !== undefined) patch.Role = text(body.Role, 80);
    if (body.Position !== undefined) patch.Position = text(body.Position, 80);
    if (body.Company !== undefined) patch.Company = text(body.Company, 120);
    if (body.Note !== undefined) patch.Note = text(body.Note, 500);

    if (body.Avatar_url !== undefined) {
      const url = String(body.Avatar_url ?? '').trim();
      if (!/^https:\/\//.test(url) || url.length > 500) throw fail('Link ảnh chân dung không hợp lệ');
      patch.Avatar_url = url;
    }

    if (body.Gender !== undefined) {
      if (body.Gender !== null && body.Gender !== '' && !['male', 'female'].includes(body.Gender)) {
        throw fail('Giới tính không hợp lệ');
      }
      patch.Gender = body.Gender || null;
    }

    // Danh xưng tự ghi (chỉ dùng khi xưng hô là "Khác"): tối đa 20 ký tự, để trống = bỏ
    if (body.Honorific !== undefined) {
      const h = String(body.Honorific ?? '').trim();
      if (h.length > HONORIFIC_MAX) throw fail(`Danh xưng tự ghi tối đa ${HONORIFIC_MAX} ký tự`);
      patch.Honorific = h || null;
    }
    if (patch.Gender) patch.Honorific = null; // đã chọn Anh/Chị thì không giữ danh xưng tự ghi

    if (body.Email !== undefined) {
      const email = String(body.Email ?? '').trim().toLowerCase();
      if (email && (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 100)) throw fail('Email chưa hợp lệ');
      patch.Email = email || null;
    }

    if (body.Phone !== undefined) {
      let phone = String(body.Phone ?? '').replace(/\D/g, '');
      if (phone.startsWith('84') && phone.length === 11) phone = '0' + phone.slice(2);
      if (phone && !/^0[0-9]{9}$/.test(phone)) throw fail('Số điện thoại chưa hợp lệ');
      if (phone) {
        // trùng SĐT với người khác trong cùng sự kiện: BTC vẫn được lưu (vd trợ lý đăng ký hộ sếp) nhưng phải xác nhận
        // (body.Confirm_duplicate === true); form đăng ký công khai vẫn chặn trùng ở hàm dang_ky_khach.
        const { data: sameEvent, error: dErr } = await supabase
          .from('event_ticket')
          .select('Participant_id')
          .eq('Event_id', ticket.Event_id)
          .neq('Participant_id', ticket.Participant_id);
        if (dErr) throw dErr;
        const otherCodes = (sameEvent || []).map(x => x.Participant_id);
        if (otherCodes.length > 0) {
          const { data: dup, error: pErr } = await supabase
            .from('participant')
            .select('Participant_code, Fullname')
            .eq('Phone', phone)
            .in('Participant_code', otherCodes)
            .limit(1);
          if (pErr) throw pErr;
          if (dup && dup.length > 0 && body.Confirm_duplicate !== true) {
            const e = fail(`SĐT này đang thuộc về ${dup[0].Fullname || 'người khác'} (${dup[0].Participant_code}) trong sự kiện.`, 409);
            e.errorCode = 'PHONE_DUPLICATE';
            throw e;
          }
        }
      }
      patch.Phone = phone || null;
    }

    if (Object.keys(patch).length === 0) throw fail('Không có thông tin nào để cập nhật');

    const { data, error } = await supabase
      .from('participant')
      .update(patch)
      .eq('Participant_code', ticket.Participant_id)
      .select('Fullname, Alt_name, Gender, Honorific, Phone, Email, Role, Position, Company, Note, Avatar_url')
      .single();
    if (error) throw error;
    return data;
  }

  /**
   * Đổi trạng thái thiệp mời (quyền ticket.edit). Chỉ được đặt 'todo' (chưa gửi) hoặc 'pending' (tạm giữ);
   * 'queued' (chờ gửi) đặt qua queueInvites; doing/done/error do luồng gửi mail ghi.
   * Thiệp đang gửi (doing) hoặc đã gửi (done) thì không đổi ở đây: đã gửi muốn gửi lại phải dùng queueInvites('resend').
   */
  async updateInviteStatus(ticketId, status) {
    const fail = (msg, code = 400) => { const e = new Error(msg); e.status = code; return e; };
    if (!['todo', 'pending'].includes(status)) throw fail('Chỉ được đặt "Chưa gửi" hoặc "Tạm giữ"');

    const { data, error } = await supabase
      .from('event_ticket')
      .update({ Invite_status: status })
      .eq('Ticket_id', ticketId)
      .neq('Invite_status', 'doing')
      .neq('Invite_status', 'done')
      .select('Ticket_id, Invite_status, Invite_sent_at');
    if (error) throw error;
    if (!data || data.length === 0) {
      const { data: exists } = await supabase.from('event_ticket').select('Invite_status').eq('Ticket_id', ticketId).maybeSingle();
      if (!exists) throw fail('Không tìm thấy vé', 404);
      if (exists.Invite_status === 'done') throw fail('Thiệp đã gửi. Muốn gửi lại hãy dùng nút Gửi lại.', 409);
      throw fail('Thiệp mời đang được gửi, vui lòng thử lại sau ít phút', 409);
    }
    return { Invite_status: data[0].Invite_status, Invite_sent_at: data[0].Invite_sent_at };
  }

  /**
   * Thêm nhanh nhiều khách do Ban tổ chức nhập (quyền ticket.add): tạo participant + vé trong một lượt.
   * - Mã vé cùng kiểu với form đăng ký web (IC-JCIKH27-XXXXXX), Ticket_id = Participant_code.
   * - Có dòng sai thì từ chối cả lượt (400, details.rowErrors), không ghi gì.
   * - Trùng SĐT với người đã có trong sự kiện, hoặc giữa các dòng với nhau: 409 PHONE_DUPLICATE kèm details.duplicates,
   *   chỉ ghi khi confirmDuplicates === true (BTC được trùng có chủ đích, form công khai vẫn chặn).
   * Trả về các vé vừa tạo, cùng hình dạng getTicketList().
   */
  async addGuests(eventId, guests, confirmDuplicates = false) {
    const fail = (msg, status = 400, extra = {}) => { const e = new Error(msg); e.status = status; Object.assign(e, extra); return e; };
    if (!eventId) throw fail('Thiếu mã sự kiện');
    if (!Array.isArray(guests) || guests.length === 0) throw fail('Chưa có khách nào để thêm');
    if (guests.length > 200) throw fail('Mỗi lần thêm tối đa 200 khách');

    const { data: ev, error: evErr } = await supabase.from('event').select('Event_id').eq('Event_id', eventId).maybeSingle();
    if (evErr) throw evErr;
    if (!ev) throw fail('Không tìm thấy sự kiện', 404);

    const rows = [];
    const rowErrors = [];
    guests.forEach((g, i) => {
      const r = cleanGuest(g);
      if (r.error) rowErrors.push({ row: i, error: r.error }); else rows.push({ ...r.value, _row: i });
    });
    if (rowErrors.length > 0) throw fail('Có dòng chưa hợp lệ', 400, { details: { rowErrors } });

    // Trùng SĐT: với người đã có trong sự kiện, và giữa các dòng đang thêm
    const duplicates = [];
    const phones = [...new Set(rows.map(r => r.Phone).filter(Boolean))];
    if (phones.length > 0) {
      const { data: tickets, error: tErr } = await supabase.from('event_ticket').select('Participant_id').eq('Event_id', eventId);
      if (tErr) throw tErr;
      const codes = (tickets || []).map(t => t.Participant_id);
      if (codes.length > 0) {
        const { data: same, error: sErr } = await supabase
          .from('participant').select('Participant_code, Fullname, Phone').in('Participant_code', codes).in('Phone', phones);
        if (sErr) throw sErr;
        (same || []).forEach(p => {
          rows.filter(r => r.Phone === p.Phone).forEach(r => duplicates.push({ row: r._row, phone: p.Phone, with: `${p.Fullname} (${p.Participant_code})` }));
        });
      }
    }
    const firstRowOfPhone = {};
    rows.forEach(r => {
      if (!r.Phone) return;
      if (firstRowOfPhone[r.Phone] === undefined) firstRowOfPhone[r.Phone] = r._row;
      else duplicates.push({ row: r._row, phone: r.Phone, with: `dòng ${firstRowOfPhone[r.Phone] + 1} trong danh sách đang thêm` });
    });
    if (duplicates.length > 0 && !confirmDuplicates) {
      throw fail('Có số điện thoại trùng, cần xác nhận mới thêm', 409, { errorCode: 'PHONE_DUPLICATE', details: { duplicates } });
    }

    // Sinh mã không trùng với mã đã có
    const used = new Set();
    for (const r of rows) {
      for (let tries = 0; tries < 20; tries += 1) {
        const code = randomCode(eventId);
        if (used.has(code)) continue;
        const { data: hit, error: hErr } = await supabase.from('participant').select('Participant_code').eq('Participant_code', code).maybeSingle();
        if (hErr) throw hErr;
        if (!hit) { used.add(code); r._code = code; break; }
      }
      if (!r._code) throw fail('Không sinh được mã vé, thử lại sau', 500);
    }

    const participantRows = rows.map(r => ({
      Participant_code: r._code, Fullname: r.Fullname, Alt_name: r.Alt_name, Phone: r.Phone, Email: r.Email,
      Avatar_url: r.Avatar_url, Gender: r.Gender, Honorific: r.Honorific || null, Role: r.Role, Company: r.Company, Position: r.Position, Note: r.Note
    }));
    const { data: insertedPeople, error: pErr } = await supabase.from('participant').insert(participantRows).select('*');
    if (pErr) throw pErr;

    const ticketRows = rows.map(r => ({
      Ticket_id: r._code, Event_id: eventId, Participant_id: r._code, Status_ticket: 'registered',
      Attendee_type: r.Attendee_type, Attend_gala: r.Attend_gala, Gala_fee: r.Gala_fee, Guest_tier: r.Guest_tier
    }));
    const { data: insertedTickets, error: tkErr } = await supabase.from('event_ticket').insert(ticketRows).select('*');
    if (tkErr) {
      // Lỡ tạo vé thất bại thì dọn lại người vừa tạo, tránh mồ côi không có vé
      await supabase.from('participant').delete().in('Participant_code', rows.map(r => r._code));
      throw tkErr;
    }

    return insertedTickets.map(t => {
      const p = insertedPeople.find(x => x.Participant_code === t.Participant_id) || {};
      return {
        ticket_record_id: t.id, Ticket_id: t.Ticket_id, Participant_id: t.Participant_id,
        Status_ticket: t.Status_ticket, Registered_at: t.Registered_at, Checked_in_at: t.Checked_in_at,
        Attendee_type: t.Attendee_type || null, Guest_tier: t.Guest_tier || 'standard', Attend_gala: !!t.Attend_gala, Gala_fee: t.Gala_fee || 0, Paid_at: t.Paid_at || null,
        Invite_status: t.Invite_status || 'todo', Invite_sent_at: t.Invite_sent_at || null,
        Invite_links: Array.isArray(t.Invite_links) ? t.Invite_links : [],
        participant_record_id: p.id || null, Fullname: p.Fullname || null, Alt_name: p.Alt_name || null, Role: p.Role || null,
        Avatar_url: p.Avatar_url || null, Keyword: p.Keyword || null, Company: p.Company || null, Position: p.Position || null,
        Gender: p.Gender || null, Honorific: p.Honorific || null, Phone: p.Phone || null, Email: p.Email || null, Note: p.Note || null
      };
    });
  }

  /**
   * Xếp hàng / bỏ khỏi hàng chờ / gửi lại thiệp mời (quyền ticket.invite). Chưa gửi đi: luồng n8n sau này
   * chỉ lấy các vé 'queued', từng vé một. Server tự quyết vé nào đủ điều kiện (xem classifyInvite).
   * action: 'queue' (todo|error -> queued), 'resend' (done -> queued, chỉ 1 vé mỗi lần), 'unqueue' (queued -> todo).
   * Trả { changed: [{Ticket_id, Invite_status}], skipped: [{Ticket_id, reason}] }.
   */
  async queueInvites(ticketIds, action) {
    const fail = (msg, code = 400) => { const e = new Error(msg); e.status = code; return e; };
    if (!INVITE_ACTIONS[action]) throw fail('Thao tác thiệp mời không hợp lệ');
    const ids = [...new Set((Array.isArray(ticketIds) ? ticketIds : []).map(String).filter(Boolean))];
    if (ids.length === 0) throw fail('Chưa chọn vé nào');
    if (ids.length > 500) throw fail('Mỗi lần tối đa 500 vé');
    if (action === 'resend' && ids.length !== 1) throw fail('Gửi lại chỉ làm từng người một');

    const { data: tickets, error: tErr } = await supabase
      .from('event_ticket')
      .select('Ticket_id, Participant_id, Invite_status')
      .in('Ticket_id', ids);
    if (tErr) throw tErr;

    const codes = [...new Set((tickets || []).map(t => t.Participant_id).filter(Boolean))];
    const emailOf = {};
    if (codes.length > 0) {
      const { data: people, error: pErr } = await supabase.from('participant').select('Participant_code, Email').in('Participant_code', codes);
      if (pErr) throw pErr;
      (people || []).forEach(p => { emailOf[p.Participant_code] = p.Email; });
    }

    const found = new Set((tickets || []).map(t => t.Ticket_id));
    const skipped = ids.filter(i => !found.has(i)).map(i => ({ Ticket_id: i, reason: 'không tìm thấy vé' }));
    const okIds = [];
    for (const t of tickets || []) {
      const r = classifyInvite(action, t.Invite_status, emailOf[t.Participant_id]);
      if (r.ok) okIds.push(t.Ticket_id); else skipped.push({ Ticket_id: t.Ticket_id, reason: r.reason });
    }

    let changed = [];
    if (okIds.length > 0) {
      // Điều kiện trạng thái đặt lại ngay trong lệnh ghi: hai người cùng bấm thì chỉ một bên đổi được
      const { data, error } = await supabase
        .from('event_ticket')
        .update({ Invite_status: INVITE_ACTIONS[action].to })
        .in('Ticket_id', okIds)
        .in('Invite_status', INVITE_ACTIONS[action].from)
        .select('Ticket_id, Invite_status');
      if (error) {
        // 23514 = vi phạm ràng buộc kiểm tra: cơ sở dữ liệu chưa cho phép giá trị 'queued'
        if (error.code === '23514') throw fail('Chưa bật trạng thái "Chờ gửi" trong cơ sở dữ liệu. Hãy chạy file SQL 2026-12-02-thiep-hang-cho.sql trong Supabase.', 500);
        throw error;
      }
      changed = data || [];
      const changedIds = new Set(changed.map(c => c.Ticket_id));
      okIds.filter(i => !changedIds.has(i)).forEach(i => skipped.push({ Ticket_id: i, reason: 'vừa có người khác đổi trạng thái' }));
    }
    return { changed, skipped };
  }

  /**
   * Sửa thông tin vé/Gala và ghi nhận chuyển khoản (quyền ticket.pay).
   * body: { Attendee_type?: 'member'|'guest'|null, Guest_tier?: string, Attend_gala?: boolean, Gala_fee?: number, Paid?: boolean }
   * Paid=true -> Paid_at = now (giữ nguyên nếu đã có), Paid=false -> Paid_at = null.
   * Không đi Gala thì Gala_fee = 0 và Paid_at = null.
   */
  async updateTicketInfo(ticketId, body) {
    const { data: current, error: curErr } = await supabase
      .from('event_ticket')
      .select('Ticket_id, Attendee_type, Guest_tier, Attend_gala, Gala_fee, Paid_at')
      .eq('Ticket_id', ticketId)
      .maybeSingle();
    if (curErr) throw curErr;
    if (!current) {
      const err = new Error('Không tìm thấy vé');
      err.status = 404;
      throw err;
    }

    const patch = {};

    if (body.Attendee_type !== undefined) {
      if (body.Attendee_type !== null && !['member', 'guest'].includes(body.Attendee_type)) {
        const err = new Error('Loại vé không hợp lệ (member | guest)');
        err.status = 400;
        throw err;
      }
      patch.Attendee_type = body.Attendee_type;
    }

    // Hạng khách (standard, vip...): không khóa cứng danh sách, chỉ chuẩn hóa chữ
    if (body.Guest_tier !== undefined) patch.Guest_tier = normalizeTier(body.Guest_tier);

    const attendGala = body.Attend_gala !== undefined ? body.Attend_gala === true : current.Attend_gala;
    if (body.Attend_gala !== undefined) patch.Attend_gala = attendGala;

    if (body.Gala_fee !== undefined) {
      const fee = Number(body.Gala_fee);
      if (!Number.isInteger(fee) || fee < 0 || fee > 99999999) {
        const err = new Error('Số tiền Gala không hợp lệ');
        err.status = 400;
        throw err;
      }
      patch.Gala_fee = fee;
    }

    if (body.Paid !== undefined) {
      patch.Paid_at = body.Paid === true ? (current.Paid_at || new Date().toISOString()) : null;
    }

    if (!attendGala) {
      // Đã thu tiền thì không được bỏ dự Gala ngầm (sẽ xóa mất dấu khoản đã nhận): phải hủy xác nhận thu trước (Paid: false)
      if (current.Paid_at && body.Paid !== false) {
        const err = new Error('Khách đã được xác nhận thu tiền Gala. Hãy hủy xác nhận thu trước khi bỏ dự Gala.');
        err.status = 409;
        throw err;
      }
      patch.Gala_fee = 0;
      patch.Paid_at = null;
    }

    if (Object.keys(patch).length === 0) {
      const err = new Error('Không có thông tin nào để cập nhật');
      err.status = 400;
      throw err;
    }

    const { data, error } = await supabase
      .from('event_ticket')
      .update(patch)
      .eq('Ticket_id', ticketId)
      .select('Ticket_id, Attendee_type, Guest_tier, Attend_gala, Gala_fee, Paid_at')
      .single();
    if (error) throw error;
    return data;
  }

  async updateTicket(ticketId, statusTicket) {
    const checkedInAt = statusTicket === 'checked-in' ? new Date().toISOString() : null;
    const { error: updateErr } = await supabase
      .from('event_ticket')
      .update({ Status_ticket: statusTicket, Checked_in_at: checkedInAt })
      .eq('Ticket_id', ticketId);

    if (updateErr) throw updateErr;

    const { data: ticket } = await supabase.from('event_ticket').select('*').eq('Ticket_id', ticketId).single();
    if (!ticket) return [];

    let p = {}, e = {};
    if (ticket.Participant_id) {
      const { data } = await supabase.from('participant').select('*').eq('Participant_code', ticket.Participant_id).single();
      p = data || {};
    }
    if (ticket.Event_id) {
      const { data } = await supabase.from('event').select('*').eq('Event_id', ticket.Event_id).single();
      e = data || {};
    }

    return [{
      Ticket_id: ticket.Ticket_id,
      Fullname: p.Fullname || null,
      Avatar_url: p.Avatar_url || null,
      Role: resolveRoleDisplay(p.Role),
      Company: p.Company || null,
      Position: p.Position || null,
      Title: e.Title || null,
      Event_background: e.Event_background || null,
      Event_intro_audio: e.Event_intro_audio || null,
      Gender: p.Gender || null, Honorific: p.Honorific || null,
      Attend_gala: ticket.Attend_gala === true,
      Gala_fee: ticket.Gala_fee ?? null,
      Paid_at: ticket.Paid_at || null
    }];
  }

  // ==========================================
  // NHÓM 3: MÀN HÌNH LED (Bảng led_display)
  // ==========================================
  async updateLedScreen(payloadBody) {
    // Luôn đọc sự kiện từ DB theo event_id: logo BTC (ảnh thay thế khi người đến không có ảnh) lấy ở đây cho mọi luồng gọi.
    // Chào nhanh (không qua vé) chỉ gửi tên + event_id nên còn lấy thêm tên sự kiện, ảnh nền, nhạc hiệu.
    let eventLogo = '';
    if (payloadBody.event_id) {
      const { data: ev } = await supabase
        .from('event')
        .select('Title, Event_background, Event_logo, Event_intro_audio')
        .eq('Event_id', payloadBody.event_id)
        .maybeSingle();
      if (ev) {
        eventLogo = ev.Event_logo || '';
        if (payloadBody.Title === undefined) {
          payloadBody = {
            ...payloadBody,
            Title: ev.Title,
            Event_background: ev.Event_background,
            Event_intro_audio: ev.Event_intro_audio
          };
        }
      }
    }

    // Danh xưng tự ghi (xưng hô "Khác") được ưu tiên; không có thì theo Anh/Chị
    const customHonorific = cleanHonorific(payloadBody.Honorific);

    // 1. Chạy helper tạo giọng đọc mp3, truyền thêm thuộc tính giới tính
    const mp3Url = await ttsHelper.generateAndUploadTTS(
      payloadBody.Fullname,
      payloadBody.Gender,
      customHonorific
    );

    let honorific = 'Quý khách';
    if (customHonorific) honorific = customHonorific;
    else if (payloadBody.Gender === 'male') honorific = 'Anh';
    else if (payloadBody.Gender === 'female') honorific = 'Chị';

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
      attend_gala: payloadBody.Attend_gala === true,
      gala_fee: payloadBody.Gala_fee ?? null,
      paid_at: payloadBody.Paid_at || null,
      event_title: payloadBody.Title || '',
      event_background: payloadBody.Event_background || '',
      event_logo: eventLogo,

      intro_url: payloadBody.Event_intro_audio || '',
      sound_welcome: mp3Url || ''
    };

    const { error } = await supabase
      .from('led_display')
      .update({ Payload: displayPayload })
      .eq('id', 1);

    if (error) {
      logger.error('❌ [CMS EVENT DB] Lỗi cập nhật led_display:', error.message);
      throw error;
    }
    return [];
  }

  // Xóa đăng ký (vé) khỏi danh sách. Xóa hẳn, không hoàn tác được.
  // Người đăng ký (participant) chỉ bị xóa theo nếu không còn vé nào ở sự kiện khác.
  async deleteTickets(ticketIds, eventId, adminName) {
    const fail = (msg, code = 400) => { const e = new Error(msg); e.status = code; return e; };
    const ids = [...new Set((Array.isArray(ticketIds) ? ticketIds : []).map(String).filter(Boolean))];
    if (ids.length === 0) throw fail('Chưa chọn đăng ký nào');
    if (ids.length > 200) throw fail('Mỗi lần xóa tối đa 200 đăng ký');
    if (!eventId) throw fail('Thiếu mã sự kiện');

    // Chỉ xóa vé thuộc đúng sự kiện đang mở, tránh gửi nhầm mã vé của sự kiện khác
    const { data: tickets, error: tErr } = await supabase
      .from('event_ticket')
      .select('Ticket_id, Participant_id')
      .eq('Event_id', eventId)
      .in('Ticket_id', ids);
    if (tErr) throw tErr;
    if (!tickets || tickets.length === 0) return { deleted: [], skipped: ids };

    const okIds = tickets.map(t => t.Ticket_id);
    const { data: removed, error: dErr } = await supabase
      .from('event_ticket')
      .delete()
      .eq('Event_id', eventId)
      .in('Ticket_id', okIds)
      .select('Ticket_id');
    if (dErr) throw dErr;
    const deleted = (removed || []).map(r => r.Ticket_id);

    // Dọn người đăng ký mồ côi (không còn vé nào)
    const codes = [...new Set(tickets.filter(t => deleted.includes(t.Ticket_id)).map(t => t.Participant_id).filter(Boolean))];
    if (codes.length > 0) {
      const { data: still, error: sErr } = await supabase.from('event_ticket').select('Participant_id').in('Participant_id', codes);
      if (sErr) throw sErr;
      const keep = new Set((still || []).map(r => r.Participant_id));
      const orphan = codes.filter(c => !keep.has(c));
      if (orphan.length > 0) {
        const { error: pErr } = await supabase.from('participant').delete().in('Participant_code', orphan);
        if (pErr) logger.error('❌ [CMS EVENT DB] Xóa người đăng ký mồ côi lỗi:', pErr.message);
      }
    }

    logger.warn(`🗑️ [CMS EVENT] ${adminName || 'admin'} đã xóa ${deleted.length} đăng ký của sự kiện ${eventId}: ${deleted.join(', ')}`);
    return { deleted, skipped: ids.filter(i => !deleted.includes(i)) };
  }
}

module.exports = new EventCmsService();
