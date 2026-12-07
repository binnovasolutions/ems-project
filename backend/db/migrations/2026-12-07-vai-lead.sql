-- Vai trung gian "lead" = Trưởng ban (2026-12-07): cao hơn staff (Ban vận hành), thấp hơn admin.
--   = toàn bộ quyền của staff + media.manage (vào Thư viện Media, tải ảnh lên, xóa ảnh).
--   KHÔNG có event.edit (không tạo/sửa sự kiện), KHÔNG có ticket.delete, KHÔNG có '*' (không quản trị tài khoản/vai).
-- Chạy MỘT LẦN trong Supabase SQL Editor; chạy lại cũng không hại.
-- Giao vai cho một tài khoản:  update public.admin set "Role" = 'lead' where "Username" = '<tên đăng nhập>';
-- Đổi lại:                     update public.admin set "Role" = 'staff' where "Username" = '<tên đăng nhập>';
-- Người đó phải ĐĂNG NHẬP LẠI để quyền mới có hiệu lực.

insert into public.role ("Role_id", "Name", "Permissions")
select 'lead', 'Trưởng ban', array['event.view']
 where not exists (select 1 from public.role where "Role_id" = 'lead');

update public.role
   set "Name" = 'Trưởng ban',
       "Permissions" = array['event.view','ticket.view','ticket.add','ticket.edit','ticket.pay','ticket.checkin','ticket.invite','led.use','media.manage']
 where "Role_id" = 'lead';
