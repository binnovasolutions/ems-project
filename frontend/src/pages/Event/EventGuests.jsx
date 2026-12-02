// src/pages/Event/EventGuests.jsx
// Màn hình "Khách mời" (trước ngày lễ): xem danh sách, sửa thông tin ngay trên dòng, kiểm soát thanh toán Gala.
// Tách khỏi màn hình check-in (EventRegistrations). Quyền: ticket.edit (sửa thông tin), ticket.pay (Gala, thu tiền).
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { avatarFallback } from '../../utils/media';
import { can } from '../../utils/permissions';

const TYPE_LABEL = { member: 'Hội viên', guest: 'Khách' };
// Giá mặc định khi tick "Dự Gala": giữ khớp với hằng FEE ở js/form.js của trang web đăng ký. BTC sửa lại được (0 = miễn phí).
const GALA_FEE_DEFAULT = { member: 450000, guest: 500000 };

const PERSON_KEYS = ['Fullname', 'Alt_name', 'Gender', 'Phone', 'Email', 'Role', 'Position', 'Company', 'Note', 'Avatar_url'];
const TICKET_KEYS = ['Attendee_type', 'Attend_gala', 'Gala_fee'];
const INLINE_KEYS = ['Fullname', 'Phone', 'Email', 'Role', 'Position', 'Company', 'Attendee_type', 'Attend_gala', 'Gala_fee'];
const ALL_KEYS = [...PERSON_KEYS, ...TICKET_KEYS];

const text = (v) => (v == null ? '' : String(v)).trim();
const norm = (k, v) => {
  if (k === 'Attend_gala') return !!v;
  if (k === 'Gala_fee') return Number(v) || 0;
  if (k === 'Attendee_type' || k === 'Gender') return v || '';
  return text(v);
};
const toPayload = (k, v) => {
  if (k === 'Attend_gala') return !!v;
  if (k === 'Gala_fee') return Number(v) || 0;
  if (k === 'Attendee_type' || k === 'Gender') return v || null;
  return text(v);
};
const draftFrom = (item) => Object.fromEntries(ALL_KEYS.map(k => [k, k === 'Attend_gala' ? !!item[k] : (item[k] ?? '')]));

const fmtMoney = (n) => `${(n || 0).toLocaleString('vi-VN')}đ`;
const fmtTime = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

// none = không dự Gala; free = dự Gala, số tiền 0 (vd nhà tài trợ); paid / unpaid = có thu tiền
const payState = (r) => {
  if (!r.Attend_gala) return 'none';
  if (!r.Gala_fee) return 'free';
  return r.Paid_at ? 'paid' : 'unpaid';
};

const validate = (draft, keys) => {
  if (keys.includes('Fullname') && text(draft.Fullname).length < 2) return 'Họ tên phải từ 2 ký tự trở lên';
  if (keys.includes('Email') && text(draft.Email) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text(draft.Email))) return 'Email chưa hợp lệ';
  if (keys.includes('Avatar_url') && !/^https:\/\//.test(text(draft.Avatar_url))) return 'Link ảnh phải bắt đầu bằng https://';
  if (keys.includes('Gala_fee')) {
    const fee = Number(draft.Gala_fee);
    if (!Number.isInteger(fee) || fee < 0 || fee > 99999999) return 'Số tiền Gala phải là số nguyên từ 0 trở lên (0 = miễn phí)';
  }
  return null;
};

const inputCls = 'w-full border border-gray-300 rounded px-2 py-1 text-xs outline-none focus:border-[#1e3a8a] focus:ring-1 focus:ring-blue-100 bg-white disabled:bg-gray-100 disabled:text-gray-400';

