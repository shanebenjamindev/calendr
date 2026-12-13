# Calendr

Ghi chú + checklist kiểu app Notes của iPhone, lịch hẹn nhập bằng giọng nói, kèm lịch âm dương (ngày hoàng đạo/hắc đạo, giờ hoàng đạo, can chi, tiết khí, ngày lễ). Chạy trên iPhone và Android dưới dạng PWA, dùng được khi mất mạng.

- Frontend: React + Vite (`src/`)
- Backend: Hono trên Cloudflare Workers (`worker/`)
- Database: Cloudflare D1 (`migrations/`)
- Âm lịch: tính trên máy theo thuật toán Hồ Ngọc Đức, GMT+7 (`src/lib/lunar.ts`)
- Offline: dữ liệu lưu trong IndexedDB (`src/lib/db.ts`), đồng bộ qua `POST /api/sync` theo "ghi sau thắng" (`src/lib/sync.ts`)
- Lịch hẹn bằng giọng nói: câu tiếng Việt được phân tích trên máy (`src/lib/parseVi.ts`), ví dụ "khám răng 3 giờ chiều thứ sáu tuần sau tại nha khoa Kim, nhắc trước 1 tiếng"
- Nhắc lịch hẹn: Web Push từ cron mỗi phút (`worker/push.ts`) + nhắc trong app khi đang mở

Không có đăng nhập: lần đầu mở app, server cấp cho thiết bị một tài khoản ẩn qua cookie `sid` (HttpOnly, 400 ngày, tự gia hạn mỗi lần mở). Mỗi thiết bị/trình duyệt có dữ liệu riêng.

## Phát triển

```bash
npm install
npm run db:migrate:local   # tạo DB local
npm run dev                # http://localhost:5173
npm test                   # test âm lịch
npm run typecheck
```

## Deploy

```bash
npm run db:migrate:remote  # khi có migration mới
npm run deploy             # build + wrangler deploy
```

`wrangler.jsonc` đã gắn `account_id`, `database_id` của D1 `calendr-db`, khoá công khai VAPID và cron `* * * * *`.

Khoá bí mật VAPID là secret `VAPID_PRIVATE_JWK` (JWK của khoá ECDSA P-256). Lúc dev nằm trong `.dev.vars` (không commit). Nếu đổi cặp khoá, cập nhật cả `VAPID_PUBLIC_KEY` trong `wrangler.jsonc`, chạy `wrangler secret put VAPID_PRIVATE_JWK`, và mọi thiết bị phải bật lại thông báo.

## Cài lên điện thoại

- **iPhone (Safari):** Chia sẻ → Thêm vào MH chính. Luôn mở từ icon này: Safari và app trên màn hình chính dùng cookie riêng, nên dữ liệu không chung nhau.
- **Android (Chrome):** menu ⋮ → Cài đặt ứng dụng / Thêm vào màn hình chính.
- **Thông báo nhắc:** tab Lịch hẹn → Bật thông báo. Trên iPhone chỉ bật được khi mở app từ màn hình chính (iOS 16.4+).
- **Cập nhật:** app trên màn hình chính tự lên bản mới khi mở lúc có mạng; nếu chưa thấy, tắt hẳn app rồi mở lại.

## Đổi icon

Sửa `scripts/make-icons.mjs` rồi chạy `npm run icons`.
# calendr
