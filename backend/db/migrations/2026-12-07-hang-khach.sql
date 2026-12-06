-- Hạng khách theo vé (2026-12-07): phân biệt khách thường / VIP... ở cấp VÉ (cùng chỗ với Attendee_type, Attend_gala).
-- Cố ý KHÔNG có CHECK giới hạn giá trị: danh sách hạng do giao diện (FE) quy định, thêm hạng mới không phải sửa DB.
-- Backend chỉ chuẩn hóa chữ (thường, không dấu, a-z 0-9 _ -, tối đa 30 ký tự); rỗng thì về 'standard'.
-- Vé cũ tự nhận 'standard'. Chạy MỘT LẦN trong Supabase SQL Editor; chạy lại cũng không hại (if not exists).

alter table public.event_ticket
  add column if not exists "Guest_tier" text not null default 'standard';
