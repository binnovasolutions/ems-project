// src/utils/guestFee.js
// Dùng chung cho các màn hình khách mời: giá Gala mặc định và ô nhập số tiền có dấu ngăn cách hàng nghìn.

// Giá mặc định khi tick "Dự Gala": giữ khớp với hằng FEE ở js/form.js của trang web đăng ký và guest.rules.js ở backend.
// BTC sửa lại được (0 = không thu).
export const GALA_FEE_DEFAULT = { member: 450000, guest: 500000 };

// Dấu ngăn cách hàng nghìn khi nhập số tiền: 'en-US' = dấu phẩy (450,000); đổi 'vi-VN' để dùng dấu chấm (450.000).
export const FEE_INPUT_LOCALE = 'en-US';

export const fmtFeeInput = (v) => {
  const d = String(v ?? '').replace(/\D/g, '');
  return d === '' ? '' : Number(d).toLocaleString(FEE_INPUT_LOCALE);
};

export const parseFeeInput = (s) => {
  const d = String(s).replace(/\D/g, '').slice(0, 8);
  return d === '' ? '' : Number(d);
};
