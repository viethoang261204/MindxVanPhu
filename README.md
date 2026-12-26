# AI MindX Văn Phú

Web chat vibe coding cho học sinh: đăng nhập, mỗi tài khoản 30 tin nhắn, AI chỉ trả lời về lập trình.

## Chạy

Cần Node.js 24 trở lên.

1. Chạy `npm install` (chỉ lần đầu).
2. Dán key API Claude vào `AI_API_KEY` trong file `.env`.
3. Chạy `npm start`. Lần đầu, màn hình in ra mật khẩu của tài khoản `admin`. Lưu lại.
4. Mở http://localhost:3000, đăng nhập `admin`, bấm **Quản lý học sinh** để tạo tài khoản cho lớp.

Máy khác cùng Wi-Fi vào bằng `http://<IP máy chủ>:3000`.

Sau khi có key, chạy `npm run check-guard` để thử bộ lọc chủ đề với 12 câu mẫu.

## Ảnh và dữ liệu

Dán, kéo thả hoặc bấm **+**: ảnh, Excel (.xlsx), Word (.docx), CSV, JSON, file code. Tối đa 4 tệp mỗi tin, phần chữ tối đa 40.000 ký tự. PDF chưa đọc được. Tệp lưu trong `data/mindx.db`.

## Quy tắc tính lượt

- Mỗi tin nhắn gửi đi là một lượt, kể cả hỏi lạc đề.
- AI lỗi mà chưa trả lời được gì thì hoàn lượt.
- Hết lượt thì giáo viên bấm **Cấp lại lượt**. Lượt không tự đầy lại theo ngày.

## File

| File | Việc |
| --- | --- |
| `ai.js` | Gọi Claude, quy tắc chủ đề được phép |
| `server.js` | Đăng nhập, lượt nhắn, API |
| `db.js` | SQLite, dữ liệu nằm ở `data/mindx.db` |
| `public/` | Giao diện |
| `brand/` | Logo gốc |

`npm test` chạy test với AI giả lập, không tốn lượt API.

## Đưa lên Render

1. Trên Render chọn **New > Blueprint**, trỏ vào repo này. File `render.yaml` đã khai sẵn cách chạy.
2. Điền ba giá trị Render hỏi: `AI_API_KEY`, `ADMIN_PASSWORD`, `SEED_PASSWORD` (mật khẩu chung của các tài khoản lớp). Không ghi chúng vào repo.
3. Mở địa chỉ Render cấp, đăng nhập bằng `test1` đến `test20`.

Không cần database riêng: dữ liệu nằm trong một file SQLite trên máy chủ. Gói miễn phí xoá file này mỗi lần khởi động lại (deploy, hoặc ngủ khi không ai dùng). Khi đó tài khoản lớp được tạo lại, còn lịch sử chat mất và lượt nhắn đầy lại từ đầu. Muốn giữ thì gắn ổ đĩa của Render và trỏ `DB_FILE` vào đó.

Chạy ở máy chủ khác: đặt sau HTTPS, đổi `HTTPS=1` trong `.env`, và sao lưu thư mục `data/`.
