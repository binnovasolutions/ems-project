-- ============================================================
-- binh-event — schema khởi tạo (Supabase project MỚI)
-- Chạy trong Supabase SQL Editor, theo đúng thứ tự từ trên xuống.
--
-- Lưu ý: cột đặt tên PascalCase có dấu ngoặc kép để khớp Y HỆT tên field
-- backend đang gọi (event.cms.service.js, media.cms.service.js,
-- auth.cms.service.js, admin.auth.middleware.js) — không đổi tên field
-- trong code, chỉ tạo bảng đúng theo quy ước đã dùng sẵn.
--
-- ⚠️ Mật khẩu admin đang so sánh plaintext (kế thừa hệ thống cũ) — vá bcrypt sau, chưa vá ở bản này.
-- ============================================================

-- 1. NGƯỜI THAM DỰ (thay yba_member + yba_guest, gộp làm 1 danh sách)
create table participant (
  id                uuid primary key default gen_random_uuid(),
  "Participant_code" text unique not null,   -- dùng ghép Ticket_id
  "Fullname"        text not null,
  "Alt_name"        text,
  "Phone"           text,
  "Email"           text,
  "Avatar_url"      text,
  "Gender"          text check ("Gender" in ('male','female')),
  "Role"            text,                    -- "Hội viên", "Khách mời", "Đại biểu"...
  "Company"         text,
  "Position"        text,
  "Keyword"         text[] default '{}',
  "Note"            text,
  "Created_at"      timestamptz default now()
);
create index idx_participant_code on participant("Participant_code");
create index idx_participant_fullname on participant using gin (to_tsvector('simple', "Fullname"));

-- 2. SỰ KIỆN
create table event (
  id                  uuid primary key default gen_random_uuid(),
  "Event_id"          text unique not null,   -- mã hiển thị, dùng trong QR/URL
  "Title"             text not null,
  "Description"       text,
  "Content"           text,
  "Img_url"           text,
  "Event_background"  text,
  "Event_logo"        text,   -- logo BTC: ảnh thay thế trên màn LED khi người đến không có ảnh
  "Event_intro_audio" text,
  "Target_audience"   text,
  "Priority"          int default 1,
  "Start_time"        timestamptz,
  "End_time"          timestamptz,
  "Deadline_time"     timestamptz,
  "Status_event"      text default 'open' check ("Status_event" in ('open','check-in','lock','close')),
  "Doc_private"       text,
  "Enable_doc"        boolean default false,
  "Event_feedback"    text,
  "Event_active"      text default 'active' check ("Event_active" in ('active','inactive')),
  "Created_at"        timestamptz default now(),
  "Last_update"       timestamptz default now()
);
create index idx_event_active on event("Event_active", "Priority" desc, "Start_time" desc);

-- tự động cập nhật Last_update khi sửa
create or replace function set_last_update()
returns trigger as $$
begin
  new."Last_update" = now();
  return new;
end;
$$ language plpgsql;

create trigger trg_event_last_update
before update on event
for each row execute function set_last_update();

-- Tự sinh "Event_id" (mã hiển thị EVT0001, EVT0002...) khi tạo sự kiện mới nếu chưa có,
-- vì event.cms.service.js::create() không tự set field này (frontend cũng không gửi lên).
create sequence event_code_seq start 1;

create or replace function generate_event_code()
returns trigger as $$
begin
  if new."Event_id" is null then
    new."Event_id" := 'EVT' || lpad(nextval('event_code_seq')::text, 4, '0');
  end if;
  return new;
end;
$$ language plpgsql;

create trigger trg_event_generate_code
before insert on event
for each row execute function generate_event_code();

-- 3. VÉ / ĐĂNG KÝ (nối event <-> participant)
create table event_ticket (
  id               uuid primary key default gen_random_uuid(),
  "Ticket_id"       text unique not null,     -- {Event_id}-{Participant_code}
  "Event_id"        text not null references event("Event_id") on delete cascade,
  "Participant_id"  text not null references participant("Participant_code") on delete cascade,
  "Status_ticket"   text default 'registered' check ("Status_ticket" in ('registered','checked-in','lock')),
  "Registered_at"   timestamptz default now(),
  "Checked_in_at"   timestamptz,
  unique ("Event_id", "Participant_id")
);
create index idx_ticket_event on event_ticket("Event_id");

-- 4. MÀN HÌNH LED (1 dòng duy nhất, cập nhật realtime)
-- Đọc qua anon key ở frontend (EventLedScreen.jsx) — payload chỉ chứa tên/chức vụ/công ty
-- hiển thị công khai trên màn LED, không có gì nhạy cảm.
create table led_display (
  id        smallint primary key,
  "Payload" jsonb default '{}'::jsonb
);
insert into led_display (id, "Payload") values (1, '{}'::jsonb);

-- BẮT BUỘC: bật Realtime cho bảng này (Database > Replication trong Supabase Dashboard,
-- hoặc chạy lệnh dưới nếu publication supabase_realtime đã tồn tại):
alter publication supabase_realtime add table led_display;

-- BẮT BUỘC: Supabase Realtime hiện xác thực quyền đọc qua RLS ngay cả với role anon —
-- tắt RLS KHÔNG làm postgres_changes phát tới client bằng anon key (đã tự kiểm chứng bằng
-- test-realtime.js: publication bật nhưng RLS tắt thì client anon không nhận được event nào).
-- Phải bật RLS + thêm policy đọc công khai thì Realtime mới phát tới đúng đối tượng:
alter table led_display enable row level security;
create policy "Allow public read access"
  on led_display
  for select
  using (true);

-- 5. THƯ VIỆN MEDIA (ảnh banner/background, nhạc hiệu upload lên R2)
create table media (
  id           uuid primary key default gen_random_uuid(),
  "File_name"  text,
  "File_key"   text,
  "File_url"   text,
  "Folder"     text default 'other',
  "Created_at" timestamptz default now()
);
create index idx_media_folder on media("Folder", "Created_at" desc);

-- 6. TÀI KHOẢN QUẢN TRỊ (admin / staff)
create table admin (
  id             uuid primary key default gen_random_uuid(),
  "Username"     text unique not null,
  "Password"     text not null,    -- ⚠️ đang so sánh plaintext (kế thừa hệ thống cũ) — chưa vá ở bản này
  "Fullname"     text,
  "Role"         text default 'staff' check ("Role" in ('admin','staff')),
  "Token"        text,
  "Device_infor" text,
  "Created_at"   timestamptz default now()
);

-- Seed 1 tài khoản admin để đăng nhập lần đầu (đổi mật khẩu ngay sau khi login được)
insert into admin ("Username", "Password", "Fullname", "Role")
values ('admin', 'CHANGE_ME_NGAY', 'Quản trị viên', 'admin');