export default function EventGuests() {
  const { id: eventId } = useParams();
  const canEditInfo = can('ticket.edit');
  const canPay = can('ticket.pay');

  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [galaFilter, setGalaFilter] = useState('all');

  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [modal, setModal] = useState(null); // { item, form }
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [toast, setToast] = useState(null); // { msg, type, undo }
  const toastTimer = useRef(null);

  const showToast = (msg, type = 'default', undo = null, ms = 3500) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, type, undo });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 9000 : ms);
  };
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const fetchList = async (silent = false) => {
    if (!eventId) return;
    if (!silent) { setLoading(true); setError(''); }
    try {
      const res = await apiService.get(`${ENDPOINTS.GET_TICKET}?Event_id=${eventId}`);
      if (res?.success) setRegistrations((res.data || []).filter(r => r && r.Ticket_id));
      else if (!silent) setError(res?.error || 'Không thể tải danh sách.');
    } catch {
      if (!silent) setError('Lỗi kết nối đến máy chủ.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Tải danh sách khi mở trang (cùng kiểu với các trang khác của app)
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { fetchList(false); }, [eventId]);

  // Tự tải lại nền mỗi 30 giây để thấy thay đổi của người khác; tạm dừng khi đang sửa/lưu để không giật màn hình
  const busy = !!editingId || !!modal || saving || bulkOpen;
  useEffect(() => {
    if (!eventId || busy) return undefined;
    const t = setInterval(() => fetchList(true), 30000);
    return () => clearInterval(t);
  }, [eventId, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyUpdate = (ticketId, data) =>
    setRegistrations(prev => prev.map(r => (r.Ticket_id === ticketId ? { ...r, ...data } : r)));

  // ---------- thống kê ----------
  const stats = useMemo(() => {
    const gala = registrations.filter(r => r.Attend_gala);
    const payable = gala.filter(r => r.Gala_fee > 0);
    const paid = payable.filter(r => r.Paid_at);
    const expected = payable.reduce((s, r) => s + r.Gala_fee, 0);
    const collected = paid.reduce((s, r) => s + r.Gala_fee, 0);
    return {
      total: registrations.length,
      gala: gala.length,
      free: gala.length - payable.length,
      paidCount: paid.length,
      payableCount: payable.length,
      collected,
      remaining: expected - collected
    };
  }, [registrations]);

  // ---------- lọc ----------
  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registrations.filter(r => {
      if (typeFilter !== 'all' && r.Attendee_type !== typeFilter) return false;
      const s = payState(r);
      if (galaFilter === 'gala' && !r.Attend_gala) return false;
      if (galaFilter === 'nogala' && r.Attend_gala) return false;
      if (galaFilter === 'unpaid' && s !== 'unpaid') return false;
      if (galaFilter === 'paid' && s !== 'paid') return false;
      if (galaFilter === 'free' && s !== 'free') return false;
      if (!q) return true;
      const digits = q.replace(/\D/g, '');
      return [r.Fullname, r.Alt_name, r.Ticket_id, r.Email, r.Company, r.Role, r.Position]
        .some(v => v && String(v).toLowerCase().includes(q))
        || (digits.length >= 3 && r.Phone && r.Phone.includes(digits));
    });
  }, [registrations, searchTerm, typeFilter, galaFilter]);

  // ---------- lưu thay đổi (dùng chung cho sửa trên dòng và cửa sổ chi tiết) ----------
  // Chỉ gửi trường đã đổi so với bản mới nhất của dòng, để không đè lên thay đổi người khác vừa lưu.
  const saveChanges = async (item, form, keys) => {
    const changed = keys.filter(k => norm(k, form[k]) !== norm(k, item[k]));
    if (changed.length === 0) return true;
    const err = validate(form, changed);
    if (err) { showToast(err, 'error'); return false; }

    setSaving(true);
    try {
      const personKeys = changed.filter(k => PERSON_KEYS.includes(k));
      const ticketKeys = changed.filter(k => TICKET_KEYS.includes(k));

      if (personKeys.length > 0) {
        const body = { Ticket_id: item.Ticket_id };
        personKeys.forEach(k => { body[k] = toPayload(k, form[k]); });
        let res = await apiService.post(ENDPOINTS.UPDATE_PARTICIPANT, body);
        if (!res?.success && res?.code === 'PHONE_DUPLICATE') {
          if (!window.confirm(`${res.error}\n\nVẫn lưu số điện thoại này?`)) return false;
          res = await apiService.post(ENDPOINTS.UPDATE_PARTICIPANT, { ...body, Confirm_duplicate: true });
        }
        if (!res?.success) { showToast(res?.error || 'Lưu thông tin thất bại', 'error'); return false; }
        applyUpdate(item.Ticket_id, res.data);
      }

      if (ticketKeys.length > 0) {
        const body = { Ticket_id: item.Ticket_id };
        ticketKeys.forEach(k => { body[k] = toPayload(k, form[k]); });
        const res = await apiService.post(ENDPOINTS.UPDATE_TICKET_INFO, body);
        if (!res?.success) { showToast(res?.error || 'Lưu thông tin vé thất bại', 'error'); return false; }
        applyUpdate(item.Ticket_id, res.data);
      }
      return true;
    } catch {
      showToast('Lỗi kết nối máy chủ', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  // ---------- sửa trên dòng ----------
  const changedKeysOf = (item, form, keys) => keys.filter(k => norm(k, form[k]) !== norm(k, item[k]));

  const startEdit = (item) => {
    if (editingId && editingId !== item.Ticket_id) {
      const cur = registrations.find(r => r.Ticket_id === editingId);
      if (cur && changedKeysOf(cur, draft, INLINE_KEYS).length > 0 && !window.confirm('Dòng đang sửa chưa lưu. Bỏ thay đổi và sửa dòng này?')) return;
    }
    setEditingId(item.Ticket_id);
    setDraft(draftFrom(item));
  };
  const cancelEdit = () => { setEditingId(null); setDraft(null); };
  const saveEdit = async (item) => {
    if (await saveChanges(item, draft, INLINE_KEYS)) { cancelEdit(); showToast('Đã lưu', 'success'); }
  };

  // đổi tư cách / tick Dự Gala thì gợi ý số tiền mặc định (vẫn sửa được)
  const patchDraft = (setter, patch) => setter(prev => {
    const next = { ...prev, ...patch };
    const feeIsDefaultOrZero = (t) => !Number(prev.Gala_fee) || Number(prev.Gala_fee) === GALA_FEE_DEFAULT[t];
    if (next.Attend_gala && GALA_FEE_DEFAULT[next.Attendee_type] !== undefined) {
      const turnedOn = !prev.Attend_gala && next.Attend_gala;
      const typeChanged = prev.Attendee_type !== next.Attendee_type;
      if ((turnedOn && !Number(prev.Gala_fee)) || (typeChanged && feeIsDefaultOrZero(prev.Attendee_type))) {
        next.Gala_fee = GALA_FEE_DEFAULT[next.Attendee_type];
      }
    }
    return next;
  });

  // ---------- thu tiền ----------
  const setPaid = async (item, paid, withUndo = false) => {
    setSaving(true);
    try {
      const res = await apiService.post(ENDPOINTS.UPDATE_TICKET_INFO, { Ticket_id: item.Ticket_id, Paid: paid });
      if (!res?.success) { showToast(res?.error || 'Cập nhật thanh toán thất bại', 'error'); return false; }
      applyUpdate(item.Ticket_id, res.data);
      if (paid && withUndo) {
        showToast(`Đã xác nhận thu: ${item.Fullname}`, 'success', async () => { await setPaid(item, false); showToast('Đã hoàn tác', 'default'); });
      } else {
        showToast(paid ? 'Đã xác nhận thu' : 'Đã hủy xác nhận thu', 'success');
      }
      return true;
    } catch {
      showToast('Lỗi kết nối máy chủ', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };
  const unpay = (item) => {
    if (window.confirm(`Hủy xác nhận đã thu của ${item.Fullname}?`)) setPaid(item, false);
  };

  // ---------- chọn nhiều ----------
  const toggleSelect = (tid) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(tid)) next.delete(tid); else next.add(tid);
    return next;
  });
  const allFilteredSelected = filtered.length > 0 && filtered.every(r => selected.has(r.Ticket_id));
  const toggleSelectAll = () => setSelected(prev => {
    const next = new Set(prev);
    if (allFilteredSelected) filtered.forEach(r => next.delete(r.Ticket_id));
    else filtered.forEach(r => next.add(r.Ticket_id));
    return next;
  });

  const bulkItems = registrations.filter(r => selected.has(r.Ticket_id));
  const bulkEligible = bulkItems.filter(r => payState(r) === 'unpaid');
  const bulkTotal = bulkEligible.reduce((s, r) => s + r.Gala_fee, 0);

  const runBulkPaid = async () => {
    setSaving(true);
    let ok = 0;
    let fail = 0;
    for (const item of bulkEligible) {
      try {
        const res = await apiService.post(ENDPOINTS.UPDATE_TICKET_INFO, { Ticket_id: item.Ticket_id, Paid: true });
        if (res?.success) { applyUpdate(item.Ticket_id, res.data); ok += 1; } else fail += 1;
      } catch { fail += 1; }
    }
    setSaving(false);
    setBulkOpen(false);
    setSelected(new Set());
    showToast(fail ? `Đã thu ${ok} người, lỗi ${fail} người (kiểm tra lại danh sách)` : `Đã xác nhận thu ${ok} người`, fail ? 'error' : 'success', null, 5000);
  };

  // ---------- hiển thị từng phần ----------
  const PayCell = ({ item }) => {
    const s = payState(item);
    if (s === 'none') return <span className="text-[11px] text-gray-400">Không dự Gala</span>;
    if (s === 'free') return <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-700">Miễn phí</span>;
    if (s === 'paid') {
      return (
        <div className="flex flex-col gap-0.5">
          <span className="inline-block w-fit text-[11px] font-bold px-2 py-0.5 rounded bg-green-100 text-green-700">Đã thu</span>
          <span className="text-[10.5px] text-gray-400">{fmtTime(item.Paid_at)}</span>
          {canPay && (
            <button type="button" onClick={() => unpay(item)} disabled={saving} className="w-fit text-[11px] text-gray-500 underline hover:text-red-600 disabled:opacity-40">Hủy thu</button>
          )}
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-1">
        <span className="inline-block w-fit text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700">Chưa thu</span>
        {canPay && (
          <button
            type="button"
            onClick={() => setPaid(item, true, true)}
            disabled={saving}
            className="w-fit px-2 py-1 rounded bg-green-600 text-white text-[11px] font-bold hover:bg-green-700 active:scale-95 disabled:opacity-40"
          >
            Đã thu
          </button>
        )}
      </div>
    );
  };

  const line = (v, cls = '') => (v ? <div className={`truncate ${cls}`} title={v}>{v}</div> : null);

  const renderRow = (item) => {
    const editing = editingId === item.Ticket_id;
    const checked = selected.has(item.Ticket_id);
    const dirty = editing && changedKeysOf(item, draft, INLINE_KEYS).length > 0;
    const set = (patch) => patchDraft(setDraft, patch);
    const inlineDisabledInfo = !canEditInfo;
    const inlineDisabledTicket = !canPay;

    return (
      <tr key={item.Ticket_id} className={`border-b border-gray-100 align-top ${editing ? 'bg-blue-50/60' : 'hover:bg-gray-50'}`}>
        <td className="py-2 px-2 text-center">
          <input type="checkbox" checked={checked} onChange={() => toggleSelect(item.Ticket_id)} aria-label={`Chọn ${item.Fullname}`} />
        </td>

        <td className="py-2 px-2">
          <div className="flex items-start gap-2">
            <img
              src={item.Avatar_url || avatarFallback(item.Fullname, 'ff0000')}
              alt=""
              className="w-8 h-8 rounded-full object-cover border border-gray-200 shrink-0"
              onError={(e) => { e.target.onerror = null; e.target.src = avatarFallback(item.Fullname, 'ff0000'); }}
            />
            <div className="min-w-0 flex-1">
              {editing ? (
                <input className={inputCls} value={draft.Fullname} disabled={inlineDisabledInfo} onChange={e => set({ Fullname: e.target.value })} aria-label="Họ tên" />
              ) : (
                <div className="font-bold text-[13px] text-gray-800 leading-snug break-words">{item.Fullname || '-'}</div>
              )}
              <div className="font-mono text-[10.5px] text-[#1e3a8a] mt-0.5 break-all">{item.Ticket_id}</div>
            </div>
          </div>
        </td>

        <td className="py-2 px-2 text-xs text-gray-700">
          {editing ? (
            <div className="flex flex-col gap-1">
              <input className={inputCls} value={draft.Phone} disabled={inlineDisabledInfo} onChange={e => set({ Phone: e.target.value })} placeholder="SĐT" aria-label="Số điện thoại" />
              <input className={inputCls} value={draft.Email} disabled={inlineDisabledInfo} onChange={e => set({ Email: e.target.value })} placeholder="Email" aria-label="Email" />
            </div>
          ) : (
            <>
              {item.Phone ? <a href={`tel:${item.Phone}`} className="font-mono text-[#1e3a8a] font-semibold">{item.Phone}</a> : <span className="text-gray-300">-</span>}
              {line(item.Email, 'text-[11px] text-gray-500')}
            </>
          )}
        </td>

        <td className="py-2 px-2 text-xs text-gray-700">
          {editing ? (
            <div className="flex flex-col gap-1">
              <input className={inputCls} value={draft.Role} disabled={inlineDisabledInfo} onChange={e => set({ Role: e.target.value })} placeholder="Chức danh hiệp hội" aria-label="Chức danh hiệp hội" />
              <input className={inputCls} value={draft.Position} disabled={inlineDisabledInfo} onChange={e => set({ Position: e.target.value })} placeholder="Chức vụ" aria-label="Chức vụ" />
              <input className={inputCls} value={draft.Company} disabled={inlineDisabledInfo} onChange={e => set({ Company: e.target.value })} placeholder="Công ty / đơn vị" aria-label="Công ty hoặc đơn vị" />
            </div>
          ) : (
            <>
              {line(item.Role, 'font-semibold text-gray-800')}
              {line(item.Position)}
              {line(item.Company, 'text-gray-500')}
              {!item.Role && !item.Position && !item.Company && <span className="text-gray-300">-</span>}
            </>
          )}
        </td>

        <td className="py-2 px-2 text-xs text-gray-700">
          {editing ? (
            <div className="flex flex-col gap-1">
              <select className={inputCls} value={draft.Attendee_type || ''} disabled={inlineDisabledTicket} onChange={e => set({ Attendee_type: e.target.value })} aria-label="Tư cách">
                <option value="">Chưa rõ</option>
                <option value="member">Hội viên</option>
                <option value="guest">Khách</option>
              </select>
              <label className="flex items-center gap-1 text-[11px] font-semibold">
                <input type="checkbox" checked={!!draft.Attend_gala} disabled={inlineDisabledTicket} onChange={e => set({ Attend_gala: e.target.checked })} /> Dự Gala
              </label>
              {draft.Attend_gala && (
                <input className={inputCls} type="number" min="0" step="1000" value={draft.Gala_fee} disabled={inlineDisabledTicket} onChange={e => set({ Gala_fee: e.target.value })} placeholder="Số tiền (0 = miễn phí)" aria-label="Số tiền Gala" />
              )}
            </div>
          ) : (
            <>
              {item.Attendee_type
                ? <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded ${item.Attendee_type === 'member' ? 'bg-blue-50 text-[#1e3a8a]' : 'bg-gray-100 text-gray-600'}`}>{TYPE_LABEL[item.Attendee_type]}</span>
                : <span className="text-gray-300">-</span>}
              {item.Attend_gala && <div className="mt-1 font-mono text-[11px] text-gray-600">{fmtMoney(item.Gala_fee)}</div>}
            </>
          )}
        </td>

        <td className="py-2 px-2"><PayCell item={item} /></td>

        <td className="py-2 px-2">
          {editing ? (
            <div className="flex flex-col gap-1">
              <button type="button" onClick={() => saveEdit(item)} disabled={saving || !dirty} className="px-2 py-1 rounded bg-[#1e3a8a] text-white text-[11px] font-bold hover:bg-[#172554] disabled:opacity-40">Lưu</button>
              <button type="button" onClick={cancelEdit} disabled={saving} className="px-2 py-1 rounded border border-gray-300 text-gray-600 text-[11px] font-bold hover:bg-gray-100">Hủy</button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              {(canEditInfo || canPay) && (
                <button type="button" onClick={() => startEdit(item)} title="Sửa ngay trên dòng" aria-label={`Sửa ${item.Fullname}`} className="w-7 h-7 flex items-center justify-center rounded border border-gray-300 text-gray-600 hover:border-[#1e3a8a] hover:text-[#1e3a8a]">
                  <i className="ph ph-pencil-simple text-sm"></i>
                </button>
              )}
              <button type="button" onClick={() => setModal({ item, form: draftFrom(item) })} title="Chi tiết" aria-label={`Chi tiết ${item.Fullname}`} className="w-7 h-7 flex items-center justify-center rounded border border-gray-300 text-gray-600 hover:border-[#1e3a8a] hover:text-[#1e3a8a]">
                <i className="ph ph-arrows-out-simple text-sm"></i>
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  };

  const renderCard = (item) => {
    const subtitle = [item.Role, item.Position, item.Company].filter(Boolean).join(' · ');
    return (
      <div key={item.Ticket_id} className="border border-gray-200 rounded-lg p-3 bg-white">
        <div className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={selected.has(item.Ticket_id)} onChange={() => toggleSelect(item.Ticket_id)} aria-label={`Chọn ${item.Fullname}`} />
          <img src={item.Avatar_url || avatarFallback(item.Fullname, 'ff0000')} alt="" className="w-10 h-10 rounded-full object-cover border border-gray-200 shrink-0" onError={(e) => { e.target.onerror = null; e.target.src = avatarFallback(item.Fullname, 'ff0000'); }} />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-[14px] text-gray-800 break-words leading-snug">{item.Fullname}</div>
            <div className="font-mono text-[10.5px] text-[#1e3a8a] break-all">{item.Ticket_id}</div>
            {subtitle && <div className="mt-1 text-[12px] text-gray-600 break-words">{subtitle}</div>}
            <div className="mt-1 text-[12px] text-gray-500">{[item.Phone, item.Email].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div className="mt-2 flex items-end justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            {item.Attendee_type && <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600">{TYPE_LABEL[item.Attendee_type]}</span>}
            <PayCell item={item} />
          </div>
          <button type="button" onClick={() => setModal({ item, form: draftFrom(item) })} className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-md border border-[#1e3a8a] text-[#1e3a8a] text-[12px] font-bold bg-white">
            <i className="ph ph-pencil-simple text-sm"></i> Sửa
          </button>
        </div>
      </div>
    );
  };

  // ---------- cửa sổ chi tiết (đầy đủ trường; dùng trên điện thoại) ----------
  const renderModal = () => {
    if (!modal) return null;
    const { item, form } = modal;
    const setForm = (patch) => patchDraft((fn) => setModal(m => ({ ...m, form: fn(m.form) })), patch);
    const changed = changedKeysOf(item, form, ALL_KEYS).filter(k => (PERSON_KEYS.includes(k) ? canEditInfo : canPay));
    const dis = !canEditInfo;
    const disT = !canPay;
    const field = (label, children) => (
      <label className="flex flex-col gap-1 text-[11px] font-bold text-gray-500 uppercase tracking-wide">{label}<span className="normal-case font-normal">{children}</span></label>
    );
    const onSave = async () => {
      const keys = ALL_KEYS.filter(k => (PERSON_KEYS.includes(k) ? canEditInfo : canPay));
      if (await saveChanges(item, form, keys)) { setModal(null); showToast('Đã lưu', 'success'); }
    };
    return (
      <div className="fixed inset-0 z-[70] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !saving && setModal(null)}>
        <div className="bg-white w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto rounded-t-xl sm:rounded-xl shadow-2xl" onClick={e => e.stopPropagation()}>
          <div className="sticky top-0 bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between">
            <div className="min-w-0">
              <div className="font-bold text-gray-800 truncate">{item.Fullname}</div>
              <div className="font-mono text-[11px] text-[#1e3a8a]">{item.Ticket_id}</div>
            </div>
            <button type="button" onClick={() => !saving && setModal(null)} aria-label="Đóng" className="text-gray-400 hover:text-gray-700"><i className="ph ph-x text-xl"></i></button>
          </div>

          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {field('Họ tên', <input className={inputCls} value={form.Fullname} disabled={dis} onChange={e => setForm({ Fullname: e.target.value })} />)}
            {field('Tên gọi khác', <input className={inputCls} value={form.Alt_name} disabled={dis} onChange={e => setForm({ Alt_name: e.target.value })} />)}
            {field('Số điện thoại', <input className={inputCls} value={form.Phone} disabled={dis} onChange={e => setForm({ Phone: e.target.value })} />)}
            {field('Email', <input className={inputCls} value={form.Email} disabled={dis} onChange={e => setForm({ Email: e.target.value })} />)}
            {field('Xưng hô', (
              <select className={inputCls} value={form.Gender || ''} disabled={dis} onChange={e => setForm({ Gender: e.target.value })}>
                <option value="">Khác / chưa rõ</option>
                <option value="male">Anh (nam)</option>
                <option value="female">Chị (nữ)</option>
              </select>
            ))}
            {field('Chức danh hiệp hội', <input className={inputCls} value={form.Role} disabled={dis} onChange={e => setForm({ Role: e.target.value })} />)}
            {field('Chức vụ', <input className={inputCls} value={form.Position} disabled={dis} onChange={e => setForm({ Position: e.target.value })} />)}
            {field('Công ty / đơn vị', <input className={inputCls} value={form.Company} disabled={dis} onChange={e => setForm({ Company: e.target.value })} />)}
            <div className="sm:col-span-2">{field('Link ảnh chân dung (https)', <input className={inputCls} value={form.Avatar_url} disabled={dis} onChange={e => setForm({ Avatar_url: e.target.value })} />)}</div>
            <div className="sm:col-span-2">{field('Ghi chú', <textarea className={`${inputCls} h-16`} value={form.Note} disabled={dis} onChange={e => setForm({ Note: e.target.value })} />)}</div>

            {field('Tư cách', (
              <select className={inputCls} value={form.Attendee_type || ''} disabled={disT} onChange={e => setForm({ Attendee_type: e.target.value })}>
                <option value="">Chưa rõ</option>
                <option value="member">Hội viên</option>
                <option value="guest">Khách</option>
              </select>
            ))}
            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-2 text-[12px] font-semibold text-gray-700 mt-4">
                <input type="checkbox" checked={!!form.Attend_gala} disabled={disT} onChange={e => setForm({ Attend_gala: e.target.checked })} /> Dự Gala
              </label>
              {form.Attend_gala && (
                <input className={inputCls} type="number" min="0" step="1000" value={form.Gala_fee} disabled={disT} onChange={e => setForm({ Gala_fee: e.target.value })} placeholder="Số tiền (0 = miễn phí)" aria-label="Số tiền Gala" />
              )}
            </div>

            <div className="sm:col-span-2 text-[11px] text-gray-500 border-t border-gray-100 pt-2 flex flex-wrap gap-x-4 gap-y-1">
              <span>Đăng ký: {fmtTime(item.Registered_at)}</span>
              <span>Check-in: {fmtTime(item.Checked_in_at)}</span>
              <span>Thu tiền: {fmtTime(item.Paid_at)}</span>
            </div>
          </div>

          <div className="sticky bottom-0 bg-white border-t border-gray-100 px-4 py-3 flex items-center justify-between gap-2">
            <PayCell item={item} />
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setModal(null)} disabled={saving} className="px-4 py-2 rounded border border-gray-300 text-gray-600 text-sm font-bold hover:bg-gray-100">Đóng</button>
              <button type="button" onClick={onSave} disabled={saving || changed.length === 0} className="px-4 py-2 rounded bg-[#1e3a8a] text-white text-sm font-bold hover:bg-[#172554] disabled:opacity-40">Lưu</button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const statCards = [
    { label: 'Tổng đăng ký', value: stats.total, color: 'text-gray-800' },
    { label: 'Dự Gala', value: `${stats.gala}${stats.free ? ` (${stats.free} miễn phí)` : ''}`, color: 'text-[#1e3a8a]' },
    { label: 'Đã thu', value: `${stats.paidCount}/${stats.payableCount}`, color: 'text-green-600' },
    { label: 'Tiền đã thu', value: fmtMoney(stats.collected), color: 'text-green-600' },
    { label: 'Còn phải thu', value: fmtMoney(stats.remaining), color: 'text-amber-600' }
  ];

  return (
    <div className="flex flex-col gap-3 h-full min-h-0 bg-white rounded-xl border border-gray-100 shadow-sm p-3 sm:p-4 font-sans">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base sm:text-lg font-bold text-[#1e3a8a] flex items-center gap-2"><i className="ph ph-address-book text-xl"></i> Khách mời · {eventId}</h2>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => fetchList(false)} disabled={loading || saving} className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-xs font-semibold hover:border-[#1e3a8a] hover:text-[#1e3a8a] flex items-center gap-1.5 disabled:opacity-40">
            <i className="ph ph-arrows-clockwise text-sm"></i> Tải lại
          </button>
          {can('ticket.view') && (
            <Link to={`/event/registrations/${eventId}`} className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-xs font-semibold hover:border-[#1e3a8a] hover:text-[#1e3a8a] flex items-center gap-1.5">
              <i className="ph ph-qr-code text-sm"></i> Màn check-in
            </Link>
          )}
        </div>
      </div>

      <div className="shrink-0 grid grid-cols-2 md:grid-cols-5 gap-2">
        {statCards.map(c => (
          <div key={c.label} className="bg-gray-50 border border-gray-200 py-2 px-3 rounded-lg">
            <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">{c.label}</span>
            <span className={`text-base font-black font-mono leading-tight ${c.color}`}>{loading ? '...' : c.value}</span>
          </div>
        ))}
      </div>

      <div className="shrink-0 flex flex-col md:flex-row md:items-center gap-2">
        <div className="relative w-full md:w-[300px]">
          <i className="ph ph-magnifying-glass absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"></i>
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Tìm tên, mã vé, SĐT, email, đơn vị..."
            className="w-full pl-8 pr-2 py-1.5 border border-gray-300 rounded text-xs outline-none focus:border-[#1e3a8a] bg-gray-50 focus:bg-white"
          />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="border border-gray-300 rounded px-2 py-1.5 text-xs bg-white" aria-label="Lọc theo tư cách">
          <option value="all">Mọi tư cách</option>
          <option value="member">Hội viên</option>
          <option value="guest">Khách</option>
        </select>
        <select value={galaFilter} onChange={e => setGalaFilter(e.target.value)} className="border border-gray-300 rounded px-2 py-1.5 text-xs bg-white" aria-label="Lọc theo Gala">
          <option value="all">Mọi trạng thái Gala</option>
          <option value="gala">Dự Gala</option>
          <option value="unpaid">Chưa thu</option>
          <option value="paid">Đã thu</option>
          <option value="free">Miễn phí</option>
          <option value="nogala">Không dự Gala</option>
        </select>
        <span className="text-[11px] text-gray-400 md:ml-auto">Hiển thị {filtered.length}/{registrations.length}</span>
      </div>

      {selected.size > 0 && (
        <div className="shrink-0 flex flex-wrap items-center gap-3 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 text-xs">
          <span className="font-bold text-[#1e3a8a]">Đã chọn {selected.size}</span>
          {canPay && (
            <button type="button" onClick={() => setBulkOpen(true)} disabled={saving} className="px-3 py-1.5 rounded bg-green-600 text-white font-bold hover:bg-green-700 disabled:opacity-40">Xác nhận đã thu</button>
          )}
          <button type="button" onClick={() => setSelected(new Set())} className="px-3 py-1.5 rounded border border-gray-300 text-gray-600 font-bold bg-white hover:bg-gray-100">Bỏ chọn</button>
        </div>
      )}

      {error && <div className="shrink-0 bg-red-50 border border-red-100 text-red-600 text-xs rounded px-3 py-2">{error}</div>}

      <div className="flex-1 min-h-0 overflow-auto">
        <div className="md:hidden flex flex-col gap-2">
          {loading ? <div className="text-center text-sm text-gray-400 py-8">Đang tải...</div>
            : filtered.length > 0 ? filtered.map(renderCard)
              : <div className="text-center text-sm text-gray-400 py-8">Không có khách phù hợp.</div>}
        </div>

        <table className="hidden md:table w-full table-fixed border-collapse text-left">
          <colgroup>
            <col style={{ width: '3%' }} />
            <col style={{ width: '19%' }} />
            <col style={{ width: '19%' }} />
            <col style={{ width: '22%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '9%' }} />
          </colgroup>
          <thead className="sticky top-0 z-10">
            <tr className="bg-blue-50 text-[#1e3a8a] text-[11px] uppercase tracking-wider border-b border-blue-100 select-none">
              <th className="py-2 px-2 text-center"><input type="checkbox" checked={allFilteredSelected} onChange={toggleSelectAll} aria-label="Chọn tất cả đang hiển thị" /></th>
              <th className="py-2 px-2 font-bold">Họ tên</th>
              <th className="py-2 px-2 font-bold">Liên hệ</th>
              <th className="py-2 px-2 font-bold">Chức danh / đơn vị</th>
              <th className="py-2 px-2 font-bold">Tư cách / Gala</th>
              <th className="py-2 px-2 font-bold">Thanh toán</th>
              <th className="py-2 px-2" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="text-center text-sm text-gray-400 py-8">Đang tải...</td></tr>
            ) : filtered.length > 0 ? filtered.map(renderRow) : (
              <tr><td colSpan={7} className="text-center text-sm text-gray-400 py-8">Không có khách phù hợp.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {renderModal()}

      {bulkOpen && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4" onClick={() => !saving && setBulkOpen(false)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-gray-800 mb-2">Xác nhận đã thu tiền Gala</h3>
            {bulkEligible.length > 0 ? (
              <p className="text-sm text-gray-600">Xác nhận <b>{bulkEligible.length}</b> người đã thu, tổng <b>{fmtMoney(bulkTotal)}</b>.</p>
            ) : (
              <p className="text-sm text-gray-600">Không có ai trong số đã chọn cần thu tiền.</p>
            )}
            {bulkItems.length - bulkEligible.length > 0 && (
              <p className="text-xs text-gray-400 mt-2">Bỏ qua {bulkItems.length - bulkEligible.length} người (đã thu, miễn phí hoặc không dự Gala).</p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setBulkOpen(false)} disabled={saving} className="px-4 py-2 rounded border border-gray-300 text-gray-600 text-sm font-bold hover:bg-gray-100">Hủy</button>
              <button type="button" onClick={runBulkPaid} disabled={saving || bulkEligible.length === 0} className="px-4 py-2 rounded bg-green-600 text-white text-sm font-bold hover:bg-green-700 disabled:opacity-40">
                {saving ? 'Đang lưu...' : 'Xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`fixed bottom-6 right-6 z-[80] text-white px-4 py-3 rounded-xl shadow-2xl text-sm font-semibold flex items-center gap-3 ${toast.type === 'error' ? 'bg-red-600' : toast.type === 'success' ? 'bg-green-600' : 'bg-gray-800'}`}>
          <span>{toast.msg}</span>
          {toast.undo && (
            <button type="button" onClick={() => { const fn = toast.undo; setToast(null); fn(); }} className="underline font-bold">Hoàn tác</button>
          )}
        </div>
      )}
    </div>
  );
}
