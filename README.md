# Tiểu Phàm Download

Trang web tĩnh hỗ trợ bóc tách và tải video Douyin công khai. Phần kết nối Douyin
chạy trong trình duyệt qua userscript Tampermonkey; website không tải video qua
server của GitHub Pages.

## Chạy ở máy local

Mở `index.html` hoặc chạy một static server trong thư mục dự án, ví dụ:

```sh
python3 -m http.server 8000
```

Sau đó mở `http://localhost:8000`. Cài Tampermonkey, bấm **Cài Userscript** trên
trang và tải lại trang để kết nối. Trình duyệt phải cho phép Tampermonkey chạy.

## Triển khai GitHub Pages

Workflow `.github/workflows/pages.yml` tự triển khai nội dung tĩnh từ thư mục gốc
khi có push lên nhánh `main`. Trong GitHub repository, mở **Settings → Pages** và
chọn **GitHub Actions** làm nguồn triển khai. Sau khi workflow chạy thành công,
website ở:

<https://hngo60378-cell.github.io/auto-video-editor-pro/>

Userscript đã được cấu hình cho URL này. Khi đổi repository hoặc domain, cập nhật
`@match` trong `tieupham-douyin.user.js` tương ứng, rồi cài lại/cập nhật script
trong Tampermonkey.

## Lưu ý

- Chỉ tải nội dung bạn có quyền sử dụng; tuân thủ điều khoản của Douyin và quyền
  của người đăng.
- Việc bóc tách phụ thuộc vào dịch vụ API bên ngoài và khả năng truy cập nội dung
  công khai; video riêng tư, đã xóa hoặc bị giới hạn có thể không dùng được.
- Để tải video lớn, dùng Chrome/Edge mới và cho phép tải nhiều tệp nếu trình duyệt
  hỏi.