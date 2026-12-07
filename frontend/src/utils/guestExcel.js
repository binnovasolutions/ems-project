// src/utils/guestExcel.js
// File Excel mẫu + đọc file nhập khách hàng loạt cho pop-up "Thêm khách".
// Chỉ nhận đúng file mẫu: tiêu đề cột phải khớp. exceljs được nạp khi dùng (không làm nặng lúc mở trang).
import { GALA_FEE_DEFAULT } from './guestFee';
import { TIERS, DEFAULT_TIER } from './guestTier';

export const MAX_IMPORT_ROWS = 200; // khớp giới hạn "mỗi lần thêm tối đa 200 khách" của máy chủ
const DATA_SHEET = 'Danh sách khách';
const GUIDE_SHEET = 'Hướng dẫn';

// Thứ tự cột = thứ tự trong file mẫu; key trùng tên trường của dòng trong GuestAddModal
const COLUMNS = [
  { key: 'Gender', title: 'Xưng hô', width: 11 },
  { key: 'Fullname', title: 'Họ và tên', width: 28 },
  { key: 'Phone', title: 'Số điện thoại', width: 16 },
  { key: 'Email', title: 'Email', width: 28 },
  { key: 'Attendee_type', title: 'Tư cách', width: 12 },
  { key: 'Guest_tier', title: 'Hạng khách', width: 12 },
  { key: 'Attend_gala', title: 'Dự Gala', width: 10 },
  { key: 'Gala_fee', title: 'Số tiền Gala', width: 14 },
  { key: 'Role', title: 'Chức danh hiệp hội', width: 24 },
  { key: 'Position', title: 'Chức vụ', width: 22 },
  { key: 'Company', title: 'Công ty / đơn vị', width: 28 },
  { key: 'Avatar_url', title: 'Link ảnh chân dung', width: 44 }
];
const COL = Object.fromEntries(COLUMNS.map((c, i) => [c.key, i + 1]));

const GENDER_MAP = { 'anh': 'male', 'chị': 'female', 'chi': 'female', 'khác': '', 'khac': '' };
const TYPE_MAP = { 'hội viên': 'member', 'hoi vien': 'member', 'khách': 'guest', 'khach': 'guest' };

// Hạng khách: nhận cả nhãn (Thường, VIP) lẫn mã (standard, vip)
const TIER_MAP = Object.fromEntries(TIERS.flatMap(t => [[t.label.toLowerCase(), t.value], [t.value, t.value]]).concat([['thuong', 'standard'], ['khách thường', 'standard'], ['khach thuong', 'standard']]));

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// Giá trị của ô về chuỗi (ô có thể là số, link, rich text, công thức)
const cellText = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v instanceof Date) return '';
    if (Array.isArray(v.richText)) return v.richText.map(t => t.text).join('').trim();
    if (v.hyperlink) return String(v.hyperlink || v.text || '').trim();
    if ('result' in v) return cellText(v.result);
    if ('text' in v) return String(v.text).trim();
    return '';
  }
  return String(v).trim();
};

