-- Danh xưng tự ghi (2026-12-07): khi Xưng hô = "Khác" (Gender trống), Ban tổ chức ghi thêm danh xưng tùy ý
-- (Senator, TS., Ông, Bà...) hoặc để trống. Hiện trên màn hình LED và được đọc ra ở lời chào ("Chào mừng Senator A ...").
-- Cột Gender giữ nguyên (chỉ male / female) nên trang landing và các luồng cũ không bị ảnh hưởng.
-- Giới hạn 20 ký tự ngay ở DB. Chạy MỘT LẦN trong Supabase SQL Editor; chạy lại cũng không hại.

alter table public.participant
  add column if not exists "Honorific" text;

alter table public.participant
  drop constraint if exists "participant_Honorific_len";
alter table public.participant
  add constraint "participant_Honorific_len" check ("Honorific" is null or char_length("Honorific") <= 20);
