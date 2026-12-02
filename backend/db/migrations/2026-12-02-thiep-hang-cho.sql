-- Trạng thái thiệp "Chờ gửi" (queued): chạy MỘT LẦN trong Supabase (project check-in) -> SQL Editor.
-- Chạy lại nhiều lần vẫn an toàn. Không đụng dữ liệu đang có (mọi vé hiện tại giữ nguyên trạng thái).
--
-- Nhãn hiển thị: todo = Chưa gửi | queued = Chờ gửi | doing = Đang gửi | done = Đã gửi | error = Gửi lỗi | pending = Tạm giữ.
-- Luồng gửi thiệp (n8n) sau này chỉ lấy các vé 'queued'.

-- 1. Cho phép giá trị 'queued': gỡ mọi ràng buộc kiểm tra cũ trên cột Invite_status (bất kể tên) rồi tạo lại.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.event_ticket'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%Invite_status%'
  loop
    execute format('alter table public.event_ticket drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.event_ticket
  add constraint "event_ticket_Invite_status_check"
  check ("Invite_status" in ('todo','queued','doing','done','error','pending'));

-- 2. Thêm quyền ticket.invite (đưa thiệp vào hàng chờ) cho vai Ban vận hành, nếu vai này đã có.
update public.role
   set "Permissions" = (select array_agg(distinct p) from unnest("Permissions" || array['ticket.invite']) as p)
 where "Role_id" = 'ban-van-hanh';
