require('dotenv').config();
const svc = require('../src/modules/cms/event/event.cms.service');
const supabase = require('../src/database/supabaseClient');

const EVENT_ID = 'EVT0003';
const TICKET_ID = `${EVENT_ID}-P0003`; // Lê Hoàng Cường, đang 'registered'

(async () => {
  try {
    // Bước 1: y hệt handleToggleClick -> executeToggleAPI (check-in)
    const ticketResult = await svc.updateTicket(TICKET_ID, 'checked-in');
    console.log('--- 1. updateTicket() trả về (guestData dùng cho modal + LED) ---');
    console.log(JSON.stringify(ticketResult, null, 2));

    const guestData = ticketResult[0];

    // Bước 2: y hệt handleWelcomeLedFromModal -> payload = {...guestData, event_id: eventId}
    const payload = { ...guestData, event_id: EVENT_ID, gate: '' };
    console.log('--- 2. Payload gửi cho updateLedScreen (giống hệt frontend build) ---');
    console.log(JSON.stringify(payload, null, 2));

    await svc.updateLedScreen(payload);

    // Bước 3: đọc lại bảng led_display xem backend thực sự ghi gì
    const { data: ledRow, error } = await supabase
      .from('led_display')
      .select('*')
      .eq('id', 1)
      .single();
    if (error) throw error;

    console.log('--- 3. Row led_display SAU updateLedScreen ---');
    console.log(JSON.stringify(ledRow, null, 2));

    // Trả ticket về lại 'registered' để không làm bẩn dữ liệu test
    await svc.updateTicket(TICKET_ID, 'registered');
    console.log('--- Đã trả P0003 về registered để không ảnh hưởng dữ liệu thật ---');
  } catch (err) {
    console.error('ERROR:', err);
    process.exit(1);
  }
})();
