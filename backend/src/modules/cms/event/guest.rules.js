// src/modules/cms/event/guest.rules.js
// Luật làm sạch / kiểm tra một dòng khách do Ban tổ chức thêm tay (thuần, không chạm database nên thử được riêng).
// Giá Gala mặc định giữ khớp hằng FEE ở js/form.js của trang web đăng ký (BTC sửa lại được, 0 = miễn phí).

const GALA_FEE_DEFAULT = { member: 450000, guest: 500000 };

const clean = (v, max) => {
  const t = String(v ?? '').trim();
  return t === '' ? null : t.slice(0, max);
};

// Danh xưng tự ghi (xưng hô "Khác": Senator, TS., Ông, Bà...): tối đa 20 ký tự, rỗng = không có.
const HONORIFIC_MAX = 20;
const cleanHonorific = (v) => {
  const t = String(v ?? '').trim().slice(0, HONORIFIC_MAX);
  return t === '' ? null : t;
};

// Hạng khách của vé (standard, vip...): danh sách hạng do giao diện quy định, ở đây chỉ chuẩn hóa chữ:
// thường, bỏ dấu, khoảng trắng -> '-', chỉ giữ a-z 0-9 _ -, tối đa 30 ký tự; rỗng thì về 'standard'.
const DEFAULT_TIER = 'standard';
function normalizeTier(raw) {
  const t = String(raw ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
    .toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '').slice(0, 30);
  return t || DEFAULT_TIER;
}

// Chuẩn hóa SĐT giống hàm đăng ký trên web: bỏ ký tự lạ, 84xxxxxxxxx -> 0xxxxxxxxx. Trả '' nếu để trống.
function normalizePhone(raw) {
  let phone = String(raw ?? '').replace(/\D/g, '');
  if (phone.startsWith('84') && phone.length === 11) phone = '0' + phone.slice(2);
  return phone;
}

// Trả { value } hoặc { error } cho một dòng khách.
function cleanGuest(g) {
  const o = g || {};
  const name = String(o.Fullname ?? '').trim();
  if (name.length < 2 || name.length > 60) return { error: 'Họ tên phải từ 2 đến 60 ký tự' };

  const phone = normalizePhone(o.Phone);
  if (phone && !/^0[0-9]{9}$/.test(phone)) return { error: 'Số điện thoại chưa hợp lệ' };

  const email = String(o.Email ?? '').trim().toLowerCase();
  if (email && (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 100)) return { error: 'Email chưa hợp lệ' };

  const avatar = String(o.Avatar_url ?? '').trim();
  if (avatar && (!/^https:\/\//.test(avatar) || avatar.length > 500)) return { error: 'Link ảnh phải bắt đầu bằng https:// (tối đa 500 ký tự)' };

  const gender = o.Gender === 'male' || o.Gender === 'female' ? o.Gender : null;
  // Danh xưng tự ghi chỉ có khi xưng hô là "Khác"; quá 20 ký tự thì báo lỗi (không tự cắt, tránh mất chữ âm thầm)
  const honorificRaw = String(o.Honorific ?? '').trim();
  if (!gender && honorificRaw.length > HONORIFIC_MAX) return { error: `Danh xưng tự ghi tối đa ${HONORIFIC_MAX} ký tự` };

  const type = o.Attendee_type || null;
  if (type !== null && !['member', 'guest'].includes(type)) return { error: 'Tư cách không hợp lệ (hội viên hoặc khách)' };

  const gala = o.Attend_gala === true;
  let fee = 0;
  if (gala) {
    if (o.Gala_fee === undefined || o.Gala_fee === null || o.Gala_fee === '') fee = GALA_FEE_DEFAULT[type] ?? 0;
    else {
      fee = Number(o.Gala_fee);
      if (!Number.isInteger(fee) || fee < 0 || fee > 99999999) return { error: 'Số tiền Gala không hợp lệ' };
    }
  }

  return {
    value: {
      Fullname: name,
      Gender: gender,
      Honorific: gender ? null : (honorificRaw || null),
      Phone: phone || null,
      Email: email || null,
      Role: clean(o.Role, 80),
      Position: clean(o.Position, 80),
      Company: clean(o.Company, 120),
      Note: clean(o.Note, 500),
      Alt_name: clean(o.Alt_name, 60),
      Avatar_url: avatar || null,
      Attendee_type: type,
      Attend_gala: gala,
      Gala_fee: fee,
      Guest_tier: normalizeTier(o.Guest_tier)
    }
  };
}

// Mã vé cùng kiểu với form đăng ký web: IC-JCIKH27-XXXXXX (sự kiện khác: <mã sự kiện>-XXXXXX).
function codePrefix(eventId) {
  return eventId === 'IC2027' ? 'IC-JCIKH27-' : `${eventId}-`;
}
function randomCode(eventId) {
  const hex = Array.from({ length: 6 }, () => Math.floor(Math.random() * 16).toString(16)).join('').toUpperCase();
  return `${codePrefix(eventId)}${hex}`;
}

module.exports = { cleanGuest, cleanHonorific, HONORIFIC_MAX, normalizeTier, DEFAULT_TIER, normalizePhone, codePrefix, randomCode, GALA_FEE_DEFAULT };
