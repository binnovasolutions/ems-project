// src/pages/Event/GuestAddModal.jsx
// Pop-up "Thêm khách" (thêm nhanh nhiều dòng) cho trang Danh sách đăng ký. Quyền: ticket.add.
// - Mỗi dòng một khách; mã vé tạo tự động theo kiểu form đăng ký web (IC-JCIKH27-XXXXXX).
// - Chỉ nhập link ảnh (không tải ảnh lên): link phải render được, kiểm tra bằng cách tải thật trong trình duyệt.
// - Trùng SĐT với người đã có: máy chủ báo, BTC xác nhận mới thêm.
import HonorificBox from '../../components/HonorificBox';
import { useState, useRef, useEffect } from 'react';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { checkImageUrl, describeImageCheck, MIN_AVATAR_SIDE } from '../../utils/imageCheck';
import { GALA_FEE_DEFAULT, fmtFeeInput, parseFeeInput } from '../../utils/guestFee';
import { TIERS, DEFAULT_TIER } from '../../utils/guestTier';
import { downloadGuestTemplate, parseGuestFile, MAX_IMPORT_ROWS } from '../../utils/guestExcel';

const GATE_COUNT = 15;      // nhập Excel: đợi kiểm tra xong chừng này ảnh đầu rồi mới mở bảng
const GATE_MAX_MS = 8000;   // trần thời gian chờ ở màn hình chờ (link treo cũng không giữ lâu hơn)
const CHECK_PARALLEL = 6;   // số ảnh kiểm tra cùng lúc (trình duyệt giới hạn ~6 kết nối mỗi máy chủ)

const cls = 'w-full border border-gray-300 rounded px-2 h-9 text-sm outline-none focus:border-[#1e3a8a] focus:ring-1 focus:ring-blue-100 bg-white disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed';
const bad = '!border-red-400 !bg-red-50';

let rowSeq = 0;
const emptyRow = () => ({
  _id: ++rowSeq, Gender: '', Honorific: '', Fullname: '', Phone: '', Email: '', Role: '', Position: '', Company: '',
  Attendee_type: '', Guest_tier: DEFAULT_TIER, Attend_gala: false, Gala_fee: '', Avatar_url: '', img: null
});
const isBlank = (r) => !['Fullname', 'Phone', 'Email', 'Role', 'Position', 'Company', 'Avatar_url'].some(k => String(r[k]).trim() !== '') && !r.Attend_gala && !r.Attendee_type;

const normPhone = (raw) => {
  let p = String(raw || '').replace(/\D/g, '');
  if (p.startsWith('84') && p.length === 11) p = '0' + p.slice(2);
  return p;
};

