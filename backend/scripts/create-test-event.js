require('dotenv').config();
const eventService = require('../src/modules/cms/event/event.cms.service');

(async () => {
  try {
    const result = await eventService.create({
      Title: 'Sự kiện thử nghiệm EMS',
      Description: 'Sự kiện dùng để test luồng tạo event, upload media, check-in.',
      Content: '<p>Nội dung chi tiết sự kiện thử nghiệm.</p>',
      Img_url: 'https://media.ybakhanhhoa.io.vn/uploads/Project_Binh/event/event_04092026213915880_banner.jpg',
      Event_background: 'https://media.ybakhanhhoa.io.vn/uploads/Project_Binh/event/event_04092026213922379_check-in.jpg',
      Event_intro_audio: 'https://media.ybakhanhhoa.io.vn/uploads/Project_Binh/audio/audio_04092026214714293_audio_09072026102058191_audio_welcome.mp3',
      Target_audience: 'Hội viên YBA Khánh Hòa',
      Priority: 1,
      Start_time: new Date().toISOString(),
      End_time: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      Deadline_time: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      Status_event: 'open',
      Doc_private: false,
      Enable_doc: true,
      Event_feedback: null,
      Event_active: 'active'
    });

    console.log('CREATE RESULT:', JSON.stringify(result, null, 2));

    const id = result[0].id;
    const detail = await eventService.getDetail(id);
    console.log('DETAIL:', JSON.stringify(detail, null, 2));
  } catch (err) {
    console.error('ERROR:', err);
    process.exit(1);
  }
})();