const saveBlob = (buffer, name) => {
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

export async function downloadGuestTemplate() {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(DATA_SHEET, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = COLUMNS.map(c => ({ header: c.title, key: c.key, width: c.width }));
  const head = ws.getRow(1);
  head.height = 24;
  head.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
  // Cột số điện thoại để dạng chữ để Excel không làm mất số 0 đầu
  ws.getColumn(COL.Phone).numFmt = '@';

  const list = (values) => ({ type: 'list', allowBlank: true, formulae: [`"${values.join(',')}"`], showErrorMessage: true, errorTitle: 'Giá trị không hợp lệ', error: `Chọn một trong: ${values.join(', ')}` });
  for (let r = 2; r <= MAX_IMPORT_ROWS + 1; r++) {
    // Gợi ý Anh / Chị / Khác nhưng cho gõ tự do (danh xưng tự ghi, tối đa 20 ký tự) nên không chặn giá trị khác
    ws.getCell(r, COL.Gender).dataValidation = { ...list(['Anh', 'Chị', 'Khác']), showErrorMessage: false };
    ws.getCell(r, COL.Attendee_type).dataValidation = list(['Hội viên', 'Khách']);
    ws.getCell(r, COL.Guest_tier).dataValidation = list(TIERS.map(t => t.label));
    ws.getCell(r, COL.Attend_gala).dataValidation = list(['Có', 'Không']);
    ws.getCell(r, COL.Phone).numFmt = '@';
  }

  const g = wb.addWorksheet(GUIDE_SHEET);
  g.getColumn(1).width = 26; g.getColumn(2).width = 90;
  const lines = [
    ['Cách dùng', 'Điền khách vào sheet "' + DATA_SHEET + '" từ dòng 2, mỗi dòng một khách. KHÔNG đổi tên hay thứ tự các cột ở dòng 1 (đổi thì hệ thống không nhận file).'],
    ['Số dòng tối đa', `${MAX_IMPORT_ROWS} khách mỗi lần nhập. Nhiều hơn thì chia làm nhiều file.`],
    ['Họ và tên', 'Bắt buộc, từ 2 ký tự.'],
    ['Xưng hô', 'Chọn Anh / Chị / Khác, hoặc tự gõ danh xưng khác (tối đa 20 ký tự, ví dụ Senator): tính là Khác kèm danh xưng đó. Để trống = Khác.'],
    ['Số điện thoại', 'Tùy chọn. 10 số bắt đầu bằng 0 (hoặc +84). Trùng số với khách đã có sẽ được hỏi lại trước khi lưu.'],
    ['Tư cách', 'Chọn Hội viên / Khách.'],
    ['Hạng khách', 'Chọn Thường / VIP. Để trống = Thường. VIP sẽ nhận thiệp mời riêng.'],
    ['Dự Gala', 'Chọn Có / Không. Nếu Có mà để trống Số tiền thì lấy giá mặc định theo Tư cách (Hội viên 450.000, Khách 500.000). Muốn không thu thì ghi 0.'],
    ['Số tiền Gala', 'Chỉ ghi số, đơn vị đồng (vd 500000). Bỏ qua nếu Dự Gala = Không.'],
    ['Link ảnh chân dung', 'Tùy chọn. Phải bắt đầu bằng https:// và mở được ảnh trực tiếp. Hệ thống sẽ kiểm tra từng link sau khi nhập.'],
    ['Ví dụ một dòng', 'Anh | Nguyễn Văn A | 0901234567 | a@email.com | Khách | Thường | Có | 500000 | | Giám đốc | Công ty ABC | https://.../a.jpg']
  ];
  lines.forEach(([a, b]) => { const row = g.addRow([a, b]); row.getCell(1).font = { bold: true }; row.alignment = { vertical: 'top', wrapText: true }; });

  saveBlob(await wb.xlsx.writeBuffer(), 'mau-nhap-khach.xlsx');
}

// Đọc file. Trả { rows, warnings } hoặc { error }. Mỗi dòng cùng hình dạng dòng của GuestAddModal (chưa có _id/img).
export async function parseGuestFile(file) {
  if (!file) return { error: 'Chưa chọn tệp.' };
  if (!/\.xlsx$/i.test(file.name)) return { error: 'Chỉ nhận tệp .xlsx. Hãy dùng "Tải file mẫu" rồi điền vào đó.' };
  if (file.size > 5 * 1024 * 1024) return { error: 'Tệp quá lớn (tối đa 5MB).' };

  let wb;
  try {
    const { default: ExcelJS } = await import('exceljs');
    wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
  } catch {
    return { error: 'Không đọc được tệp. Hãy kiểm tra tệp .xlsx còn nguyên vẹn và không đặt mật khẩu.' };
  }

  const ws = wb.getWorksheet(DATA_SHEET);
  if (!ws) return { error: `Không thấy sheet "${DATA_SHEET}". Hãy dùng đúng file mẫu.` };

  const wantHeads = COLUMNS.map(c => norm(c.title));
  const gotHeads = COLUMNS.map((_, i) => norm(cellText(ws.getRow(1).getCell(i + 1).value)));
  const wrong = COLUMNS.filter((c, i) => gotHeads[i] !== wantHeads[i]).map(c => c.title);
  if (wrong.length > 0) {
    const shown = wrong.length > 3 ? `${wrong.slice(0, 3).join(', ')}…` : wrong.join(', ');
    return { error: `File không đúng mẫu (sai cột: ${shown}). Hãy dùng file mẫu, đừng đổi cột ở dòng 1.` };
  }

  const rows = [];
  const warnings = [];
  const last = ws.rowCount;
  for (let n = 2; n <= last; n++) {
    const row = ws.getRow(n);
    const t = {};
    COLUMNS.forEach((c, i) => { t[c.key] = cellText(row.getCell(i + 1).value); });
    if (Object.values(t).every(v => v === '')) continue;
    if (rows.length >= MAX_IMPORT_ROWS) return { error: `File có hơn ${MAX_IMPORT_ROWS} khách. Hãy chia thành nhiều file, mỗi file tối đa ${MAX_IMPORT_ROWS}.` };

    const out = { Fullname: t.Fullname, Email: t.Email, Role: t.Role, Position: t.Position, Company: t.Company, Avatar_url: t.Avatar_url };

    // Số điện thoại: Excel hay làm mất số 0 đầu nếu ô là số
    let phone = t.Phone.replace(/[\s.\-()]/g, '');
    if (/^\d{9}$/.test(phone) && !phone.startsWith('0')) phone = '0' + phone;
    out.Phone = phone;

    const gender = norm(t.Gender);
    out.Honorific = '';
    if (gender === '' || gender in GENDER_MAP) out.Gender = GENDER_MAP[gender] ?? '';
    else {
      // Chữ khác Anh / Chị / Khác = Khác kèm danh xưng tự ghi (tối đa 20 ký tự)
      out.Gender = '';
      const own = String(t.Gender).trim().replace(/\s+/g, ' ');
      if (own.length <= 20) out.Honorific = own;
      else warnings.push(`Dòng ${n}: Xưng hô "${own.slice(0, 20)}…" dài quá 20 ký tự, để là Khác.`);
    }

    const type = norm(t.Attendee_type);
    if (type === '') out.Attendee_type = '';
    else if (type in TYPE_MAP) out.Attendee_type = TYPE_MAP[type];
    else { out.Attendee_type = ''; warnings.push(`Dòng ${n}: Tư cách "${t.Attendee_type}" không nhận, để trống.`); }

    const tier = norm(t.Guest_tier);
    if (tier === '') out.Guest_tier = DEFAULT_TIER;
    else if (tier in TIER_MAP) out.Guest_tier = TIER_MAP[tier];
    else { out.Guest_tier = DEFAULT_TIER; warnings.push(`Dòng ${n}: Hạng khách "${t.Guest_tier}" không nhận, để là Thường.`); }

    const gala = norm(t.Attend_gala);
    out.Attend_gala = ['có', 'co', 'x', 'yes', 'y', '1', 'true'].includes(gala);
    if (gala !== '' && !out.Attend_gala && !['không', 'khong', 'no', 'n', '0', 'false'].includes(gala)) {
      warnings.push(`Dòng ${n}: Dự Gala "${t.Attend_gala}" không nhận, coi là Không.`);
    }

    const feeDigits = t.Gala_fee.replace(/\D/g, '');
    out.Gala_fee = '';
    if (out.Attend_gala) {
      if (feeDigits !== '') out.Gala_fee = Number(feeDigits);
      else if (GALA_FEE_DEFAULT[out.Attendee_type] !== undefined) out.Gala_fee = GALA_FEE_DEFAULT[out.Attendee_type];
    }

    rows.push(out);
  }

  if (rows.length === 0) return { error: 'File không có dòng khách nào. Điền khách từ dòng 2 của sheet "' + DATA_SHEET + '".' };
  return { rows, warnings };
}
