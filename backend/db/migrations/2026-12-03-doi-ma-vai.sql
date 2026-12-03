-- Đổi mã vai (2026-12-03): chỉ còn 3 vai, mã ngắn, không lẫn Anh/Việt:
--   admin = Quản trị viên (toàn quyền '*')
--   staff = Ban vận hành (trước đây là mã 'ban-van-hanh')
--   volunteer = Cộng tác viên check-in (trước đây là mã 'staff')
-- ĐÃ CHẠY trên Supabase của IC 2027 ngày 2026-12-03. File này chỉ để dựng lại ở project khác.
-- Chạy MỘT LẦN, theo đúng thứ tự (đừng chạy lại 2026-12-02-ban-van-hanh.sql sau file này: nó tạo lại vai 'ban-van-hanh').

insert into public.role ("Role_id", "Name", "Permissions")
select 'volunteer', 'Cộng tác viên check-in', array['event.view','ticket.view','ticket.checkin','ticket.add','led.use']
 where not exists (select 1 from public.role where "Role_id" = 'volunteer');

update public.admin set "Role" = 'volunteer' where "Role" = 'staff';

update public.role
   set "Name" = 'Ban vận hành',
       "Permissions" = array['event.view','ticket.view','ticket.add','ticket.edit','ticket.pay','ticket.checkin','ticket.invite','led.use']
 where "Role_id" = 'staff';

-- Chỉ xóa khi không còn tài khoản nào dùng vai cũ (khóa ngoại sẽ chặn nếu còn)
update public.admin set "Role" = 'staff' where "Role" = 'ban-van-hanh';
delete from public.role where "Role_id" = 'ban-van-hanh';
