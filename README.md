# Reader Web

Ứng dụng mở và đọc truyện TXT UTF-8 ngay trong trình duyệt.
Bấm **Mở tệp TXT** để chọn truyện từ máy.

## Phát triển

Cài Node.js 24 LTS và dùng npm đi kèm.

```bash
npm ci
npm run dev
```

Trong PowerShell, dùng `npm.cmd` nếu chính sách thực thi chặn `npm.ps1`.

## Kiểm tra và xem bản build

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

Vite xuất bản tĩnh vào `dist/`. Xem [STATUS.md](STATUS.md) để biết kết quả kiểm
chứng và [AGENTS.md](AGENTS.md) để xem quy tắc đóng góp mã nguồn.