// Lỗi của một dòng (null = ổn). Dòng trống hoàn toàn thì bỏ qua, không tính lỗi.
const problemOf = (r) => {
  if (String(r.Fullname).trim().length < 2) return 'Thiếu họ tên (từ 2 ký tự)';
  const phone = normPhone(r.Phone);
  if (phone && !/^0[0-9]{9}$/.test(phone)) return 'Số điện thoại chưa hợp lệ';
  const email = String(r.Email).trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return 'Email chưa hợp lệ';
  if (r.Attend_gala && r.Gala_fee !== '' && !(Number.isInteger(Number(r.Gala_fee)) && Number(r.Gala_fee) >= 0)) return 'Số tiền Gala chưa hợp lệ';
  // Dự Gala mà chưa chọn tư cách và chưa nhập số tiền thì không có giá mặc định (sẽ thành "không thu" ngầm)
  if (r.Attend_gala && r.Gala_fee === '' && !r.Attendee_type) return 'Dự Gala: chọn tư cách hoặc nhập số tiền (0 = không thu)';
  const link = String(r.Avatar_url).trim();
  if (link) {
    if (!/^https:\/\//i.test(link)) return 'Link ảnh phải bắt đầu bằng https://';
    if (r.img?.status === 'checking' || !r.img) return 'Đang kiểm tra ảnh…';
    if (r.img.status === 'bad') return 'Link ảnh không hiển thị được';
  }
  return null;
};

export default function GuestAddModal({ eventId, onClose, onAdded }) {
  const [rows, setRows] = useState(() => [emptyRow()]);
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState({}); // { rowId: message }
  const [dupBox, setDupBox] = useState(null); // { items: [{ rowNo, name, phone, with }] }
  const [topError, setTopError] = useState('');
  const [closeAsk, setCloseAsk] = useState(false); // hỏi lại khi đóng mà còn dòng đang nhập dở
  const [reading, setReading] = useState(false);   // đang đọc file Excel
  const [gate, setGate] = useState(null);           // id các dòng cần có kết quả ảnh trước khi mở bảng (sau khi nhập Excel)
  const [importWarn, setImportWarn] = useState([]); // giá trị trong file không nhận được
  const [onlyErrors, setOnlyErrors] = useState(false);
  const timers = useRef({});
  const gateTimer = useRef(null);
  const fileRef = useRef(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true; // đặt lại khi gắn lại (React StrictMode gắn rồi gỡ rồi gắn lại ở bản dev)
    const pending = timers.current;
    return () => { mounted.current = false; Object.values(pending).forEach(clearTimeout); clearTimeout(gateTimer.current); };
  }, []);

  const patchRow = (id, patch) => setRows(prev => prev.map(r => {
    if (r._id !== id) return r;
    const next = { ...r, ...patch };
    // tick Dự Gala / đổi tư cách: gợi ý số tiền mặc định khi chưa nhập
    if (next.Attend_gala && GALA_FEE_DEFAULT[next.Attendee_type] !== undefined) {
      const turnedOn = !r.Attend_gala && next.Attend_gala;
      const typeChanged = r.Attendee_type !== next.Attendee_type;
      const feeEmptyOrDefault = r.Gala_fee === '' || Number(r.Gala_fee) === GALA_FEE_DEFAULT[r.Attendee_type];
      if ((turnedOn && r.Gala_fee === '') || (typeChanged && feeEmptyOrDefault)) next.Gala_fee = GALA_FEE_DEFAULT[next.Attendee_type];
    }
    return next;
  }));

  // Kiểm tra ảnh thật sự tải được; chờ 500ms sau lần gõ cuối, kết quả cũ (link đã đổi) thì bỏ
  const runImageCheck = (id, url, delay = 500) => {
    clearTimeout(timers.current[id]);
    const link = String(url).trim();
    if (!link) { patchRow(id, { img: null }); return; }
    patchRow(id, { img: { url: link, status: 'checking' } });
    timers.current[id] = setTimeout(async () => {
      const r = await checkImageUrl(link);
      if (!mounted.current) return;
      setRows(prev => prev.map(x => (x._id === id && String(x.Avatar_url).trim() === link
        ? { ...x, img: { url: link, status: r.ok ? 'ok' : 'bad', ...r } } : x)));
    }, delay);
  };
  const setLink = (id, url, delay) => { patchRow(id, { Avatar_url: url }); runImageCheck(id, url, delay); };

  // Kiểm tra ảnh hàng loạt (nhập Excel): chạy CHECK_PARALLEL ảnh cùng lúc, theo thứ tự từ trên xuống
  const runBatchCheck = (items) => {
    let next = 0;
    const worker = async () => {
      while (next < items.length) {
        const it = items[next++];
        const r = await checkImageUrl(it.url);
        if (!mounted.current) return;
        // link đã bị sửa trong lúc chờ thì bỏ kết quả cũ (lần sửa đó có lượt kiểm tra riêng)
        setRows(prev => prev.map(x => (x._id === it.id && String(x.Avatar_url).trim() === it.url
          ? { ...x, img: { url: it.url, status: r.ok ? 'ok' : 'bad', ...r } } : x)));
      }
    };
    for (let i = 0; i < Math.min(CHECK_PARALLEL, items.length); i++) worker();
  };

  const onPickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // cho phép chọn lại cùng một tệp
    if (!file || reading) return;
    setTopError(''); setImportWarn([]);
    setReading(true);
    const res = await parseGuestFile(file);
    if (!mounted.current) return;
    if (res.error) { setReading(false); setTopError(res.error); return; }

    const added = res.rows.map(g => {
      const link = String(g.Avatar_url).trim();
      return { ...emptyRow(), ...g, img: /^https:\/\//i.test(link) ? { url: link, status: 'checking' } : null };
    });
    const toCheck = added.filter(r => r.img).map(r => ({ id: r._id, url: String(r.Avatar_url).trim() }));
    setRows(prev => [...prev.filter(r => !isBlank(r)), ...added]);
    setImportWarn(res.warnings || []);
    setShowErrors(true);
    setServerErrors({});
    setOnlyErrors(false);
    if (toCheck.length > 0) {
      setGate(toCheck.slice(0, GATE_COUNT).map(x => x.id));
      clearTimeout(gateTimer.current);
      gateTimer.current = setTimeout(() => { if (mounted.current) setGate(null); }, GATE_MAX_MS);
      runBatchCheck(toCheck);
    }
    setReading(false);
  };

  const onDownloadTemplate = async () => {
    setTopError('');
    try { await downloadGuestTemplate(); } catch { setTopError('Không tạo được file mẫu, thử lại sau.'); }
  };

  const filled = rows.filter(r => !isBlank(r));
  // Màn hình chờ: đang đọc file, hoặc chưa kiểm tra xong các ảnh đầu (tối đa GATE_MAX_MS)
  const gateWaiting = gate && gate.some(id => { const r = rows.find(x => x._id === id); return r && r.img?.status === 'checking'; });
  const waiting = reading || !!gateWaiting;
  const linkRows = filled.filter(r => r.img);
  const imgDone = linkRows.filter(r => r.img.status !== 'checking').length;

  // Đóng pop-up (nền, X, Hủy, Esc): còn dòng đang nhập thì hỏi lại để khỏi mất
  const requestClose = () => {
    if (saving) return;
    if (filled.length === 0) { onClose(); return; }
    setCloseAsk(true);
  };
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !dupBox && !closeAsk) requestClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const problems = filled.map(r => ({ r, p: problemOf(r) }));
  const checking = filled.some(r => r.img?.status === 'checking');
  const hasProblem = problems.some(x => x.p && x.p !== 'Đang kiểm tra ảnh…');
  const canSave = filled.length > 0 && !hasProblem && !checking && !saving;

  const save = async (confirmDuplicates = false) => {
    setShowErrors(true);
    setTopError('');
    if (filled.length === 0) { setTopError('Chưa có khách nào để thêm. Điền ít nhất họ tên.'); return; }
    if (hasProblem || checking) { setTopError(checking ? 'Đang kiểm tra ảnh, đợi một chút rồi lưu.' : 'Còn dòng chưa hợp lệ, xem các ô đỏ.'); return; }

    const payloadRows = filled;
    const guests = payloadRows.map(r => {
      const g = {
        Fullname: r.Fullname.trim(), Gender: r.Gender || null, Honorific: r.Gender ? '' : String(r.Honorific || '').trim(), Phone: r.Phone, Email: r.Email,
        Role: r.Role, Position: r.Position, Company: r.Company, Attendee_type: r.Attendee_type || null, Guest_tier: r.Guest_tier || DEFAULT_TIER,
        Attend_gala: !!r.Attend_gala, Avatar_url: String(r.Avatar_url).trim()
      };
      if (r.Attend_gala && r.Gala_fee !== '') g.Gala_fee = Number(r.Gala_fee);
      return g;
    });

    setSaving(true);
    try {
      const res = await apiService.post(ENDPOINTS.ADD_GUESTS, { Event_id: eventId, guests, confirm_duplicates: confirmDuplicates });
      if (res?.success) { onAdded(res.data || []); return; }
      if (res?.code === 'PHONE_DUPLICATE' && res.details?.duplicates) {
        setDupBox({
          items: res.details.duplicates.map(d => ({ rowNo: rows.findIndex(x => x._id === payloadRows[d.row]._id) + 1, name: payloadRows[d.row].Fullname, phone: d.phone, with: d.with }))
        });
        return;
      }
      if (res?.details?.rowErrors) {
        const map = {};
        res.details.rowErrors.forEach(e => { map[payloadRows[e.row]._id] = e.error; });
        setServerErrors(map);
        setTopError('Máy chủ báo có dòng chưa hợp lệ, xem các dòng đỏ.');
        return;
      }
      setTopError(res?.error || 'Không thêm được, thử lại sau.');
    } catch {
      setTopError('Không kết nối được máy chủ. Vui lòng thử lại.');
    } finally {
      if (mounted.current) setSaving(false);
    }
  };

  const removeRow = (id) => setRows(prev => (prev.length === 1 ? [emptyRow()] : prev.filter(r => r._id !== id)));
  const rowNote = (r) => (showErrors ? (serverErrors[r._id] || problemOf(r)) : (serverErrors[r._id] || null));
  const isErrorRow = (r) => {
    if (isBlank(r)) return false;
    const p = problemOf(r);
    return !!serverErrors[r._id] || (!!p && p !== 'Đang kiểm tra ảnh…');
  };
  const errorCount = rows.filter(isErrorRow).length;
  const visibleRows = rows.map((r, idx) => ({ r, idx })).filter(({ r }) => !onlyErrors || isErrorRow(r));

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-2 sm:p-4" onClick={requestClose}>
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-[1500px] max-h-[94dvh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        {(waiting || saving) && (
          <div className="absolute inset-0 z-10 bg-white/90 flex flex-col items-center justify-center gap-3" role="status" aria-live="polite">
            <i className="ph ph-spinner animate-spin text-5xl text-[#1e3a8a]"></i>
            <p className="m-0 text-base font-semibold text-gray-700">{saving ? `Đang lưu ${filled.length} khách…` : 'Đang kiểm tra tệp…'}</p>
            {saving && <p className="m-0 text-[13px] text-gray-500">Vui lòng không đóng cửa sổ.</p>}
          </div>
        )}
        <div className="px-4 sm:px-5 py-3 border-b border-gray-100 shrink-0 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-gray-800 m-0 flex items-center gap-2"><i className="ph ph-user-plus text-green-600 text-lg"></i> Thêm khách</h3>
            <p className="text-xs text-gray-500 m-0">Mỗi dòng một khách, mã vé tự tạo. Dòng để trống sẽ bị bỏ qua. Link ảnh phải hiển thị được mới lưu.</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={onDownloadTemplate} className="h-9 px-3 rounded border border-emerald-600 text-emerald-700 bg-white text-sm font-semibold hover:bg-emerald-50 flex items-center gap-1.5 whitespace-nowrap">
              <i className="ph ph-download-simple text-base"></i> <span className="hidden sm:inline">Tải file mẫu</span>
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={saving || waiting} title={`Tối đa ${MAX_IMPORT_ROWS} khách mỗi lần`} className="h-9 px-3 rounded bg-[#1e3a8a] text-white text-sm font-semibold hover:bg-[#172554] disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap">
              <i className="ph ph-file-xls text-base"></i> <span className="hidden sm:inline">Nhập từ Excel</span>
            </button>
            <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={onPickFile} />
            <button type="button" onClick={requestClose} aria-label="Đóng" className="text-gray-400 hover:text-gray-700 ml-1"><i className="ph ph-x text-2xl"></i></button>
          </div>
        </div>

        {importWarn.length > 0 && (
          <div className="px-4 sm:px-5 py-2 bg-amber-50 border-b border-amber-200 text-[13px] text-amber-800 flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              {importWarn.slice(0, 3).map((w, i) => <div key={i}>{w}</div>)}
              {importWarn.length > 3 && <div>…và {importWarn.length - 3} lưu ý khác.</div>}
            </div>
            <button type="button" onClick={() => setImportWarn([])} aria-label="Ẩn lưu ý" className="text-amber-700 hover:text-amber-900"><i className="ph ph-x"></i></button>
          </div>
        )}

        {linkRows.length > 0 && imgDone < linkRows.length && (
          <div className="px-4 sm:px-5 py-1.5 border-b border-gray-100 shrink-0">
            <div className="text-[12.5px] font-semibold text-gray-500 mb-1">Đang kiểm tra ảnh…</div>
            <div className="h-1 rounded bg-gray-100 overflow-hidden"><div className="h-full bg-[#1e3a8a] transition-all" style={{ width: `${Math.round((imgDone / linkRows.length) * 100)}%` }}></div></div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto bg-white">
          {visibleRows.length === 0 && onlyErrors && <div className="p-6 text-center text-sm text-gray-500">Không còn dòng lỗi.</div>}
          {visibleRows.map(({ r, idx }) => {
            const note = rowNote(r);
            const nameBad = showErrors && String(r.Fullname).trim().length < 2 && !isBlank(r);
            const link = String(r.Avatar_url).trim();
            // Nội dung dòng thông báo cố định của hàng: lỗi của dòng (đỏ) ưu tiên, nếu không thì kết quả kiểm tra ảnh
            const hardNote = note && note !== 'Đang kiểm tra ảnh…' ? note : null;
            let statusLine = { text: '', cls: '' };
            if (hardNote) statusLine = { text: `Dòng ${idx + 1}: ${hardNote}`, cls: 'text-red-600' };
            else if (link) {
              const checking = r.img?.status === 'checking' || !r.img;
              statusLine = {
                text: checking ? 'Đang kiểm tra ảnh…' : describeImageCheck(r.img),
                cls: checking ? 'text-gray-400' : r.img.status === 'bad' ? 'text-red-600' : (Math.min(r.img.w, r.img.h) < MIN_AVATAR_SIDE ? 'text-amber-600' : 'text-green-600')
              };
            }
            return (
              <div key={r._id} className={`px-4 sm:px-5 py-3 border-b border-gray-100 ${idx % 2 === 0 ? 'bg-white' : 'bg-sky-100'} ${note ? 'shadow-[inset_3px_0_0_#ef4444]' : ''}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-6 text-center text-sm font-bold text-gray-400 shrink-0">{idx + 1}</span>
                  <div className="w-36 shrink-0">
                    <HonorificBox gender={r.Gender} honorific={r.Honorific} onChange={(patch) => patchRow(r._id, patch)} className={`${cls} !w-full`} />
                  </div>
                  <input className={`${cls} flex-1 min-w-[200px] ${nameBad ? bad : ''}`} value={r.Fullname} onChange={e => patchRow(r._id, { Fullname: e.target.value })} placeholder="Họ và tên *" aria-label="Họ và tên" />
                  <input className={`${cls} !w-40`} value={r.Phone} onChange={e => patchRow(r._id, { Phone: e.target.value })} placeholder="Số điện thoại" aria-label="Số điện thoại" />
                  <input className={`${cls} flex-1 min-w-[200px]`} value={r.Email} onChange={e => patchRow(r._id, { Email: e.target.value })} placeholder="Email" aria-label="Email" />
                  <select className={`${cls} !w-32`} value={r.Attendee_type} onChange={e => patchRow(r._id, { Attendee_type: e.target.value })} aria-label="Tư cách">
                    <option value="">Tư cách</option>
                    <option value="member">Hội viên</option>
                    <option value="guest">Khách</option>
                  </select>
                  <select className={`${cls} !w-28 ${r.Guest_tier !== DEFAULT_TIER ? '!border-amber-400 !bg-amber-50 font-bold' : ''}`} value={r.Guest_tier} onChange={e => patchRow(r._id, { Guest_tier: e.target.value })} aria-label="Hạng khách">
                    {TIERS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                  <label className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 shrink-0 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4" checked={r.Attend_gala} onChange={e => patchRow(r._id, { Attend_gala: e.target.checked })} /> Gala
                  </label>
                  <input
                    className={`${cls} !w-36 font-mono`} inputMode="numeric" value={fmtFeeInput(r.Gala_fee)} disabled={!r.Attend_gala}
                    onChange={e => patchRow(r._id, { Gala_fee: parseFeeInput(e.target.value) })} placeholder="Số tiền" aria-label="Số tiền Gala"
                  />
                  <button type="button" onClick={() => removeRow(r._id)} aria-label={`Xóa dòng ${idx + 1}`} title="Xóa dòng" className="w-9 h-9 flex items-center justify-center rounded border border-gray-300 text-gray-500 bg-white hover:text-red-600 hover:border-red-300"><i className="ph ph-trash text-base"></i></button>
                </div>

                <div className="mt-2 pl-8 flex flex-wrap items-start gap-2">
                  <input className={`${cls} flex-1 min-w-[180px]`} value={r.Role} onChange={e => patchRow(r._id, { Role: e.target.value })} placeholder="Chức danh hiệp hội" aria-label="Chức danh hiệp hội" />
                  <input className={`${cls} flex-1 min-w-[160px]`} value={r.Position} onChange={e => patchRow(r._id, { Position: e.target.value })} placeholder="Chức vụ" aria-label="Chức vụ" />
                  <input className={`${cls} flex-1 min-w-[180px]`} value={r.Company} onChange={e => patchRow(r._id, { Company: e.target.value })} placeholder="Công ty / đơn vị" aria-label="Công ty hoặc đơn vị" />
                  <div className="flex-[2] min-w-[300px] flex items-center gap-2">
                    {/* chỗ giữ sẵn cho ảnh nhỏ: có ảnh hay chưa thì ô nhập cũng không bị xô ngang */}
                    <span className="w-9 h-9 shrink-0">
                      {r.img?.status === 'ok' && <img src={link} alt="" className="w-9 h-9 rounded-full object-cover border border-gray-200" />}
                    </span>
                    <input
                      className={`${cls} ${r.img?.status === 'bad' ? bad : ''}`} value={r.Avatar_url}
                      onChange={e => setLink(r._id, e.target.value)}
                      onBlur={() => { if (link && !r.img) runImageCheck(r._id, link, 0); }}
                      placeholder="Link ảnh chân dung (https://...)" aria-label="Link ảnh chân dung"
                    />
                  </div>
                </div>

                {/* Một dòng thông báo luôn chiếm sẵn chỗ (lỗi của dòng, hoặc kết quả kiểm tra ảnh) nên hiện/ẩn không làm cửa sổ nhảy */}
                <div
                  title={statusLine.text}
                  className={`mt-1 pl-8 h-4 text-[12.5px] leading-4 font-semibold truncate ${statusLine.cls}`}
                >
                  {statusLine.text}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-gray-100 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <button type="button" onClick={() => setRows(prev => [...prev, emptyRow()])} className="h-9 px-3 rounded border border-gray-300 text-gray-700 text-sm font-semibold hover:border-[#1e3a8a] hover:text-[#1e3a8a] flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <i className="ph ph-plus-circle text-base"></i> Thêm dòng
            </button>
            <span className="text-[13px] text-gray-500 whitespace-nowrap">{filled.length} khách</span>
            {(errorCount > 0 || onlyErrors) && (
              <label className="flex items-center gap-1.5 text-[13px] font-semibold text-red-600 cursor-pointer">
                <input type="checkbox" className="w-4 h-4" checked={onlyErrors} onChange={e => setOnlyErrors(e.target.checked)} /> Chỉ hiện dòng lỗi ({errorCount})
              </label>
            )}
            {topError && <span className="basis-full text-[13px] font-semibold text-red-600 leading-snug">{topError}</span>}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={requestClose} disabled={saving} className="h-9 px-4 rounded text-sm font-semibold text-gray-600 hover:bg-gray-100">Hủy</button>
            <button type="button" onClick={() => save(false)} disabled={saving || filled.length === 0} className={`h-9 px-5 rounded text-sm font-bold text-white disabled:opacity-40 ${canSave ? 'bg-green-600 hover:bg-green-700' : 'bg-slate-500 hover:bg-slate-600'}`}>
              {saving ? 'Đang lưu...' : checking ? 'Đang kiểm tra ảnh…' : filled.length ? `Lưu ${filled.length} khách` : 'Lưu'}
            </button>
          </div>
        </div>
      </div>

      {dupBox && (
        <div className="fixed inset-0 z-[95] bg-black/60 flex items-center justify-center p-4" onClick={e => { e.stopPropagation(); setDupBox(null); }}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="shrink-0 w-10 h-10 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center"><i className="ph ph-warning text-xl"></i></div>
              <div className="min-w-0">
                <h4 className="text-base font-bold text-gray-800 m-0">Số điện thoại đã có</h4>
                <ul className="text-sm text-gray-600 mt-1 space-y-0.5 max-h-48 overflow-y-auto list-disc pl-4">
                  {dupBox.items.map((d, i) => <li key={i}>Dòng {d.rowNo} ({d.name}): {d.phone} trùng với {d.with}</li>)}
                </ul>
                <p className="text-sm text-gray-600 mt-2">Vẫn thêm những khách này?</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button type="button" onClick={() => setDupBox(null)} className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100">Quay lại sửa</button>
              <button type="button" onClick={() => { setDupBox(null); save(true); }} className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-[#1e3a8a] hover:bg-[#172554]">Vẫn thêm</button>
            </div>
          </div>
        </div>
      )}

      {closeAsk && (
        <div className="fixed inset-0 z-[95] bg-black/60 flex items-center justify-center p-4" onClick={e => { e.stopPropagation(); setCloseAsk(false); }}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="shrink-0 w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center"><i className="ph ph-warning text-xl"></i></div>
              <div>
                <h4 className="text-base font-bold text-gray-800 m-0">Bỏ danh sách đang nhập?</h4>
                <p className="text-sm text-gray-600 m-0 mt-1 leading-relaxed">Có {filled.length} khách chưa lưu. Đóng cửa sổ sẽ mất các dòng này.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button type="button" onClick={() => setCloseAsk(false)} className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100">Tiếp tục nhập</button>
              <button type="button" onClick={() => { setCloseAsk(false); onClose(); }} className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-red-600 hover:bg-red-700">Bỏ và đóng</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
