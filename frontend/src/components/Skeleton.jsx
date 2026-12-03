// Khung chờ (skeleton) dùng chung cho các danh sách.
// Nguyên tắc chống giật khung hình: skeleton phải chiếm ĐÚNG chỗ của dữ liệu thật
// (cùng bảng/cột, cùng chiều cao dòng, cùng cỡ thẻ), nên khi dữ liệu về chỉ đổi nội dung, không đẩy bố cục.

// Thanh xám nhấp nháy: đặt kích thước bằng className (vd "h-3.5 w-24").
export const Bar = ({ className = '' }) => (
  <div className={`rounded bg-gray-200 animate-pulse ${className}`} aria-hidden="true"></div>
);

// Chỗ của một con số: chữ vô hình `ph` giữ đúng cao/rộng của số thật (font cùng cỡ),
// thanh xám nhấp nháy phủ lên trên. Truyền `ph` dài bằng số thật thường gặp.
export const SkVal = ({ ph = '00', children }) => (
  <span className="relative inline-block">
    <span className="invisible">{children ?? ph}</span>
    <span className="absolute inset-x-0 top-[12%] bottom-[12%] rounded bg-gray-200 animate-pulse" aria-hidden="true"></span>
  </span>
);
