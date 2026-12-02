# binh-event — frontend

Trang admin quản lý sự kiện / đăng ký / check-in / màn hình LED. React + Vite + Tailwind.

## Chạy dev

```bash
cp .env.example .env   # điền VITE_API_BASE_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

## Deploy lên Vercel

- Import repo, đặt **Root Directory = `frontend`**, framework Vite (build `npm run build`, output `dist`). `vercel.json` đã có rewrite để React Router chạy đúng khi tải lại trang.
- Vào Settings → Environment Variables, khai báo các biến `VITE_*` giống `.env.example` (đặc biệt `VITE_API_BASE_URL` trỏ tới subdomain backend dạng `https://…/api/v1`). Đổi biến xong phải Redeploy.
- Backend đang bật CORS cho mọi origin nên domain Vercel gọi được ngay; nếu sau này siết CORS thì thêm domain Vercel vào danh sách cho phép.
- Không đưa file `.env` lên git (đã nằm trong `.gitignore`).

Xem kế hoạch tổng thể + trạng thái tách module tại `../../KE-HOACH-CAI-TAO.md` (thư mục gốc project cũ) hoặc bản sao trong repo này nếu đã copy sang.
