// scripts/smoke-test.js
// Test nhanh: tạo participant + event + ticket test, chạy qua đúng service code
// (event.cms.service.js) để verify schema + join + trigger, rồi dọn sạch data test.
require('dotenv').config();
const supabase = require('../src/database/supabaseClient');
const eventService = require('../src/modules/cms/event/event.cms.service');

const log = (label, data) => console.log(`\n--- ${label} ---\n`, JSON.stringify(data, null, 2));

async function main() {
  let eventSystemId, eventCode, ticketId;
  const participantCode = `TESTP_${Date.now()}`;

  try {
    // 1. Insert participant test (chưa có service riêng - Phase 8 - insert thẳng)
    const { data: participant, error: pErr } = await supabase
      .from('participant')
      .insert([{
        Participant_code: participantCode,
        Fullname: 'Nguyễn Văn Test',
        Alt_name: 'Test Nguyen',
        Phone: '0900000000',
        Email: 'test@example.com',
        Avatar_url: null,
        Gender: 'male',
        Role: 'Đại biểu',
        Company: 'Công ty Test',
        Position: 'Trưởng phòng',
        Keyword: ['test', 'smoke'],
        Note: 'Ghi chú test'
      }])
      .select('*')
      .single();
    if (pErr) throw new Error(`Insert participant lỗi: ${pErr.message}`);
    log('1. Insert participant OK', participant);

    // 2. Tạo event qua đúng eventService.create() (test luôn trigger sinh Event_id)
    const created = await eventService.create({
      Title: 'Sự kiện Test Smoke',
      Description: 'Mô tả ngắn test',
      Content: 'Nội dung chi tiết test',
      Img_url: 'https://example.com/banner.jpg',
      Event_background: null,
      Event_intro_audio: null,
      Target_audience: 'Nội bộ',
      Priority: 1,
      Start_time: new Date().toISOString(),
      End_time: new Date(Date.now() + 3600000).toISOString(),
      Deadline_time: null,
      Status_event: 'open',
      Doc_private: null,
      Enable_doc: false,
      Event_feedback: null,
      Event_active: 'active'
    });
    eventSystemId = created[0].id;
    log('2. eventService.create() OK (chỉ trả id)', created);

    // 3. getDetail để lấy Event_id do trigger tự sinh
    const detail = await eventService.getDetail(eventSystemId);
    eventCode = detail[0].Event_id;
    log('3. eventService.getDetail() OK - Event_id do trigger sinh', detail);
    if (!eventCode) throw new Error('Trigger KHÔNG sinh Event_id - cần kiểm tra lại trigger trg_event_generate_code');

    // 4. getList — event vừa tạo phải xuất hiện
    const list = await eventService.getList(1, 50, 'active');
    const foundInList = list.some(e => e.Event_id === eventCode);
    log('4. eventService.getList() OK', { total: list.length, foundNewEvent: foundInList });

    // 5. Insert ticket nối participant <-> event (Phase 8 chưa có service, insert thẳng)
    ticketId = `${eventCode}-${participantCode}`;
    const { error: tErr } = await supabase
      .from('event_ticket')
      .insert([{
        Ticket_id: ticketId,
        Event_id: eventCode,
        Participant_id: participantCode,
        Status_ticket: 'registered'
      }]);
    if (tErr) throw new Error(`Insert ticket lỗi: ${tErr.message}`);
    log('5. Insert ticket OK', { ticketId });

    // 6. getTicketList — verify JOIN participant hoạt động đúng field mới
    const ticketList = await eventService.getTicketList(eventCode);
    log('6. eventService.getTicketList() OK', ticketList);
    const joined = ticketList.find(t => t.Ticket_id === ticketId);
    if (!joined) throw new Error('Không tìm thấy ticket vừa tạo trong getTicketList()');
    if (joined.Fullname !== 'Nguyễn Văn Test') throw new Error('JOIN participant SAI - Fullname không khớp');
    console.log('\n✅ JOIN participant đúng field: Fullname =', joined.Fullname, '| Company =', joined.Company);

    // 7. updateTicket — check-in thử, verify Checked_in_at + trả về đúng info hiển thị LED
    const checkinResult = await eventService.updateTicket(ticketId, 'checked-in');
    log('7. eventService.updateTicket() check-in OK', checkinResult);
    if (checkinResult[0].Fullname !== 'Nguyễn Văn Test') throw new Error('updateTicket() trả sai Fullname');

    // 8. verify lại getTicketList thấy Status_ticket + Checked_in_at đã cập nhật
    const ticketListAfter = await eventService.getTicketList(eventCode);
    const joinedAfter = ticketListAfter.find(t => t.Ticket_id === ticketId);
    log('8. getTicketList() sau check-in', joinedAfter);
    if (joinedAfter.Status_ticket !== 'checked-in' || !joinedAfter.Checked_in_at) {
      throw new Error('Check-in KHÔNG được ghi nhận đúng (Status_ticket/Checked_in_at)');
    }

    console.log('\n🎉 TẤT CẢ BƯỚC ĐỀU PASS.');

  } catch (err) {
    console.error('\n❌ SMOKE TEST THẤT BẠI:', err.message);
    process.exitCode = 1;
  } finally {
    // DỌN DẸP: xóa sạch data test, không để lại rác trong DB
    console.log('\n--- Dọn dẹp data test ---');
    if (ticketId) await supabase.from('event_ticket').delete().eq('Ticket_id', ticketId);
    if (eventSystemId) await supabase.from('event').delete().eq('id', eventSystemId);
    await supabase.from('participant').delete().eq('Participant_code', participantCode);
    console.log('Đã xóa participant/event/ticket test.');
  }
}

main();
