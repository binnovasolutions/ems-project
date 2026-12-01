require('dotenv').config();
const supabase = require('../src/database/supabaseClient');

const EVENT_ID = 'EVT0003'; // đổi lại nếu muốn seed cho event khác

// Chưa có avatar thật nào upload lên R2 (thư mục avatar để dành cho ảnh khách thật sau này).
// Dùng placeholder theo tên qua ui-avatars.com — đây cũng chính là fallback avatar
// đang dùng trong EventLedScreen.jsx nên hiển thị nhất quán khi test.
const avatarFor = (name, bg) =>
  `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=${bg}&color=ffffff&size=256`;

const participants = [
  {
    Participant_code: 'P0001', Fullname: 'Nguyễn Văn An', Alt_name: 'Andy',
    Phone: '0901234501', Email: 'an.nguyen@example.com',
    Gender: 'male', Role: 'Hội viên', Company: 'Cty TNHH Khánh Hòa Group', Position: 'Giám đốc',
    Keyword: ['VIP', 'hoi-vien'], Note: 'Ngồi bàn VIP số 1'
  },
  {
    Participant_code: 'P0002', Fullname: 'Trần Thị Bích', Alt_name: null,
    Phone: '0901234502', Email: 'bich.tran@example.com',
    Gender: 'female', Role: 'Hội viên', Company: 'Cty CP Xây dựng Nha Trang', Position: 'Kế toán trưởng',
    Keyword: ['hoi-vien'], Note: null
  },
  {
    Participant_code: 'P0003', Fullname: 'Lê Hoàng Cường', Alt_name: 'Ken Le',
    Phone: '0901234503', Email: 'cuong.le@example.com',
    Gender: 'male', Role: 'Khách mời', Company: 'Sở KH&ĐT Khánh Hòa', Position: 'Chuyên viên',
    Keyword: ['khach-moi', 'co-quan-nha-nuoc'], Note: 'Cần bố trí xe đưa đón'
  },
  {
    Participant_code: 'P0004', Fullname: 'Phạm Thị Dung', Alt_name: null,
    Phone: '0901234504', Email: 'dung.pham@example.com',
    Gender: 'female', Role: 'Đại biểu', Company: 'Hiệp hội Du lịch Nha Trang', Position: 'Phó chủ tịch',
    Keyword: ['dai-bieu'], Note: null
  },
  {
    Participant_code: 'P0005', Fullname: 'Hoàng Minh Đức', Alt_name: 'Duke',
    Phone: '0901234505', Email: 'duc.hoang@example.com',
    Gender: 'male', Role: 'Hội viên', Company: 'Cty CP Thủy sản Cam Ranh', Position: 'Tổng giám đốc',
    Keyword: ['VIP', 'hoi-vien'], Note: 'Phát biểu khai mạc'
  },
  {
    Participant_code: 'P0006', Fullname: 'Võ Thị Kim Em', Alt_name: null,
    Phone: '0901234506', Email: 'em.vo@example.com',
    Gender: 'female', Role: 'Hội viên', Company: 'Cty TNHH Yến sào Khánh Hòa', Position: 'Trưởng phòng Marketing',
    Keyword: ['hoi-vien'], Note: null
  },
  {
    Participant_code: 'P0007', Fullname: 'Đặng Văn Phúc', Alt_name: 'Phuc Dang',
    Phone: '0901234507', Email: 'phuc.dang@example.com',
    Gender: 'male', Role: 'Khách mời', Company: 'Báo Khánh Hòa', Position: 'Phóng viên',
    Keyword: ['bao-chi', 'khach-moi'], Note: 'Tác nghiệp toàn bộ chương trình'
  },
  {
    Participant_code: 'P0008', Fullname: 'Bùi Thị Giang', Alt_name: null,
    Phone: '0901234508', Email: 'giang.bui@example.com',
    Gender: 'female', Role: 'Hội viên', Company: 'Cty CP Du lịch Vinpearl', Position: 'Trưởng phòng Nhân sự',
    Keyword: ['hoi-vien'], Note: null
  },
  {
    Participant_code: 'P0009', Fullname: 'Ngô Quốc Huy', Alt_name: 'Henry Ngo',
    Phone: '0901234509', Email: 'huy.ngo@example.com',
    Gender: 'male', Role: 'Đại biểu', Company: 'Liên đoàn Thương mại & Công nghiệp VN - CN Khánh Hòa', Position: 'Đại diện',
    Keyword: ['dai-bieu', 'VIP'], Note: 'Trao kỷ niệm chương'
  },
  {
    Participant_code: 'P0010', Fullname: 'Lý Thị Kim Yến', Alt_name: null,
    Phone: '0901234510', Email: 'yen.ly@example.com',
    Gender: 'female', Role: 'Hội viên', Company: 'Cty TNHH Yến Nest Khánh Hòa', Position: 'Chủ tịch HĐQT',
    Keyword: ['hoi-vien', 'VIP'], Note: null
  }
];

(async () => {
  try {
    // 1. Xoá participant/ticket trùng code (idempotent — chạy lại không lỗi)
    const codes = participants.map(p => p.Participant_code);
    await supabase.from('event_ticket').delete().eq('Event_id', EVENT_ID).in('Participant_id', codes);
    await supabase.from('participant').delete().in('Participant_code', codes);

    // 2. Insert participant
    const { data: insertedParticipants, error: pErr } = await supabase
      .from('participant')
      .insert(participants.map(p => ({
        Participant_code: p.Participant_code,
        Fullname: p.Fullname,
        Alt_name: p.Alt_name,
        Phone: p.Phone,
        Email: p.Email,
        Avatar_url: avatarFor(p.Fullname, '1e3a8a'),
        Gender: p.Gender,
        Role: p.Role,
        Company: p.Company,
        Position: p.Position,
        Keyword: p.Keyword,
        Note: p.Note
      })))
      .select('Participant_code, Fullname');

    if (pErr) throw pErr;
    console.log(`Đã tạo ${insertedParticipants.length} participant.`);

    // 3. Insert ticket (đăng ký tham dự event)
    const tickets = participants.map(p => ({
      Ticket_id: `${EVENT_ID}-${p.Participant_code}`,
      Event_id: EVENT_ID,
      Participant_id: p.Participant_code,
      Status_ticket: 'registered'
    }));

    const { data: insertedTickets, error: tErr } = await supabase
      .from('event_ticket')
      .insert(tickets)
      .select('Ticket_id, Event_id, Participant_id, Status_ticket');

    if (tErr) throw tErr;
    console.log(`Đã tạo ${insertedTickets.length} ticket cho event ${EVENT_ID}.`);
    console.log(JSON.stringify(insertedTickets, null, 2));
  } catch (err) {
    console.error('ERROR:', err);
    process.exit(1);
  }
})();
