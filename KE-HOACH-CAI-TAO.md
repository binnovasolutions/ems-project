# Kế hoạch cải tạo: YBA mini-app → "binh" Event Check-in System

> Mục tiêu: tách module Sự kiện thành 1 ứng dụng độc lập quản lý **danh sách đăng ký + check-in + màn hình LED chào mừng**.
> Bỏ hết Zalo Mini App và các module không liên quan. Đổi toàn bộ tiền tố `yba` → `binh`.
> **Hoãn lại:** luồng nạp danh sách đăng ký (tạm insert tay), landing page theo sự kiện.

---

## 0. Quyết định đã chốt

| Vấn đề | Chốt |
|---|---|
| Cấu trúc | **Monorepo `binh-event/`** chứa `backend/` + `frontend/` |
| Bảng người tham dự | **Bảng mới `binh_participant`** (gọn, chỉ field cần) |
| Supabase | **Project Supabase mới hoàn toàn** (cô lập với app đang chạy) |
| Phân quyền | **2 role: `admin` / `staff`** (admin = full; staff = chỉ check-in) |
| R2 bucket | Tạm dùng bucket cũ + prefix `binh/`, đổi bucket riêng sau |

---

## 1. Kiến trúc đích

```
binh-event/
├── backend/        Express + Supabase + Cloudflare R2 + Viettel TTS
│                   1 nhánh route (bỏ tách /app /cms)
└── frontend/       React + Vite — admin: Sự kiện / Check-in / LED / Media / Tài khoản
```

Bỏ hoàn toàn: `yba-khanhhoa` (Zalo Mini App).

---

## 2. Bảng đổi tên (áp dụng xuyên suốt)

| Loại | Cũ | Mới |
|---|---|---|
| Tiền tố code / log / comment | `yba`, `YBA`, `ybakhanhhoa` | `binh`, `BINH` |
| Repo | `yba-backend` + `yba-cms` | monorepo `binh-event/` (`backend/` + `frontend/`) |
| Bảng sự kiện | `yba_event` | `binh_event` |
| Bảng vé/đăng ký | `yba_event_ticket` | `binh_event_ticket` |
| Bảng LED realtime | `yba_led_display` | `binh_led_display` |
| Bảng người tham dự | `yba_member` + `yba_guest` | `binh_participant` (bảng mới, gọn) |
| View danh sách người tham dự | `view_member_list` | `binh_participant_view` *(hoặc query thẳng)* |
| Bảng media | `yba_media` | `binh_media` |
| Bảng tài khoản admin | `cms_auth` | `binh_admin` |
| Bảng phụ (chức vụ/đơn vị) — *tùy giữ* | `yba_company`, `yba_member_company` | `binh_company`, `binh_participant_company` |
| localStorage keys | `token`, `role`, `fullname` | `binh_token`, `binh_role`, `binh_fullname` |
| Supabase Realtime channel | `led-screen-${id}` | `binh-led-${id}` |
| R2 key prefix | `uploads/` | `binh/` |

Env dùng nguyên tên (bên thứ 3): `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_ANON_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_DOMAIN`, `VIETTEL_AI_ACCESS_KEY`.

---

## 3. Kiểm kê file — backend

### GIỮ (mang sang binh-backend)
```
src/app.js                                  (rút gọn)
src/routes/index.js                         (gộp route, bỏ 2 nhánh app/cms)
src/database/supabaseClient.js
src/core/utils/logger.js
src/core/utils/r2.util.js
src/core/utils/tts.helper.js
src/core/middlewares/cms.auth.middleware.js  → đổi tên admin.auth.middleware.js
src/modules/cms/event/*                       (sửa: bỏ logic guest)
src/modules/cms/upload/*
src/modules/cms/media/*
src/modules/cms/auth/*                        (đăng nhập admin)
src/modules/cms/member/*                      (rút gọn → participant, + thêm addTicket sau)
```

### BỎ
```
src/modules/app/**                            (toàn bộ API mini app)
src/core/middlewares/app.auth.middleware.js
src/routes/app.routes.js
src/modules/cms/business/     src/modules/cms/offer/
src/modules/cms/news/         src/modules/cms/banner/
src/modules/cms/author/       src/modules/cms/field/
src/modules/cms/tag/          src/modules/cms/company/   (giữ nếu cần chức vụ trên thẻ LED)
src/modules/cms/home/         src/modules/cms/oazalo/
src/modules/cms/zbs/          src/modules/cms/auth-user/
```

---

## 4. Kiểm kê file — frontend (binh-cms)

### GIỮ
```
src/pages/Event/*                  (List, Create, Detail, Registrations, QrScanner, LedScreen)
src/pages/Auth/Login.jsx
src/pages/Admin/MediaLibrary.jsx
src/pages/Admin/AuthManager.jsx    (quản lý tài khoản admin — tùy)
src/pages/Sub/Forbidden403.jsx
src/pages/Sub/SubSelectMember.jsx  (giữ lại: tái dùng cho "thêm người đăng ký" sau)
src/components/AdminLayout.jsx     (cắt MENU_CONFIG)
src/components/Sidebar.jsx
src/components/MediaLibraryModal.jsx
src/contexts/MediaContext.jsx
src/services/api.service.js
src/services/supabaseClient.js
src/services/auth.service.js
src/hooks/useEventDetail.js
src/routes/AppRouter.jsx           (cắt route)
src/constants/api.js              (cắt endpoint)
src/main.jsx  src/App.jsx  (+ config vite/tailwind/postcss)
```

