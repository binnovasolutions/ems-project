-- Vai "Ban vận hành" cho IC 2027: chạy MỘT LẦN trong Supabase (project check-in) -> SQL Editor.
-- Chạy lại nhiều lần vẫn an toàn (ghi đè quyền của đúng vai này, không đụng vai admin/staff).
--
-- Ban vận hành làm được mọi việc trừ tạo/sửa sự kiện (event.edit) và quản lý media (media.manage):
--   xem + thêm + sửa thông tin + thu tiền Gala + check-in + màn hình LED.
-- Quyền ticket.invite (đưa thiệp vào hàng chờ gửi) đã có; quyền xuất file sẽ thêm cùng chức năng đó.

-- Cột "Role" của bảng admin từng có ràng buộc chỉ cho 'admin' | 'staff'; bỏ nó để dùng được vai mới
-- (khóa ngoại tới bảng role vẫn còn, nên chỉ nhận vai có trong bảng role).
alter table public.admin drop constraint if exists "admin_Role_check";

insert into public.role ("Role_id", "Name", "Permissions")
select 'ban-van-hanh', 'Ban vận hành',
       array['event.view','ticket.view','ticket.add','ticket.edit','ticket.pay','ticket.checkin','ticket.invite','led.use']
 where not exists (select 1 from public.role where "Role_id" = 'ban-van-hanh');

update public.role
   set "Name" = 'Ban vận hành',
       "Permissions" = array['event.view','ticket.view','ticket.add','ticket.edit','ticket.pay','ticket.checkin','ticket.invite','led.use']
 where "Role_id" = 'ban-van-hanh';

-- Tạo tài khoản cho từng người (MỖI NGƯỜI MỘT TÀI KHOẢN: đăng nhập nơi khác sẽ đá phiên cũ).
-- Mật khẩu hiện còn lưu dạng chữ thường, nên CHƯA giao cho người ngoài trước khi vá việc này. Ví dụ:
-- insert into public.admin ("Username", "Password", "Fullname", "Role")
-- values ('ten-dang-nhap', 'mat-khau-rieng', 'Họ và tên', 'ban-van-hanh');
