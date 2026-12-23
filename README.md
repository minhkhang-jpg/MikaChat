# Mikachat

Ứng dụng nhắn tin từ **MINH KHANG** (đã gỡ Telegram, lưu trữ bền vững bằng **Turso (`@libsql/client`)**, tách riêng **MikaBank**, **MikaBot**, **Hệ Thống**, bill giả lập, menu `/`, banner thông báo nổi kiểu iOS).

## Triển khai trên Render
1. Giải nén file ZIP và đẩy toàn bộ nội dung lên GitHub (không giữ file cũ dư dấu cách).
2. Trên Render, tạo **Web Service** trỏ tới repo GitHub này.
3. Trong mục **Environment Variables** trên Render, thêm 2 biến của **Turso**:
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
   *(Nếu chưa cấu hình, app tự fallback sang file `mikachat.db` nội bộ để không bị crash).*