### BỎ
```
src/pages/Member/*   src/pages/Company/*   src/pages/Business/*
src/pages/Offer/*    src/pages/Catalogue/* src/pages/Zbs/*
src/pages/Home/Home.jsx            (thay bằng dashboard gọn, hoặc redirect / → /event)
src/pages/Sub/SubAuthor.jsx  src/pages/Sub/SubPositions.jsx
src/hooks/useMemberDetail.js  useCompanyDetail.js  useBusinessDetail.js
src/hooks/useOfferDetail.js   useCampaignZBS.js
```

---

## 5. DB — bảng giữ / bỏ

**GIỮ:** `binh_event`, `binh_event_ticket`, `binh_led_display`, `binh_participant`, `binh_media`, `binh_admin`
(tùy: `binh_company` + `binh_participant_company` nếu muốn chức vụ/đơn vị trên thẻ LED)

**BỎ:** `yba_guest`, `yba_auth`, `yba_zalo_oa`, `yba_business`, `yba_offer`, `yba_news`, `yba_banner`,
`yba_about`, `yba_home_*`, `yba_tag*`, `yba_author`, `yba_field`, các bảng ZBS/lịch sử gửi tin.

**Bắt buộc:** bật **Supabase Realtime** cho `binh_led_display`. Seed sẵn 1 dòng `id = 1`.

---

## 6. Bỏ cơ chế guest/member → 1 danh sách duy nhất

| File | Sửa |
|---|---|
| `binh_event_ticket` | bỏ cột `Guest_id`, `Participant_type`; đổi `Member_id` → `Participant_id` |
| `event.cms.service.js :: getTicketList` | bỏ query `yba_guest`, `guestsMap`, `guestIds`; 1 join tới `binh_participant_view`; bỏ hết fallback `g.`; `Member_role` lấy thẳng |
| `event.cms.service.js :: updateTicket` | bỏ nhánh `if (ticket.Guest_id)` |
| `event.cms.service.js :: updateLedScreen` | các trường `Member_*` lấy thẳng từ participant |
| `EventRegistrations.jsx` | bỏ hàng mở rộng guest (email/SĐT/ghi chú), bỏ nhánh link member-vs-guest |
| `EventQrScanner.jsx` | không đổi (đã chạy theo `Ticket_id`) |

---

## 6b. Phân quyền — 2 role: `admin` / `staff`

| Chức năng | admin | staff |
|---|:---:|:---:|
| Xem danh sách sự kiện `/event` | ✅ | ✅ (chỉ đọc) |
| Tạo/sửa sự kiện `/event/add`, `/event/:id` | ✅ | ❌ |
| Danh sách đăng ký `/event/registrations/:id` | ✅ | ✅ |
| Quét QR `/event/scanner/:id` | ✅ | ✅ |
| Màn hình LED `/event/led-screen/:id` | ✅ | ✅ |
| Thư viện Media `/admin/media` | ✅ | ❌ |
| Quản lý tài khoản `/admin/auth` | ✅ | ❌ |

**Sửa:**
- Backend `admin.auth.middleware.js`: bỏ param `role` trên query, chỉ check token trong `binh_admin` → gắn `req.admin = { id, role }`. Việc chặn theo role làm ở frontend (bản đầu); các API sửa dữ liệu có thể thêm check `req.admin.role === 'admin'` sau.
- Frontend `RequireRole`: rút còn `['admin']` hoặc `['admin','staff']`.
- `MENU_CONFIG`: role arrays → `admin` / `staff`.
- `AppRouter.jsx`: guard theo bảng trên.
- Bỏ role `editor`, `guest`.

---

## 6c. Schema đề xuất `binh_participant`

```
id                uuid / bigserial   PK
Participant_code  text  unique       (mã định danh, dùng ghép Ticket_id)
Fullname          text  not null
Alt_name          text
Phone             text
Email             text
Avatar_url        text
Gender            text               'male' | 'female' | null
Role              text               chức danh hiển thị (VD "Hội viên", "Khách mời", "Đại biểu")
Company           text               tên đơn vị (đưa thẳng vào bảng, bỏ join)
Position          text               chức vụ
Keyword           text[]             để search
Note              text
Created_at        timestamptz  default now()
```
→ Không cần `binh_participant_view` nữa, `getTicketList` join thẳng `binh_participant`.
`Ticket_id` = `${Event_code}-${Participant_code}`.

---

## 7. Các bước thực hiện (phase)

### Phase 0 — Chuẩn bị
- [ ] Tạo **Supabase project mới**; lấy `SUPABASE_URL`, `service_role key`, `anon key`
- [ ] Tạo cây thư mục `binh-event/` (copy `yba-backend`→`backend/`, `yba-cms`→`frontend/`), `git init`
- [ ] R2: dùng bucket cũ + prefix `binh/` (token/bucket riêng để sau)

