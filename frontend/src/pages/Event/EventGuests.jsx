// src/pages/Event/EventGuests.jsx
// Màn hình "Danh sách tham gia" (trước ngày lễ): xem danh sách, sửa thông tin ngay trên dòng, kiểm soát thanh toán Gala,
// đưa thiệp mời vào hàng chờ gửi. Tách khỏi màn hình "Quản lý check-in" (EventRegistrations).
// Quyền: ticket.edit (sửa thông tin), ticket.pay (Gala, thu tiền), ticket.invite (thiệp mời).
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { avatarFallback } from '../../utils/media';
import { can } from '../../utils/permissions';

const TYPE_LABEL = { member: 'Hội viên', guest: 'Khách' };
const GENDER_LABEL = { male: 'Anh', female: 'Chị' };
// Giá mặc định khi tick "Dự Gala": giữ khớp với hằng FEE ở js/form.js của trang web đăng ký. BTC sửa lại được (0 = miễn phí).
const GALA_FEE_DEFAULT = { member: 450000, guest: 500000 };
// Đổi thành true khi luồng n8n gửi thiệp đã chạy: lúc đó thông báo không còn nhắc "chưa gửi đi".
const INVITE_SENDER_READY = false;

const PERSON_KEYS = ['Fullname', 'Alt_name', 'Gender', 'Phone', 'Email', 'Role', 'Position', 'Company', 'Note', 'Avatar_url'];
const TICKET_KEYS = ['Attendee_type', 'Attend_gala', 'Gala_fee'];
const INLINE_KEYS = ['Fullname', 'Gender', 'Phone', 'Email', 'Role', 'Position', 'Company', 'Attendee_type', 'Attend_gala', 'Gala_fee'];
const ALL_KEYS = [...PERSON_KEYS, ...TICKET_KEYS];

// Trạng thái thiệp: todo=Chưa gửi, queued=Chờ gửi, doing=Đang gửi, done=Đã gửi, error=Gửi lỗi, pending=Tạm giữ
const INVITE_LABEL = { todo: 'Chưa gửi', queued: 'Chờ gửi', doing: 'Đang gửi', done: 'Đã gửi', error: 'Gửi lỗi', pending: 'Tạm giữ' };
const INVITE_STYLE = {
  todo: 'bg-gray-100 text-gray-600',
  queued: 'bg-blue-100 text-blue-700',
  doing: 'bg-amber-100 text-amber-700',
  done: 'bg-green-100 text-green-700',
  error: 'bg-red-100 text-red-700',
  pending: 'bg-slate-200 text-slate-600'
};

// Luật xếp hàng thiệp: PHẢI khớp backend/src/modules/cms/event/invite.rules.js (server mới là nơi quyết định thật).
const INVITE_FROM = { queue: ['todo', 'error'], resend: ['done'], unqueue: ['queued'] };
const INVITE_WHY = {
  todo: 'chưa nằm trong hàng chờ', queued: 'đã trong hàng chờ', doing: 'đang gửi',
  done: 'đã gửi (dùng Gửi lại)', error: 'gửi lỗi trước đó', pending: 'đang tạm giữ'
};
const inviteVerdict = (action, r) => {
  const status = r.Invite_status || 'todo';
  if (!INVITE_FROM[action].includes(status)) return { ok: false, reason: INVITE_WHY[status] || 'không hợp lệ' };
  if (action !== 'unqueue' && !text(r.Email)) return { ok: false, reason: 'thiếu email' };
  return { ok: true };
};

function text(v) { return (v == null ? '' : String(v)).trim(); }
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

const inputCls = 'w-full border border-gray-300 rounded px-2 py-1.5 text-sm outline-none focus:border-[#1e3a8a] focus:ring-1 focus:ring-blue-100 bg-white disabled:bg-gray-100 disabled:text-gray-400';
const selectCls = 'border border-gray-300 rounded px-2 py-1.5 text-sm bg-white';

