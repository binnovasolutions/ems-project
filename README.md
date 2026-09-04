# binh-event

Ứng dụng quản lý **danh sách đăng ký sự kiện, check-in (quét QR + thủ công), và màn hình LED chào mừng**.
Tách ra từ module Sự kiện của YBA Khánh Hòa mini-app — không còn phụ thuộc Zalo Mini App.

Xem đầy đủ bối cảnh, quyết định thiết kế, và checklist tiến độ tại **[KE-HOACH-CAI-TAO.md](./KE-HOACH-CAI-TAO.md)**.

## Cấu trúc

```
binh-event/
├── backend/     Express + Supabase + Cloudflare R2 + Viettel TTS
└── frontend/    React + Vite — admin: Sự kiện / Check-in / LED / Media
```

## Chạy local

```bash
# Backend
cd backend
cp .env.example .env   # điền SUPABASE_URL, SUPABASE_KEY, R2_*, VIETTEL_AI_ACCESS_KEY
npm install
npm run dev             # http://localhost:3080

# Frontend
cd frontend
cp .env.example .env   # điền VITE_API_BASE_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

## Trạng thái

Đã xong (Phase 0–5 trong kế hoạch): cắt gọt code, gộp route, bỏ cơ chế guest/member,
đổi tên `yba_*`→`binh_*`, phân quyền admin/staff, branding gọn.

Còn thiếu trước khi chạy thật: **tạo bảng DB** (`binh_event`, `binh_event_ticket`,
`binh_led_display`, `binh_participant`, `binh_media`, `binh_admin`), bật Realtime cho
`binh_led_display`, seed dữ liệu test — xem mục 6–7 trong kế hoạch.