### Phase 1 — Cắt gọt backend (`binh-event/backend/`)
- [ ] Xóa `src/modules/app/**`, `src/routes/app.routes.js`, `src/core/middlewares/app.auth.middleware.js`
- [ ] Xóa module cms không dùng (xem mục 3)
- [ ] Gộp route: `src/routes/index.js` mount phẳng `/api/v1/*`, bỏ `cms.routes.js`/`app.routes.js` 2 nhánh
- [ ] `cms.auth.middleware.js` → `admin.auth.middleware.js` (bỏ check `role` query)
- [ ] Server chạy được + endpoint `/health`

### Phase 2 — Đổi tên & cấu hình backend
- [ ] Tìm–thay `yba`/`YBA`/`ybakhanhhoa` → `binh`/`BINH` (code + comment + log)
- [ ] `supabase.from('yba_*')` → `binh_*`
- [ ] `.env.example` mới: `PORT`, `NODE_ENV`, `SUPABASE_URL`, `SUPABASE_KEY`, `R2_*`, `VIETTEL_AI_ACCESS_KEY`
- [ ] R2 prefix `uploads/` → `binh/` (`upload.cms.service.js`, `tts.helper.js`, `media.cms.service.js`)
- [ ] Dọn comment "n8n"

### Phase 3 — Đơn giản hóa participant (mục 6 + 6c)
- [ ] `event.cms.service.js`: sửa `getTicketList` / `updateTicket` / `updateLedScreen` — 1 join `binh_participant`, bỏ guest
- [ ] `EventRegistrations.jsx`: bỏ UI guest (hàng mở rộng, link member-vs-guest)

### Phase 4 — Cắt gọt frontend (`binh-event/frontend/`)
- [ ] Xóa pages/hooks không dùng (mục 4)
- [ ] Cắt `AppRouter.jsx`, `MENU_CONFIG` (2 role), `constants/api.js`
- [ ] `/` → dashboard gọn (đếm sự kiện + check-in hôm nay) hoặc redirect `/event`

### Phase 5 — Đổi tên, phân quyền & branding frontend
- [ ] `yba`→`binh`; localStorage `token/role/fullname` → `binh_token/binh_role/binh_fullname`
- [ ] `RequireRole` + route guard theo bảng mục 6b (admin/staff)
- [ ] Supabase channel `led-screen-` → `binh-led-`
- [ ] `EventLedScreen.jsx`: tên tổ chức + ảnh nền/avatar mặc định → đưa vào file config/env
- [ ] `index.html` title + favicon; giữ hay đổi màu `#990000`

### Phase 6 — DB tạo bảng & seed (Supabase mới)
- [ ] Tạo `binh_event`, `binh_event_ticket`, `binh_led_display`, `binh_participant`, `binh_media`, `binh_admin`
- [ ] **Bật Realtime** cho `binh_led_display`; seed 1 dòng `id = 1`
- [ ] Seed 1 tài khoản `admin` vào `binh_admin`
- [ ] Seed vài event + participant + ticket test

### Phase 7 — Chạy thử end-to-end
- [ ] Login admin → tạo event → upload banner/background/intro audio (R2 prefix `binh/`)
- [ ] Insert ticket tay → `EventRegistrations` → toggle check-in
- [ ] Sinh QR từ `Ticket_id` → quét bằng `EventQrScanner`
- [ ] Mở `EventLedScreen` tab riêng → unlock audio → check-in → xác nhận TTS + realtime
- [ ] Test nhiều cổng (gate1..5), test login `staff` bị chặn đúng chỗ

### Phase 8 — Sau này (không làm bây giờ)
- Luồng nạp danh sách đăng ký: `POST /event/add-ticket` (chọn 1 người / import Excel) + UI
- Phát QR cho người tham dự (email / in thẻ / bỏ QR dùng tìm tên)
- Landing page công khai theo từng sự kiện

---

## 8. Rủi ro / điểm cần lưu ý

- **`binh_led_display` chỉ có 1 dòng (id=1)** cho toàn hệ thống, phân biệt event/gate bằng field trong `Payload`. Nhiều sự kiện chạy song song vẫn share 1 dòng → OK vì LED lọc theo `event_id`+`gate`, nhưng 2 cổng check-in cùng lúc sẽ ghi đè `Payload` liên tục (LED bên nhận có hàng đợi `queue` nên vẫn hiện đủ). Giữ nguyên thiết kế cho bản đầu.
- **CORS bucket R2** phải cho phép `PUT` từ origin của frontend mới.
- **Auth admin**: token lưu thẳng DB, không hết hạn. Giữ nguyên cho bản đầu.
- **`view_member_list`**: bỏ, không tái tạo — `getTicketList` join thẳng `binh_participant` (mục 6c).
- Comment "gọi n8n" trong code là rác lịch sử, không phải đang gọi n8n thật.
- **Supabase project mới**: nhớ bật Realtime cho `binh_led_display`, không app LED sẽ không nhận tín hiệu.