export default function EventGuests() {
  const { id: eventId } = useParams();
  const canEditInfo = can('ticket.edit');
  const canPay = can('ticket.pay');
  const canInvite = can('ticket.invite');

  const [eventTitle, setEventTitle] = useState('');
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [galaFilter, setGalaFilter] = useState('all');
  const [inviteFilter, setInviteFilter] = useState('all');

  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [modal, setModal] = useState(null); // { item, form }
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [bulk, setBulk] = useState(null); // 'pay' | 'invite' | 'unqueue'
  const [viewImage, setViewImage] = useState(null); // { url, name }
  const [toast, setToast] = useState(null); // { msg, type, undo }
  const toastTimer = useRef(null);

  const showToast = (msg, type = 'default', undo = null, ms = 3500) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, type, undo });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 9000 : ms);
  };
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // Esc đóng ảnh phóng to
  useEffect(() => {
    if (!viewImage) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setViewImage(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewImage]);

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

  // Tên sự kiện hiện cạnh tiêu đề (không lấy được thì hiện mã sự kiện)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await apiService.get(`${ENDPOINTS.GET_EVENT}?page=1&limit=100&status=all`);
        const ev = res?.success && Array.isArray(res.data) ? res.data.find(e => e.Event_id === eventId) : null;
        if (alive && ev?.Title) setEventTitle(ev.Title);
      } catch { /* giữ mã sự kiện */ }
    })();
    return () => { alive = false; };
  }, [eventId]);

  // Tự tải lại nền mỗi 30 giây để thấy thay đổi của người khác; tạm dừng khi đang sửa/lưu để không giật màn hình
  const busy = !!editingId || !!modal || saving || !!bulk;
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
      if (inviteFilter !== 'all' && (r.Invite_status || 'todo') !== inviteFilter) return false;
      if (!q) return true;
      const digits = q.replace(/\D/g, '');
      return [r.Fullname, r.Alt_name, r.Ticket_id, r.Email, r.Company, r.Role, r.Position]
        .some(v => v && String(v).toLowerCase().includes(q))
        || (digits.length >= 3 && r.Phone && r.Phone.includes(digits));
    });
  }, [registrations, searchTerm, typeFilter, galaFilter, inviteFilter]);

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

  // ---------- thiệp mời: xếp hàng / bỏ chờ / gửi lại ----------
  // Chưa gửi thiệp đi: chỉ đổi trạng thái; luồng n8n sau này lấy các vé "Chờ gửi" từng người một.
  const runInvite = async (action, ids) => {
    setSaving(true);
    try {
      const res = await apiService.post(ENDPOINTS.INVITE_QUEUE, { Ticket_ids: ids, action });
      if (!res?.success) { showToast(res?.error || 'Cập nhật thiệp mời thất bại', 'error'); return null; }
      const { changed = [], skipped = [] } = res.data || {};
      changed.forEach(c => applyUpdate(c.Ticket_id, { Invite_status: c.Invite_status }));
      return { changed, skipped };
    } catch {
      showToast('Lỗi kết nối máy chủ', 'error');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const summarizeSkipped = (skipped) => {
    const by = {};
    skipped.forEach(s => { by[s.reason] = (by[s.reason] || 0) + 1; });
    return Object.entries(by).map(([k, v]) => `${v} ${k}`).join(', ');
  };

  const queueOne = async (item) => {
    const r = await runInvite('queue', [item.Ticket_id]);
    if (!r) return;
    if (r.changed.length === 0) { showToast(`Không xếp được: ${summarizeSkipped(r.skipped) || 'không rõ lý do'}`, 'error', null, 5000); return; }
    showToast(`Đã đưa vào hàng chờ gửi: ${item.Fullname}${INVITE_SENDER_READY ? '' : ' (luồng gửi tự động chưa bật nên thiệp chưa đi)'}`, 'success', null, 5000);
  };
  const unqueueOne = async (item) => {
    const r = await runInvite('unqueue', [item.Ticket_id]);
    if (r) showToast(r.changed.length ? 'Đã bỏ khỏi hàng chờ' : `Không đổi được: ${summarizeSkipped(r.skipped)}`, r.changed.length ? 'success' : 'error');
  };
  const resendOne = async (item) => {
    const when = item.Invite_sent_at ? fmtTime(item.Invite_sent_at) : 'trước đó';
    if (!window.confirm(`Thiệp của ${item.Fullname} đã gửi lúc ${when} tới ${item.Email || '(không rõ email)'}.\n\nĐưa vào hàng chờ để gửi lại?`)) return;
    const r = await runInvite('resend', [item.Ticket_id]);
    if (r) showToast(r.changed.length ? 'Đã đưa vào hàng chờ gửi lại' : `Không gửi lại được: ${summarizeSkipped(r.skipped)}`, r.changed.length ? 'success' : 'error', null, 5000);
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
  const payEligible = bulkItems.filter(r => payState(r) === 'unpaid');
  const payTotal = payEligible.reduce((s, r) => s + r.Gala_fee, 0);
  const inviteAction = bulk === 'unqueue' ? 'unqueue' : 'queue';
  const inviteChecks = bulkItems.map(r => ({ r, v: inviteVerdict(inviteAction, r) }));
  const inviteEligible = inviteChecks.filter(x => x.v.ok).map(x => x.r);
  const inviteSkipped = inviteChecks.filter(x => !x.v.ok).map(x => ({ Ticket_id: x.r.Ticket_id, reason: x.v.reason }));

  const runBulkPaid = async () => {
    setSaving(true);
    let ok = 0;
    let fail = 0;
    for (const item of payEligible) {
      try {
        const res = await apiService.post(ENDPOINTS.UPDATE_TICKET_INFO, { Ticket_id: item.Ticket_id, Paid: true });
        if (res?.success) { applyUpdate(item.Ticket_id, res.data); ok += 1; } else fail += 1;
      } catch { fail += 1; }
    }
    setSaving(false);
    setBulk(null);
    setSelected(new Set());
    showToast(fail ? `Đã thu ${ok} người, lỗi ${fail} người (kiểm tra lại danh sách)` : `Đã xác nhận thu ${ok} người`, fail ? 'error' : 'success', null, 5000);
  };

  const runBulkInvite = async () => {
    const r = await runInvite(inviteAction, inviteEligible.map(x => x.Ticket_id));
    setBulk(null);
    if (!r) return;
    setSelected(new Set());
    const verb = inviteAction === 'queue' ? 'đưa vào hàng chờ gửi' : 'bỏ khỏi hàng chờ';
    const extra = inviteAction === 'queue' && !INVITE_SENDER_READY ? ' (luồng gửi tự động chưa bật nên thiệp chưa đi)' : '';
    const skip = r.skipped.length ? `; bỏ qua ${r.skipped.length}: ${summarizeSkipped(r.skipped)}` : '';
    showToast(`Đã ${verb} ${r.changed.length} thiệp${skip}${extra}`, r.changed.length ? 'success' : 'error', null, 7000);
  };

  // ---------- hiển thị từng phần ----------
  const PayCell = ({ item }) => {
    const s = payState(item);
    if (s === 'none') return <span className="text-[13px] text-gray-400">Không dự Gala</span>;
    if (s === 'free') return <span className="inline-block text-[13px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-700">Miễn phí</span>;
    if (s === 'paid') {
      return (
        <div className="flex flex-col gap-0.5">
          <span className="inline-block w-fit text-[13px] font-bold px-2 py-0.5 rounded bg-green-100 text-green-700">Đã thu</span>
          <span className="text-[12.5px] text-gray-400">{fmtTime(item.Paid_at)}</span>
          {canPay && (
            <button type="button" onClick={() => unpay(item)} disabled={saving} className="w-fit text-[13px] text-gray-500 underline hover:text-red-600 disabled:opacity-40">Hủy thu</button>
          )}
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-1">
        <span className="inline-block w-fit text-[13px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700">Chưa thu</span>
        {canPay && (
          <button
            type="button"
            onClick={() => setPaid(item, true, true)}
            disabled={saving}
            className="w-fit px-2.5 py-1 rounded bg-green-600 text-white text-[13px] font-bold hover:bg-green-700 active:scale-95 disabled:opacity-40"
          >
            Đã thu
          </button>
        )}
      </div>
    );
  };

  const InviteCell = ({ item }) => {
    const st = item.Invite_status || 'todo';
    const noEmail = !text(item.Email);
    return (
      <div className="flex flex-col gap-1">
        <span className={`inline-block w-fit text-[13px] font-bold px-2 py-0.5 rounded ${INVITE_STYLE[st] || INVITE_STYLE.todo}`}>{INVITE_LABEL[st] || st}</span>
        {st === 'done' && item.Invite_sent_at && <span className="text-[12.5px] text-gray-400">{fmtTime(item.Invite_sent_at)}</span>}
        {canInvite && (st === 'todo' || st === 'error') && (
          noEmail
            ? <span className="text-[12.5px] text-red-500">Thiếu email</span>
            : (
              <button type="button" onClick={() => queueOne(item)} disabled={saving} className="w-fit px-2.5 py-1 rounded bg-[#1e3a8a] text-white text-[13px] font-bold hover:bg-[#172554] active:scale-95 disabled:opacity-40">
                {st === 'error' ? 'Gửi lại' : 'Gửi thiệp'}
              </button>
            )
        )}
        {canInvite && st === 'queued' && (
          <button type="button" onClick={() => unqueueOne(item)} disabled={saving} className="w-fit text-[13px] text-gray-500 underline hover:text-red-600 disabled:opacity-40">Bỏ chờ</button>
        )}
        {canInvite && st === 'done' && (
          <button type="button" onClick={() => resendOne(item)} disabled={saving} className="w-fit text-[13px] text-gray-500 underline hover:text-[#1e3a8a] disabled:opacity-40">Gửi lại</button>
        )}
      </div>
    );
  };

  const Avatar = ({ item, size }) => {
    const has = !!item.Avatar_url;
    return (
      <img
        src={item.Avatar_url || avatarFallback(item.Fullname, 'ff0000')}
        alt=""
        title={has ? 'Bấm để xem ảnh lớn' : undefined}
        onClick={has ? () => setViewImage({ url: item.Avatar_url, name: item.Fullname }) : undefined}
        className={`${size} rounded-full object-cover border border-gray-200 shrink-0 ${has ? 'cursor-zoom-in hover:ring-2 hover:ring-[#1e3a8a]/40' : ''}`}
        onError={(e) => { e.target.onerror = null; e.target.src = avatarFallback(item.Fullname, 'ff0000'); }}
      />
    );
  };

  const line = (v, cls = '') => (v ? <div className={`truncate ${cls}`} title={v}>{v}</div> : null);

  const renderRow = (item, idx) => {
    const editing = editingId === item.Ticket_id;
    const checked = selected.has(item.Ticket_id);
    const dirty = editing && changedKeysOf(item, draft, INLINE_KEYS).length > 0;
    const set = (patch) => patchDraft(setDraft, patch);
    const noInfo = !canEditInfo;
    const noTicket = !canPay;
    const zebra = idx % 2 === 0 ? 'bg-white' : 'bg-slate-100/80';

    return (
      <tr key={item.Ticket_id} className={`border-b border-gray-200 align-top ${editing ? 'bg-blue-100/60' : `${zebra} hover:bg-blue-50`}`}>
        <td className="py-2.5 px-2 text-center">
          <input type="checkbox" className="w-4 h-4" checked={checked} onChange={() => toggleSelect(item.Ticket_id)} aria-label={`Chọn ${item.Fullname}`} />
        </td>

        <td className="py-2.5 px-2">
          <div className="flex items-start gap-2.5">
            <Avatar item={item} size="w-10 h-10" />
            <div className="min-w-0 flex-1">
              {editing ? (
                <div className="flex gap-1">
                  <select className={`${inputCls} !w-[4.5rem] shrink-0`} value={draft.Gender || ''} disabled={noInfo} onChange={e => set({ Gender: e.target.value })} aria-label="Xưng hô">
                    <option value="">Khác</option>
                    <option value="male">Anh</option>
                    <option value="female">Chị</option>
                  </select>
                  <input className={inputCls} value={draft.Fullname} disabled={noInfo} onChange={e => set({ Fullname: e.target.value })} aria-label="Họ tên" />
                </div>
              ) : (
                <div className="font-bold text-[15px] text-gray-800 leading-snug break-words">{item.Fullname || '-'}</div>
              )}
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2">
                {!editing && GENDER_LABEL[item.Gender] && <span className="text-[12.5px] font-semibold text-gray-500">{GENDER_LABEL[item.Gender]}</span>}
                <span className="font-mono text-[12.5px] text-[#1e3a8a] break-all">{item.Ticket_id}</span>
              </div>
            </div>
          </div>
        </td>

        <td className="py-2.5 px-2 text-sm text-gray-700">
          {editing ? (
            <div className="flex flex-col gap-1">
              <input className={inputCls} value={draft.Phone} disabled={noInfo} onChange={e => set({ Phone: e.target.value })} placeholder="SĐT" aria-label="Số điện thoại" />
              <input className={inputCls} value={draft.Email} disabled={noInfo} onChange={e => set({ Email: e.target.value })} placeholder="Email" aria-label="Email" />
            </div>
          ) : (
            <>
              {item.Phone ? <a href={`tel:${item.Phone}`} className="font-mono text-[#1e3a8a] font-semibold">{item.Phone}</a> : <span className="text-gray-300">-</span>}
              {line(item.Email, 'text-[13px] text-gray-500')}
            </>
          )}
        </td>

        <td className="py-2.5 px-2 text-sm text-gray-700">
          {editing ? (
            <div className="flex flex-col gap-1">
              <input className={inputCls} value={draft.Role} disabled={noInfo} onChange={e => set({ Role: e.target.value })} placeholder="Chức danh hiệp hội" aria-label="Chức danh hiệp hội" />
              <input className={inputCls} value={draft.Position} disabled={noInfo} onChange={e => set({ Position: e.target.value })} placeholder="Chức vụ" aria-label="Chức vụ" />
              <input className={inputCls} value={draft.Company} disabled={noInfo} onChange={e => set({ Company: e.target.value })} placeholder="Công ty / đơn vị" aria-label="Công ty hoặc đơn vị" />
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

        <td className="py-2.5 px-2 text-sm text-gray-700">
          {editing ? (
            <div className="flex flex-col gap-1">
              <select className={inputCls} value={draft.Attendee_type || ''} disabled={noTicket} onChange={e => set({ Attendee_type: e.target.value })} aria-label="Tư cách">
                <option value="">Chưa rõ</option>
                <option value="member">Hội viên</option>
                <option value="guest">Khách</option>
              </select>
              <label className="flex items-center gap-1.5 text-[13px] font-semibold">
                <input type="checkbox" className="w-4 h-4" checked={!!draft.Attend_gala} disabled={noTicket} onChange={e => set({ Attend_gala: e.target.checked })} /> Dự Gala
              </label>
              {draft.Attend_gala && (
                <input className={inputCls} type="number" min="0" step="1000" value={draft.Gala_fee} disabled={noTicket} onChange={e => set({ Gala_fee: e.target.value })} placeholder="Số tiền (0 = miễn phí)" aria-label="Số tiền Gala" />
              )}
            </div>
          ) : (
            <>
              {item.Attendee_type
                ? <span className={`inline-block text-[13px] font-bold px-2 py-0.5 rounded ${item.Attendee_type === 'member' ? 'bg-blue-50 text-[#1e3a8a]' : 'bg-gray-200 text-gray-600'}`}>{TYPE_LABEL[item.Attendee_type]}</span>
                : <span className="text-gray-300">-</span>}
              {item.Attend_gala && <div className="mt-1 font-mono text-[13px] text-gray-600">{fmtMoney(item.Gala_fee)}</div>}
            </>
          )}
        </td>

        <td className="py-2.5 px-2"><PayCell item={item} /></td>
        <td className="py-2.5 px-2"><InviteCell item={item} /></td>

        <td className="py-2.5 px-2">
          {editing ? (
            <div className="flex flex-col gap-1">
              <button type="button" onClick={() => saveEdit(item)} disabled={saving || !dirty} className="px-2 py-1.5 rounded bg-[#1e3a8a] text-white text-[13px] font-bold hover:bg-[#172554] disabled:opacity-40">Lưu</button>
              <button type="button" onClick={cancelEdit} disabled={saving} className="px-2 py-1.5 rounded border border-gray-300 text-gray-600 text-[13px] font-bold hover:bg-gray-100 bg-white">Hủy</button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              {(canEditInfo || canPay) && (
                <button type="button" onClick={() => startEdit(item)} title="Sửa ngay trên dòng" aria-label={`Sửa ${item.Fullname}`} className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:border-[#1e3a8a] hover:text-[#1e3a8a]">
                  <i className="ph ph-pencil-simple text-base"></i>
                </button>
              )}
              <button type="button" onClick={() => setModal({ item, form: draftFrom(item) })} title="Chi tiết" aria-label={`Chi tiết ${item.Fullname}`} className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:border-[#1e3a8a] hover:text-[#1e3a8a]">
                <i className="ph ph-arrows-out-simple text-base"></i>
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  };

  const renderCard = (item, idx) => {
    const subtitle = [item.Role, item.Position, item.Company].filter(Boolean).join(' · ');
    return (
      <div key={item.Ticket_id} className={`border border-gray-200 rounded-lg p-3 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-100/80'}`}>
        <div className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 w-4 h-4" checked={selected.has(item.Ticket_id)} onChange={() => toggleSelect(item.Ticket_id)} aria-label={`Chọn ${item.Fullname}`} />
          <Avatar item={item} size="w-11 h-11" />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-[16px] text-gray-800 break-words leading-snug">{GENDER_LABEL[item.Gender] ? `${GENDER_LABEL[item.Gender]} ` : ''}{item.Fullname}</div>
            <div className="font-mono text-[12.5px] text-[#1e3a8a] break-all">{item.Ticket_id}</div>
            {subtitle && <div className="mt-1 text-[14px] text-gray-600 break-words">{subtitle}</div>}
            <div className="mt-1 text-[14px] text-gray-500 break-words">{[item.Phone, item.Email].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div className="mt-2 flex items-start justify-between gap-2">
          <div className="flex items-start gap-3 flex-wrap">
            {item.Attendee_type && <span className="text-[13px] font-bold px-2 py-0.5 rounded bg-gray-200 text-gray-600">{TYPE_LABEL[item.Attendee_type]}</span>}
            <PayCell item={item} />
            <InviteCell item={item} />
          </div>
          <button type="button" onClick={() => setModal({ item, form: draftFrom(item) })} className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-md border border-[#1e3a8a] text-[#1e3a8a] text-[14px] font-bold bg-white">
            <i className="ph ph-pencil-simple text-base"></i> Sửa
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
      <label className="flex flex-col gap-1 text-[13px] font-bold text-gray-500 uppercase tracking-wide">{label}<span className="normal-case font-normal">{children}</span></label>
    );
    const onSave = async () => {
      const keys = ALL_KEYS.filter(k => (PERSON_KEYS.includes(k) ? canEditInfo : canPay));
      if (await saveChanges(item, form, keys)) { setModal(null); showToast('Đã lưu', 'success'); }
    };
    return (
      <div className="fixed inset-0 z-[70] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !saving && setModal(null)}>
        <div className="bg-white w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto rounded-t-xl sm:rounded-xl shadow-2xl" onClick={e => e.stopPropagation()}>
          <div className="sticky top-0 bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar item={item} size="w-12 h-12" />
              <div className="min-w-0">
                <div className="font-bold text-[17px] text-gray-800 truncate">{item.Fullname}</div>
                <div className="font-mono text-[13px] text-[#1e3a8a]">{item.Ticket_id}</div>
              </div>
            </div>
            <button type="button" onClick={() => !saving && setModal(null)} aria-label="Đóng" className="text-gray-400 hover:text-gray-700"><i className="ph ph-x text-2xl"></i></button>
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
              <label className="flex items-center gap-2 text-[14px] font-semibold text-gray-700 mt-4">
                <input type="checkbox" className="w-4 h-4" checked={!!form.Attend_gala} disabled={disT} onChange={e => setForm({ Attend_gala: e.target.checked })} /> Dự Gala
              </label>
              {form.Attend_gala && (
                <input className={inputCls} type="number" min="0" step="1000" value={form.Gala_fee} disabled={disT} onChange={e => setForm({ Gala_fee: e.target.value })} placeholder="Số tiền (0 = miễn phí)" aria-label="Số tiền Gala" />
              )}
            </div>

            <div className="sm:col-span-2 text-[13px] text-gray-500 border-t border-gray-100 pt-2 flex flex-wrap gap-x-4 gap-y-1">
              <span>Đăng ký: {fmtTime(item.Registered_at)}</span>
              <span>Check-in: {fmtTime(item.Checked_in_at)}</span>
              <span>Thu tiền: {fmtTime(item.Paid_at)}</span>
              <span>Thiệp: {INVITE_LABEL[item.Invite_status || 'todo']}{item.Invite_sent_at ? ` (${fmtTime(item.Invite_sent_at)})` : ''}</span>
            </div>
          </div>

          <div className="sticky bottom-0 bg-white border-t border-gray-100 px-4 py-3 flex items-center justify-between gap-2">
            <PayCell item={item} />
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setModal(null)} disabled={saving} className="px-4 py-2 rounded border border-gray-300 text-gray-600 text-[15px] font-bold hover:bg-gray-100">Đóng</button>
              <button type="button" onClick={onSave} disabled={saving || changed.length === 0} className="px-4 py-2 rounded bg-[#1e3a8a] text-white text-[15px] font-bold hover:bg-[#172554] disabled:opacity-40">Lưu</button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderBulkDialog = () => {
    if (!bulk) return null;
    const isPay = bulk === 'pay';
    const eligibleCount = isPay ? payEligible.length : inviteEligible.length;
    const skippedText = isPay
      ? (bulkItems.length - payEligible.length > 0 ? `Bỏ qua ${bulkItems.length - payEligible.length} người (đã thu, miễn phí hoặc không dự Gala).` : '')
      : (inviteSkipped.length > 0 ? `Bỏ qua ${inviteSkipped.length} người: ${summarizeSkipped(inviteSkipped)}.` : '');
    const title = isPay ? 'Xác nhận đã thu tiền Gala' : bulk === 'invite' ? 'Gửi thiệp mời' : 'Bỏ khỏi hàng chờ gửi';
    return (
      <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4" onClick={() => !saving && setBulk(null)}>
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5" onClick={e => e.stopPropagation()}>
          <h3 className="font-bold text-[17px] text-gray-800 mb-2">{title}</h3>
          {eligibleCount > 0 ? (
            isPay
              ? <p className="text-[15px] text-gray-600">Xác nhận <b>{eligibleCount}</b> người đã thu, tổng <b>{fmtMoney(payTotal)}</b>.</p>
              : bulk === 'invite'
                ? (
                  <p className="text-[15px] text-gray-600">
                    Đưa <b>{eligibleCount}</b> thiệp vào hàng chờ gửi.
                    {!INVITE_SENDER_READY && <span className="block text-[13px] text-amber-600 mt-1">Luồng gửi tự động chưa bật: thiệp chỉ được xếp hàng, chưa gửi đi.</span>}
                  </p>
                )
                : <p className="text-[15px] text-gray-600">Bỏ <b>{eligibleCount}</b> thiệp khỏi hàng chờ (về "Chưa gửi").</p>
          ) : (
            <p className="text-[15px] text-gray-600">Không có ai trong số đã chọn phù hợp.</p>
          )}
          {skippedText && <p className="text-[13px] text-gray-400 mt-2">{skippedText}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setBulk(null)} disabled={saving} className="px-4 py-2 rounded border border-gray-300 text-gray-600 text-[15px] font-bold hover:bg-gray-100">Hủy</button>
            <button type="button" onClick={isPay ? runBulkPaid : runBulkInvite} disabled={saving || eligibleCount === 0} className={`px-4 py-2 rounded text-white text-[15px] font-bold disabled:opacity-40 ${isPay ? 'bg-green-600 hover:bg-green-700' : 'bg-[#1e3a8a] hover:bg-[#172554]'}`}>
              {saving ? 'Đang lưu...' : 'Xác nhận'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const statCards = [
    { label: 'Đăng ký', value: stats.total, color: 'text-gray-800' },
    { label: 'Dự Gala', value: `${stats.gala}${stats.free ? ` (${stats.free} miễn phí)` : ''}`, color: 'text-[#1e3a8a]' },
    { label: 'Đã thu', value: `${stats.paidCount}/${stats.payableCount}`, color: 'text-green-600' },
    { label: 'Tiền đã thu', value: fmtMoney(stats.collected), color: 'text-green-600' },
    { label: 'Còn phải thu', value: fmtMoney(stats.remaining), color: 'text-amber-600' }
  ];
  const nSel = selected.size;
  const barBtn = 'px-3 py-1.5 rounded text-[14px] font-bold disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="flex flex-col gap-3 h-full min-h-0 bg-white rounded-xl border border-gray-100 shadow-sm p-3 sm:p-4 font-sans text-[15px]">
      {/* Hàng 1: tiêu đề | tên sự kiện, số liệu, nút */}
      <div className="shrink-0 flex flex-wrap xl:flex-nowrap items-center gap-x-4 gap-y-2">
        <h2 className="text-lg sm:text-xl font-bold text-[#1e3a8a] flex items-center gap-2 min-w-0 xl:flex-1">
          <i className="ph ph-address-book text-2xl shrink-0"></i>
          <span className="shrink-0">Danh sách tham gia</span>
          <span className="text-gray-300 font-light shrink-0">|</span>
          <span className="text-gray-600 font-semibold text-base truncate" title={eventTitle || eventId}>{eventTitle || eventId}</span>
        </h2>
        <div className="flex flex-wrap items-stretch gap-2 md:ml-auto xl:ml-0 shrink-0">
          {statCards.map(c => (
            <div key={c.label} className="bg-gray-50 border border-gray-200 py-1 px-3 rounded-lg">
              <span className="block text-[12px] font-bold text-gray-400 uppercase tracking-wide leading-tight">{c.label}</span>
              <span className={`text-[17px] font-black font-mono leading-tight ${c.color}`}>{loading ? '...' : c.value}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={() => fetchList(false)} disabled={loading || saving} className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-[14px] font-semibold hover:border-[#1e3a8a] hover:text-[#1e3a8a] flex items-center gap-1.5 disabled:opacity-40">
            <i className="ph ph-arrows-clockwise text-base"></i> Tải lại
          </button>
          {can('ticket.view') && (
            <Link to={`/event/registrations/${eventId}`} className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-[14px] font-semibold hover:border-[#1e3a8a] hover:text-[#1e3a8a] flex items-center gap-1.5">
              <i className="ph ph-qr-code text-base"></i> Quản lý check-in
            </Link>
          )}
        </div>
      </div>

      {/* Hàng 2: tìm kiếm, bộ lọc và thao tác trên các dòng đã chọn (luôn hiện, không làm nhảy trang) */}
      <div className="shrink-0 flex flex-wrap items-center gap-2">
        <div className="relative w-full md:w-[270px]">
          <i className="ph ph-magnifying-glass absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"></i>
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Tìm tên, mã vé, SĐT, email, đơn vị..."
            className="w-full pl-8 pr-2 py-1.5 border border-gray-300 rounded text-sm outline-none focus:border-[#1e3a8a] bg-gray-50 focus:bg-white"
          />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className={selectCls} aria-label="Lọc theo tư cách">
          <option value="all">Mọi tư cách</option>
          <option value="member">Hội viên</option>
          <option value="guest">Khách</option>
        </select>
        <select value={galaFilter} onChange={e => setGalaFilter(e.target.value)} className={selectCls} aria-label="Lọc theo Gala">
          <option value="all">Mọi trạng thái Gala</option>
          <option value="gala">Dự Gala</option>
          <option value="unpaid">Chưa thu</option>
          <option value="paid">Đã thu</option>
          <option value="free">Miễn phí</option>
          <option value="nogala">Không dự Gala</option>
        </select>
        <select value={inviteFilter} onChange={e => setInviteFilter(e.target.value)} className={selectCls} aria-label="Lọc theo thiệp mời">
          <option value="all">Mọi trạng thái thiệp</option>
          {Object.entries(INVITE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>

        <div className="flex flex-wrap items-center gap-2 pl-2 ml-1 border-l border-gray-200">
          <span className={`text-[14px] font-bold ${nSel ? 'text-[#1e3a8a]' : 'text-gray-400'}`}>Đã chọn {nSel}</span>
          {canPay && <button type="button" disabled={nSel === 0 || saving} onClick={() => setBulk('pay')} className={`${barBtn} bg-green-600 text-white hover:bg-green-700`}>Xác nhận thu</button>}
          {canInvite && <button type="button" disabled={nSel === 0 || saving} onClick={() => setBulk('invite')} className={`${barBtn} bg-[#1e3a8a] text-white hover:bg-[#172554]`}>Gửi thiệp</button>}
          {canInvite && <button type="button" disabled={nSel === 0 || saving} onClick={() => setBulk('unqueue')} className={`${barBtn} border border-gray-300 text-gray-600 bg-white hover:bg-gray-100`}>Bỏ chờ gửi</button>}
          <button type="button" disabled={nSel === 0} onClick={() => setSelected(new Set())} title="Bỏ chọn tất cả" aria-label="Bỏ chọn tất cả" className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 text-gray-500 bg-white hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"><i className="ph ph-x text-base"></i></button>
        </div>

        <span className="text-[13px] text-gray-400 md:ml-auto">Hiển thị {filtered.length}/{registrations.length}</span>
      </div>

      {error && <div className="shrink-0 bg-red-50 border border-red-100 text-red-600 text-sm rounded px-3 py-2">{error}</div>}

      <div className="flex-1 min-h-0 overflow-auto">
        <div className="md:hidden flex flex-col gap-2">
          {loading ? <div className="text-center text-base text-gray-400 py-8">Đang tải...</div>
            : filtered.length > 0 ? filtered.map(renderCard)
              : <div className="text-center text-base text-gray-400 py-8">Không có khách phù hợp.</div>}
        </div>

        <table className="hidden md:table w-full table-fixed border-collapse text-left">
          <colgroup>
            <col style={{ width: '3%' }} />
            <col style={{ width: '17%' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: '18%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '10%' }} />
          </colgroup>
          <thead className="sticky top-0 z-10">
            <tr className="bg-blue-50 text-[#1e3a8a] text-[13px] uppercase tracking-wider border-b border-blue-100 select-none">
              <th className="py-2.5 px-2 text-center"><input type="checkbox" className="w-4 h-4" checked={allFilteredSelected} onChange={toggleSelectAll} aria-label="Chọn tất cả đang hiển thị" /></th>
              <th className="py-2.5 px-2 font-bold">Họ tên</th>
              <th className="py-2.5 px-2 font-bold">Liên hệ</th>
              <th className="py-2.5 px-2 font-bold">Chức danh / đơn vị</th>
              <th className="py-2.5 px-2 font-bold">Tư cách / Gala</th>
              <th className="py-2.5 px-2 font-bold">Thanh toán</th>
              <th className="py-2.5 px-2 font-bold">Thiệp mời</th>
              <th className="py-2.5 px-2" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="text-center text-base text-gray-400 py-8">Đang tải...</td></tr>
            ) : filtered.length > 0 ? filtered.map(renderRow) : (
              <tr><td colSpan={8} className="text-center text-base text-gray-400 py-8">Không có khách phù hợp.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {renderModal()}
      {renderBulkDialog()}

      {viewImage && (
        <div className="fixed inset-0 z-[90] bg-black/80 flex flex-col items-center justify-center p-4 cursor-zoom-out" onClick={() => setViewImage(null)}>
          <img src={viewImage.url} alt={viewImage.name} className="max-h-[85vh] max-w-[92vw] object-contain rounded-lg shadow-2xl bg-white" onClick={e => e.stopPropagation()} />
          <div className="mt-3 text-white text-base font-semibold">{viewImage.name}</div>
          <button type="button" onClick={() => setViewImage(null)} aria-label="Đóng ảnh" className="absolute top-4 right-4 text-white/80 hover:text-white"><i className="ph ph-x text-3xl"></i></button>
        </div>
      )}

      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] max-w-md text-white px-4 py-3 rounded-xl shadow-2xl text-[15px] font-semibold flex items-center gap-3 ${toast.type === 'error' ? 'bg-red-600' : toast.type === 'success' ? 'bg-green-600' : 'bg-gray-800'}`}>
          <span>{toast.msg}</span>
          {toast.undo && (
            <button type="button" onClick={() => { const fn = toast.undo; setToast(null); fn(); }} className="underline font-bold shrink-0">Hoàn tác</button>
          )}
        </div>
      )}
    </div>
  );
}
