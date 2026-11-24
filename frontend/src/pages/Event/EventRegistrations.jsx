// src/pages/Event/EventRegistrations.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { apiService } from '../../services/api.service';
import { ENDPOINTS } from '../../constants/api';
import { avatarFallback } from '../../utils/media';
import { can } from '../../utils/permissions';

const AVAILABLE_GATES = [
  { id: 'gate1', label: 'Cổng 1' },
  { id: 'gate2', label: 'Cổng 2' },
  { id: 'gate3', label: 'Cổng 3' },
  { id: 'gate4', label: 'Cổng 4' },
  { id: 'gate5', label: 'Cổng 5' },
];

const TYPE_LABEL = { member: 'Hội viên', guest: 'Khách' };
// Trạng thái thiệp mời: chỉ todo / pending sửa được, còn lại do luồng gửi mail ghi (chỉ xem)
// Link thiệp mời do n8n ghi: [{type:'image'|'video'|..., url}] (chấp nhận cả chuỗi trơn); chỉ nhận http(s) để an toàn
const INVITE_LINK_LABEL = { image: 'Ảnh', video: 'Video' };
const parseInviteLinks = (raw) => (Array.isArray(raw) ? raw : [])
  .map((l, i) => {
    const url = typeof l === 'string' ? l : l?.url;
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
    const type = typeof l === 'string' ? '' : (l?.type || '');
    return { url, label: INVITE_LINK_LABEL[type] || (type ? String(type) : `Liên kết ${i + 1}`) };
  })
  .filter(Boolean);
const INVITE_LABEL = { todo: 'Chờ gửi', doing: 'Đang gửi', done: 'Đã gửi', error: 'Gửi lỗi', pending: 'Hủy gửi' };
const fmtMoney = (n) => `${(n || 0).toLocaleString('vi-VN')}đ`;

let addRowIdCounter = 0;
const nextAddRowId = () => `row-${Date.now()}-${++addRowIdCounter}`;

export default function EventRegistrations() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [eventId, setEventId] = useState(id || '');
  const [searchEventIdInput, setSearchEventIdInput] = useState(id || '');
  const [isEventIdLocked, setIsEventIdLocked] = useState(true);

  // --- STATE QUẢN LÝ CỔNG ---
  const [selectedGate, setSelectedGate] = useState('');
  const [isGateLocked, setIsGateLocked] = useState(true);

  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  const [searchTerm, setSearchTerm] = useState('');
  const [currentTab, setCurrentTab] = useState('all');
  
  // STATE QUẢN LÝ POPUP XÁC NHẬN VÀ CHÀO MỪNG
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    ticketId: null,
    currentStatus: null,
    nextStatus: null,
    stage: 'confirm', // 'confirm' | 'welcome'
    guestInfo: null
  });
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);

  // STATE QUẢN LÝ MỞ RỘNG THÔNG TIN GUEST
  const [expandedRows, setExpandedRows] = useState({});

  // STATE ĐẾM NGƯỢC LÀM MỚI NGẦM
  const [countdown, setCountdown] = useState(30);

  const [toast, setToast] = useState({ msg: '', type: 'default' });

  // BỘ LỌC GALA / LOẠI VÉ + MODAL SỬA VÉ (thanh toán Gala)
  const [galaFilter, setGalaFilter] = useState('all');   // all | gala | unpaid | paid | nogala
  const [typeFilter, setTypeFilter] = useState('all');   // all | member | guest
  const [ticketModal, setTicketModal] = useState({ open: false, item: null, form: null });
  const [isTicketSaving, setIsTicketSaving] = useState(false);
  const [avatarUnlocked, setAvatarUnlocked] = useState(false);   // ảnh chân dung mặc định khóa
  const [avatarConfirmOpen, setAvatarConfirmOpen] = useState(false);

  // STATE QUẢN LÝ MODAL THÊM NGƯỜI THAM DỰ THỦ CÔNG (nhiều dòng 1 lần)
  const emptyAddRow = () => ({
    _id: nextAddRowId(),
    Fullname: '', Alt_name: '', Role: '',
    Position: '', Company: '', Gender: '',
    Email: '', Phone: '', Note: '', Keyword: [], Avatar_url: ''
  });
  // Dòng coi là "trống hoàn toàn" (chưa ai đụng vào) thì bỏ qua, không báo lỗi thiếu Họ tên
  // (kwDraft: phần Từ khóa đang gõ dở, chưa bấm dấu phẩy/Enter để chốt thành tag)
  const isAddRowBlank = (row, kwDraft = '') =>
    !row.Fullname.trim() && !row.Alt_name.trim() && !row.Role.trim() &&
    !row.Position.trim() && !row.Company.trim() && !row.Gender &&
    !row.Email.trim() && !row.Phone.trim() && !row.Note.trim() &&
    row.Keyword.length === 0 && !kwDraft.trim() && !row.Avatar_url.trim();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addRows, setAddRows] = useState([emptyAddRow()]);
  const [expandedAddRows, setExpandedAddRows] = useState({});
  const [keywordDraft, setKeywordDraft] = useState({}); // { [rowId]: "đang gõ dở..." }
  const [isAdding, setIsAdding] = useState(false);

  const invalidAddRows = addRows.filter(r => !isAddRowBlank(r, keywordDraft[r._id]) && !r.Fullname.trim());
  const validAddCount = addRows.filter(r => r.Fullname.trim()).length;
  const canSubmitAdd = validAddCount > 0 && invalidAddRows.length === 0;

  const showToast = (msg, type = 'default') => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg: '', type: 'default' }), 3000);
  };

  // Cập nhật hàm fetch để hỗ trợ tải ngầm (isSilent)
  const fetchRegistrations = async (targetEventId, isSilent = false) => {
    if (!targetEventId) return;
    
    if (!isSilent) {
      setLoading(true);
      setError('');
      setRegistrations([]); 
      setExpandedRows({}); 
    }
    
    try {
      const res = await apiService.get(`${ENDPOINTS.GET_TICKET}?Event_id=${targetEventId}`);
      if (res?.success) {
        const validRegistrations = (res.data || []).filter(item => item && item.Ticket_id);
        setRegistrations(validRegistrations);
      } else {
        if (!isSilent) setError(res?.error || 'Không thể tải danh sách đăng ký.');
      }
    } catch (err) {
      if (!isSilent) setError('Lỗi kết nối đến máy chủ.');
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  useEffect(() => {
    if (id) {
      setEventId(id);
      setSearchEventIdInput(id);
      setIsEventIdLocked(true); 
      fetchRegistrations(id);
      setCountdown(30);
    }
  }, [id]);

  // LUỒNG CHẠY NGẦM: Đếm ngược và tự động tải dữ liệu
  useEffect(() => {
    // Tạm dừng nếu không có eventId hoặc đang mở Pop-up thao tác
    if (!eventId || confirmModal.isOpen) return;

    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          fetchRegistrations(eventId, true); // Tải ngầm, không hiện Loading
          return 30; // Reset lại 30s
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [eventId, confirmModal.isOpen]);

  const handleEventIdAction = () => {
    if (isEventIdLocked) {
      setIsEventIdLocked(false);
    } else {
      const newEventId = searchEventIdInput.trim();
      if (!newEventId) {
        showToast("Vui lòng nhập Mã sự kiện hợp lệ!", "error");
        return;
      }
      navigate(`/event/registrations/${newEventId}`);
    }
  };

  const handleToggleClick = (ticketId, currentStatus) => {
    if (currentStatus === 'lock') return;
    const nextStatus = currentStatus === 'checked-in' ? 'registered' : 'checked-in';
    
    setConfirmModal({
      isOpen: true,
      ticketId,
      currentStatus,
      nextStatus,
      stage: 'confirm',
      guestInfo: null
    });
  };

  const executeToggleAPI = async () => {
    const { ticketId, nextStatus } = confirmModal;
    const currentTimeISO = nextStatus === 'checked-in' ? new Date().toISOString() : null;

    setIsConfirmLoading(true);

    try {
      const res = await apiService.post(ENDPOINTS.UPDATE_TICKET, {
        Ticket_id: ticketId,
        Status_ticket: nextStatus
      });

      const resData = Array.isArray(res) ? res[0] : res;

      if (resData?.success || resData?.status === 'success') {
        setRegistrations(prev =>
          prev.map(item =>
            item.Ticket_id === ticketId 
              ? { ...item, Status_ticket: nextStatus, Checked_in_at: currentTimeISO } 
              : item
          )
        );
        showToast(
          nextStatus === 'checked-in' ? "Đã check-in thành công!" : "Đã hủy trạng thái check-in!", 
          "success"
        );

        if (nextStatus === 'checked-in') {
          const guestData = (resData.data && Array.isArray(resData.data)) ? resData.data[0] : resData.data;
          setConfirmModal(prev => ({
            ...prev,
            stage: 'welcome',
            guestInfo: guestData || {}
          }));
        } else {
          setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null });
        }
      } else {
        showToast(resData?.error || resData?.message || "Cập nhật trạng thái thất bại", "error");
        setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null });
      }
    } catch (err) {
      showToast("Lỗi kết nối máy chủ", "error");
      setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null });
    } finally {
      setIsConfirmLoading(false);
    }
  };

  const handleWelcomeLedFromModal = async (guestData) => {
    setIsConfirmLoading(true);
    try {
      const payload = {
        ...guestData,
        event_id: eventId
      };
      
      if (selectedGate) {
        payload.gate = selectedGate;
      }

      await apiService.post(ENDPOINTS.UPDATE_LED_SCREEN, payload);
      showToast("Đã gửi thông báo chào mừng thành công.", "success");
    } catch (e) {
      console.error(e);
      showToast("Lỗi đồng bộ màn hình LED", "error");
    } finally {
      setIsConfirmLoading(false);
      setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null });
    }
  };

  // --- QUẢN LÝ MODAL THÊM NGƯỜI THAM DỰ THỦ CÔNG ---
  const openAddModal = () => {
    setAddRows([emptyAddRow()]);
    setExpandedAddRows({});
    setKeywordDraft({});
    setIsAddModalOpen(true);
  };

  const closeAddModal = () => {
    if (isAdding) return;
    setIsAddModalOpen(false);
  };

  const updateAddRow = (rowId, field, value) => {
    setAddRows(prev => prev.map(row => row._id === rowId ? { ...row, [field]: value } : row));
  };

  const addEmptyRow = () => {
    setAddRows(prev => [...prev, emptyAddRow()]);
  };

  const removeAddRow = (rowId) => {
    setAddRows(prev => prev.length === 1 ? prev : prev.filter(row => row._id !== rowId));
    setExpandedAddRows(prev => {
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
    setKeywordDraft(prev => {
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
  };

  const toggleExpandAddRow = (rowId) => {
    setExpandedAddRows(prev => ({ ...prev, [rowId]: !prev[rowId] }));
  };

  // --- QUẢN LÝ Ô TỪ KHÓA DẠNG TAG: gõ xong bấm dấu phẩy/Enter thì tự chốt thành tag ---
  const commitKeywordTag = (rowId, rawValue) => {
    const tag = rawValue.trim();
    if (!tag) return;
    setAddRows(prev => prev.map(r => r._id === rowId
      ? { ...r, Keyword: r.Keyword.includes(tag) ? r.Keyword : [...r.Keyword, tag] }
      : r));
  };

  const handleKeywordKeyDown = (e, rowId) => {
    if (e.key === ',' || e.key === 'Enter') {
      e.preventDefault();
      commitKeywordTag(rowId, keywordDraft[rowId] || '');
      setKeywordDraft(prev => ({ ...prev, [rowId]: '' }));
    } else if (e.key === 'Backspace' && !(keywordDraft[rowId] || '')) {
      // Bấm Backspace khi ô gõ đang trống thì xóa tag cuối cùng, đỡ phải bấm nút x
      setAddRows(prev => prev.map(r => r._id === rowId ? { ...r, Keyword: r.Keyword.slice(0, -1) } : r));
    }
  };

  const handleKeywordChange = (rowId, value) => {
    // Hỗ trợ dán sẵn nhiều từ khóa cách nhau bởi dấu phẩy (paste từ nơi khác)
    if (value.includes(',')) {
      const parts = value.split(',');
      const lastPart = parts.pop();
      parts.forEach(p => commitKeywordTag(rowId, p));
      setKeywordDraft(prev => ({ ...prev, [rowId]: lastPart }));
    } else {
      setKeywordDraft(prev => ({ ...prev, [rowId]: value }));
    }
  };

  const removeKeywordTag = (rowId, tag) => {
    setAddRows(prev => prev.map(r => r._id === rowId ? { ...r, Keyword: r.Keyword.filter(k => k !== tag) } : r));
  };

  const submitAddParticipants = async () => {
    if (invalidAddRows.length > 0) {
      showToast(`Còn ${invalidAddRows.length} dòng thiếu Họ tên — điền đủ hoặc xóa dòng đó trước khi lưu!`, "error");
      return;
    }

    // Gộp nốt phần Từ khóa đang gõ dở (chưa bấm dấu phẩy/Enter) thành tag cuối trước khi gửi
    const rowsWithPendingDraft = addRows.map(r => {
      const draft = (keywordDraft[r._id] || '').trim();
      return draft ? { ...r, Keyword: [...r.Keyword, draft] } : r;
    });

    const validRows = rowsWithPendingDraft
      .map(({ _id, Keyword, ...r }) => ({
        ...r,
        Fullname: r.Fullname.trim(),
        Keyword: Keyword.length > 0 ? Keyword : null
      }))
      .filter(r => r.Fullname);

    if (validRows.length === 0) {
      showToast("Vui lòng nhập ít nhất Họ tên cho 1 người!", "error");
      return;
    }

    setIsAdding(true);
    try {
      const res = await apiService.post(ENDPOINTS.IMPORT_PARTICIPANTS, {
        Event_id: eventId,
        participants: validRows
      });

      if (res?.success) {
        const added = res.data || [];
        setRegistrations(prev => [...added, ...prev]);
        showToast(`Đã thêm ${added.length} người tham dự, tạo vé thành công!`, "success");
        setIsAddModalOpen(false);
      } else {
        showToast(res?.error || "Thêm người tham dự thất bại", "error");
      }
    } catch (err) {
      showToast("Lỗi kết nối máy chủ", "error");
    } finally {
      setIsAdding(false);
    }
  };

  const toggleRowExpansion = (id) => {
    setExpandedRows(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const stats = useMemo(() => {
    const total = registrations.length;
    const checkedIn = registrations.filter(r => r.Status_ticket === 'checked-in').length;
    const registered = registrations.filter(r => r.Status_ticket === 'registered').length;
    const galaTickets = registrations.filter(r => r.Attend_gala);
    const paidTickets = galaTickets.filter(r => r.Paid_at);
    const galaCount = galaTickets.length;
    const paidCount = paidTickets.length;
    const expected = galaTickets.reduce((sum, r) => sum + (r.Gala_fee || 0), 0);
    const collected = paidTickets.reduce((sum, r) => sum + (r.Gala_fee || 0), 0);
    return { total, checkedIn, registered, galaCount, paidCount, expected, collected };
  }, [registrations]);

  const filteredData = useMemo(() => {
    let result = [...registrations];

    if (currentTab !== 'all') {
      result = result.filter(item => item.Status_ticket === currentTab);
    }

    if (typeFilter !== 'all') {
      result = result.filter(item => item.Attendee_type === typeFilter);
    }

    if (galaFilter === 'gala') result = result.filter(item => item.Attend_gala);
    else if (galaFilter === 'unpaid') result = result.filter(item => item.Attend_gala && !item.Paid_at);
    else if (galaFilter === 'paid') result = result.filter(item => item.Attend_gala && item.Paid_at);
    else if (galaFilter === 'nogala') result = result.filter(item => !item.Attend_gala);

    if (searchTerm.trim()) {
      const lowerSearch = searchTerm.toLowerCase();
      result = result.filter(item => {
        const matchKeyword = Array.isArray(item.Keyword) &&
          item.Keyword.some(kw => kw.toLowerCase().includes(lowerSearch));

        return (
          (item.Fullname && item.Fullname.toLowerCase().includes(lowerSearch)) ||
          (item.Ticket_id && item.Ticket_id.toLowerCase().includes(lowerSearch)) ||
          (item.Company && item.Company.toLowerCase().includes(lowerSearch)) ||
          (item.Role && item.Role.toLowerCase().includes(lowerSearch)) ||
          matchKeyword
        );
      });
    }

    return result;
  }, [registrations, currentTab, searchTerm, galaFilter, typeFilter]);

  // --- THANH TOÁN GALA / SỬA VÉ ---
  const applyTicketUpdate = (ticketId, data) =>
    setRegistrations(prev => prev.map(r => r.Ticket_id === ticketId ? { ...r, ...data } : r));

  const PERSON_FIELDS = ['Fullname', 'Alt_name', 'Gender', 'Phone', 'Email', 'Role', 'Position', 'Company', 'Note', 'Avatar_url'];
  const TICKET_FIELDS = ['Attendee_type', 'Attend_gala', 'Gala_fee', 'Paid'];

  const copyLink = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = url; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    }
    showToast('Đã chép link thiệp mời', 'success');
  };

  // Chia sẻ link (điện thoại: mở bảng chia sẻ Zalo/Messenger...), chỉ hiện nút khi trình duyệt hỗ trợ
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const shareLink = async (l, name) => {
    try {
      await navigator.share({ title: `Thiệp mời - ${name || ''}`.trim(), url: l.url });
    } catch (_) { /* người dùng đóng bảng chia sẻ: bỏ qua */ }
  };

  const openTicketModal = (item) => {
    const form = {
      // Người tham dự
      Fullname: item.Fullname || '',
      Alt_name: item.Alt_name || '',
      Gender: item.Gender || '',
      Phone: item.Phone || '',
      Email: item.Email || '',
      Role: item.Role || '',
      Position: item.Position || '',
      Company: item.Company || '',
      Note: item.Note || '',
      Avatar_url: item.Avatar_url || '',
      // Thiệp mời
      Invite_status: item.Invite_status || 'todo',
      // Vé / Gala
      Attendee_type: item.Attendee_type || '',
      Attend_gala: !!item.Attend_gala,
      Gala_fee: item.Gala_fee || 0,
      Paid: !!item.Paid_at
    };
    // orig = bản gốc lúc mở, dùng để so sánh / khôi phục
    setAvatarUnlocked(false);
    setAvatarConfirmOpen(false);
    setTicketModal({ open: true, item, form, orig: { ...form } });
  };

  const normVal = (k, v) => (k === 'Gala_fee' ? Number(v) || 0 : typeof v === 'string' ? v.trim() : v);
  const isChanged = (k) =>
    !!ticketModal.form && normVal(k, ticketModal.form[k]) !== normVal(k, ticketModal.orig[k]);
  const changedKeys = ticketModal.form
    ? [
        ...(can('ticket.edit') ? [...PERSON_FIELDS, 'Invite_status'] : []),
        // số tiền / thanh toán chỉ tính khi đang tham gia Gala (không thì ô đó bị ẩn)
        ...(can('ticket.pay') ? TICKET_FIELDS.filter(k => ticketModal.form.Attend_gala || (k !== 'Gala_fee' && k !== 'Paid')) : [])
      ].filter(isChanged)
    : [];
  const isDirty = changedKeys.length > 0;

  const closeTicketModal = () => {
    if (isTicketSaving) return;
    if (isDirty && !window.confirm('Có thay đổi chưa lưu. Đóng và bỏ các thay đổi này?')) return;
    setTicketModal({ open: false, item: null, form: null, orig: null });
  };

  const restoreAll = () => setTicketModal(prev => ({ ...prev, form: { ...prev.orig } }));
  const restoreFields = (keys) =>
    setTicketModal(prev => ({ ...prev, form: { ...prev.form, ...Object.fromEntries(keys.map(k => [k, prev.orig[k]])) } }));

  const setTicketForm = (patch) =>
    setTicketModal(prev => ({ ...prev, form: { ...prev.form, ...patch } }));

  // Số tiền do người sửa tự nhập, không tự gợi ý (mỗi vé có thể khác giá)
  const onTicketTypeChange = (type) => setTicketForm({ Attendee_type: type });
  const onTicketGalaToggle = (checked) => setTicketForm({ Attend_gala: checked });

  // Chỉ gửi những gì đã đổi: người tham dự (ticket.edit) rồi vé/Gala (ticket.pay)
  const saveTicketModal = async () => {
    const { item, form } = ticketModal;
    if (!isDirty) return;

    const personChanged = can('ticket.edit') ? PERSON_FIELDS.filter(isChanged) : [];
    const ticketChanged = can('ticket.pay') ? TICKET_FIELDS.filter(isChanged) : [];

    if (personChanged.includes('Fullname') && form.Fullname.trim().length < 2) {
      showToast('Họ tên phải từ 2 ký tự trở lên', 'error');
      return;
    }
    if (personChanged.includes('Avatar_url') && !/^https:\/\//.test(form.Avatar_url.trim())) {
      showToast('Link ảnh chân dung phải bắt đầu bằng https://', 'error');
      return;
    }

    setIsTicketSaving(true);
    try {
      if (personChanged.length > 0) {
        const body = { Ticket_id: item.Ticket_id };
        personChanged.forEach(k => { body[k] = k === 'Gender' ? (form.Gender || null) : form[k]; });
        const res = await apiService.post(ENDPOINTS.UPDATE_PARTICIPANT, body);
        if (!res?.success) {
          showToast(res?.error || 'Cập nhật thông tin người tham dự thất bại', 'error');
          return;
        }
        applyTicketUpdate(item.Ticket_id, res.data);
        // phần người đã lưu xong: coi giá trị mới là bản gốc để nếu phần vé lỗi thì không lưu lại lần nữa
        setTicketModal(prev => ({ ...prev, orig: { ...prev.orig, ...Object.fromEntries(personChanged.map(k => [k, prev.form[k]])) } }));
      }

      if (ticketChanged.length > 0) {
        const res = await apiService.post(ENDPOINTS.UPDATE_TICKET_INFO, {
          Ticket_id: item.Ticket_id,
          Attendee_type: form.Attendee_type || null,
          Attend_gala: form.Attend_gala,
          Gala_fee: Number(form.Gala_fee) || 0,
          Paid: form.Attend_gala ? form.Paid : false
        });
        if (!res?.success) {
          showToast(res?.error || 'Cập nhật vé thất bại', 'error');
          return;
        }
        applyTicketUpdate(item.Ticket_id, res.data);
      }

      if (can('ticket.edit') && isChanged('Invite_status')) {
        const res = await apiService.post(ENDPOINTS.UPDATE_INVITE, {
          Ticket_id: item.Ticket_id,
          Invite_status: form.Invite_status
        });
        if (!res?.success) {
          showToast(res?.error || 'Cập nhật trạng thái thiệp mời thất bại', 'error');
          return;
        }
        applyTicketUpdate(item.Ticket_id, res.data);
      }

      showToast('Đã lưu thay đổi', 'success');
      setTicketModal({ open: false, item: null, form: null, orig: null });
    } catch (e) {
      showToast('Lỗi kết nối máy chủ', 'error');
    } finally {
      setIsTicketSaving(false);
    }
  };

  // --- XUẤT EXCEL (CSV) đúng theo danh sách đang lọc ---
  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const fmt = (iso) => (iso ? formatDateTime(iso) : '');
    const header = ['Mã vé', 'Họ tên', 'SĐT', 'Email', 'Tư cách', 'Vai trò hiệp hội', 'Chức vụ', 'Đơn vị',
      'Dự Gala', 'Số tiền Gala', 'Thu tiền', 'Ngày thu', 'Check-in', 'Giờ check-in', 'Giờ đăng ký'];
    const rows = filteredData.map(r => [
      r.Ticket_id, r.Fullname,
      r.Phone ? `="${r.Phone}"` : '',            // giữ số 0 đầu khi mở bằng Excel
      r.Email, TYPE_LABEL[r.Attendee_type] || '', r.Role, r.Position, r.Company,
      r.Attend_gala ? 'Có' : 'Không', r.Attend_gala ? r.Gala_fee : '',
      r.Attend_gala ? (r.Paid_at ? 'Đã thu' : 'Chưa thu') : '', fmt(r.Paid_at),
      r.Status_ticket === 'checked-in' ? 'Đã check-in' : 'Chưa', fmt(r.Checked_in_at), fmt(r.Registered_at)
    ]);
    const csv = '\uFEFF' + [header, ...rows].map(row => row.map(esc).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `danh-sach-${eventId}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatDateTime = (isoString) => {
    if (!isoString) return '-';
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return '-';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes} ${day}/${month}/${year}`;
  };

  const SkeletonRow = () => (
    <tr className="animate-pulse bg-white border-b border-gray-50 h-[65px]">
      <td className="py-2 px-4">
        <div className="h-[26px] bg-blue-50 rounded w-[85px]"></div>
      </td>
      <td className="py-2 px-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-gray-200 rounded-full shrink-0"></div>
          <div className="flex flex-col gap-1.5 flex-1">
            <div className="h-3.5 bg-gray-200 rounded w-28"></div>
            <div className="h-2.5 bg-gray-100 rounded w-16"></div>
          </div>
        </div>
      </td>
      <td className="py-2 px-4"><div className="h-3.5 bg-gray-200 rounded w-20"></div></td>
      <td className="py-2 px-4">
        <div className="flex flex-col gap-1.5">
          <div className="h-3.5 bg-gray-200 rounded w-24"></div>
          <div className="h-2.5 bg-gray-100 rounded w-16"></div>
        </div>
      </td>
      <td className="py-2 px-4">
        <div className="flex flex-col gap-1.5">
          <div className="h-3 bg-gray-200 rounded w-28"></div>
          <div className="h-3 bg-gray-100 rounded w-24"></div>
        </div>
      </td>
      <td className="py-2 px-3"><div className="h-3.5 bg-gray-200 rounded w-12"></div></td>
      <td className="py-2 px-3"><div className="h-3.5 bg-gray-200 rounded w-24"></div></td>
      <td className="py-2 px-4 text-center">
        <div className="h-5 bg-gray-200 rounded-full mx-auto w-[36px]"></div>
      </td>
    </tr>
  );

  // ===== ĐIỆN THOẠI: mỗi người tham dự là một thẻ =====
  const renderCheckinToggle = (item) => {
    const checkedIn = item.Status_ticket === 'checked-in';
    if (item.Status_ticket === 'lock') {
      return <div title="Hệ thống đã khóa" className="p-1"><i className="ph ph-lock-simple font-bold text-red-600 text-lg"></i></div>;
    }
    return (
      <button
        type="button"
        onClick={() => handleToggleClick(item.Ticket_id, item.Status_ticket)}
        disabled={!can('ticket.checkin')}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${checkedIn ? 'bg-green-500' : 'bg-gray-300'}`}
        title={checkedIn ? 'Gạt để hủy check-in' : 'Gạt để check-in'}
      >
        <span className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${checkedIn ? 'translate-x-5' : 'translate-x-0'}`} />
      </button>
    );
  };

  const renderMobileCard = (item) => {
    const checkedIn = item.Status_ticket === 'checked-in';
    const subtitle = [item.Role, item.Position, item.Company].filter(Boolean).join(' · ');
    return (
      <div key={item.ticket_record_id || item.Ticket_id} className="border border-gray-200 rounded-lg p-3 bg-white">
        <div className="flex items-start gap-3">
          <img
            src={item.Avatar_url || avatarFallback(item.Fullname, 'ff0000')}
            alt="avatar"
            className="w-11 h-11 object-cover rounded-full border border-gray-200 shrink-0"
            onError={(e) => { e.target.src = avatarFallback(item.Fullname, 'ff0000'); }}
          />
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[14px] text-gray-800 break-words leading-snug">{item.Fullname || '-'}</div>
            <span className="mt-0.5 inline-block bg-blue-50 text-[#1e3a8a] border border-blue-100 px-1.5 py-0.5 rounded text-[10.5px] font-mono font-bold tracking-wide break-all">
              {item.Ticket_id || '-'}
            </span>
            {subtitle && <div className="mt-1 text-[12px] text-gray-600 leading-snug break-words">{subtitle}</div>}
          </div>
          <div className="shrink-0 flex flex-col items-center gap-0.5">
            {renderCheckinToggle(item)}
            <span className={`text-[10px] font-bold ${checkedIn ? 'text-green-600' : 'text-gray-400'}`}>{checkedIn ? 'Đã check-in' : 'Chưa check-in'}</span>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {item.Attendee_type && (
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${item.Attendee_type === 'member' ? 'bg-blue-50 text-[#1e3a8a]' : 'bg-gray-100 text-gray-600'}`}>
              {TYPE_LABEL[item.Attendee_type]}
            </span>
          )}
          {parseInviteLinks(item.Invite_links).length > 0 && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-green-50 text-green-700 whitespace-nowrap flex items-center gap-1">
              <i className="ph ph-envelope-simple-open"></i> Có thiệp
            </span>
          )}
          {item.Attend_gala ? (
            <>
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${item.Paid_at ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                {item.Paid_at ? 'Đã thanh toán' : 'Chưa thanh toán'}
              </span>
              <span className="text-[11px] font-mono text-gray-500">{fmtMoney(item.Gala_fee)}</span>
            </>
          ) : (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-500 whitespace-nowrap">Không tham gia</span>
          )}
        </div>

        <div className="mt-2 flex items-end justify-between gap-2">
          <div className="min-w-0 text-[11.5px] text-gray-500 leading-relaxed">
            {item.Phone && <div><a href={`tel:${item.Phone}`} className="font-mono text-[#1e3a8a] font-semibold">{item.Phone}</a></div>}
            {item.Email && <div className="truncate">{item.Email}</div>}
            <div>Đăng ký {formatDateTime(item.Registered_at)}{checkedIn ? ` · Check-in ${formatDateTime(item.Checked_in_at)}` : ''}</div>
          </div>
          {can('ticket.pay', 'ticket.edit') && (
            <button
              type="button"
              onClick={() => openTicketModal(item)}
              className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-md border border-[#1e3a8a] text-[#1e3a8a] text-[12px] font-bold bg-white cursor-pointer"
            >
              <i className="ph ph-pencil-simple text-sm"></i> Sửa
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="font-sans w-full md:h-full flex flex-col gap-4 animate-fade-in">
      
      {/* KHỐI POP-UP XÁC NHẬN HOẶC CHÀO MỪNG LED */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in px-4">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 p-6 w-full max-w-sm transform transition-all scale-100">
            
            {confirmModal.stage === 'confirm' ? (
              <>
                <div className={`flex items-center justify-center w-14 h-14 rounded-full mx-auto mb-4 border ${
                  confirmModal.nextStatus === 'checked-in' ? 'bg-green-50 text-green-600 border-green-100' : 'bg-red-50 text-red-600 border-red-100'
                }`}>
                  <i className={`ph text-3xl ${confirmModal.nextStatus === 'checked-in' ? 'ph-check-circle' : 'ph-warning-circle'}`}></i>
                </div>
                
                <h3 className="text-lg font-bold text-gray-900 text-center mb-2">
                  {confirmModal.nextStatus === 'checked-in' ? 'Xác nhận check-in' : 'Xác nhận hủy check-in'}
                </h3>
                
                <p className="text-sm text-gray-600 text-center mb-6 leading-relaxed">
                  Bạn có chắc chắn muốn {confirmModal.nextStatus === 'checked-in' ? 'cập nhật trạng thái thành' : 'hủy trạng thái'} <span className={`font-bold whitespace-nowrap ${confirmModal.nextStatus === 'checked-in' ? 'text-green-600' : 'text-red-600'}`}>{confirmModal.nextStatus === 'checked-in' ? 'Đã check-in ' : 'Chưa check-in '}</span>
                  cho mã vé <span className="font-mono font-bold text-[#1e3a8a] whitespace-nowrap">{confirmModal.ticketId}</span>?
                </p>
                
                <div className="flex items-center gap-3">
                  <button 
                    type="button"
                    disabled={isConfirmLoading}
                    onClick={() => setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null })}
                    className="flex-1 py-2.5 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg transition-colors disabled:opacity-50"
                  >
                    Đóng
                  </button>
                  <button 
                    type="button"
                    disabled={isConfirmLoading}
                    onClick={executeToggleAPI}
                    className={`flex-1 py-2.5 px-4 font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-80 disabled:cursor-not-allowed text-white shadow-sm ${
                      confirmModal.nextStatus === 'checked-in' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    {isConfirmLoading ? (
                      <><i className="ph ph-spinner animate-spin text-lg"></i> Đang xử lý</>
                    ) : (
                      'Xác nhận'
                    )}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-center w-14 h-14 rounded-full mx-auto mb-4 border bg-green-50 text-green-600 border-green-100">
                  <i className="ph text-3xl ph-check-circle"></i>
                </div>
                
                <h3 className="text-lg font-bold text-gray-900 text-center mb-1">Xác thực thành công</h3>
                <p className="text-xs text-gray-400 text-center mb-4">
                  Mã số vé: <span className="font-mono font-bold text-[#1e3a8a]">{confirmModal.ticketId}</span>
                </p>

                {confirmModal.guestInfo && (
                  <div className="bg-gray-50 border border-gray-100 rounded-xl p-3 flex items-center gap-3 mb-6 text-left">
                    <img
                      src={confirmModal.guestInfo.Avatar_url || avatarFallback(confirmModal.guestInfo.Fullname, 'ff0000')}
                      alt="avatar"
                      className="w-12 h-12 rounded-full object-cover border border-gray-200 flex-shrink-0"
                      onError={(e) => { e.target.src = avatarFallback(confirmModal.guestInfo.Fullname, 'ff0000'); }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black text-gray-900 truncate">
                        {confirmModal.guestInfo.Fullname || 'Người tham dự'}
                        <span className="font-semibold text-gray-500 text-[11px] ml-1">
                          - {confirmModal.guestInfo.Role || 'Đại biểu'}
                        </span>
                      </p>
                      <p className="text-[11px] text-gray-600 truncate mt-0.5">
                        {confirmModal.guestInfo.Position || 'Chưa cập nhật chức vụ'}
                      </p>
                      <p className="text-[11px] font-bold text-[#1e3a8a] truncate mt-0.5">
                        {confirmModal.guestInfo.Company || 'Chưa cập nhật đơn vị'}
                      </p>
                    </div>
                  </div>
                )}
                
                <div className="flex items-center gap-3">
                  <button 
                    type="button"
                    disabled={isConfirmLoading}
                    onClick={() => setConfirmModal({ isOpen: false, ticketId: null, currentStatus: null, nextStatus: null, stage: 'confirm', guestInfo: null })}
                    className="flex-1 py-2.5 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg transition-colors disabled:opacity-50 text-xs"
                  >
                    Bỏ qua
                  </button>
                  <button 
                    type="button"
                    disabled={isConfirmLoading}
                    onClick={() => handleWelcomeLedFromModal(confirmModal.guestInfo)}
                    className="flex-[2] py-2.5 px-4 bg-[#1e3a8a] hover:bg-[#172554] text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-80 disabled:cursor-not-allowed text-xs shadow-sm"
                  >
                    {isConfirmLoading ? (
                      <><i className="ph ph-spinner animate-spin text-sm"></i> Đang đẩy LED...</>
                    ) : (
                      <><i className="ph ph-hand-waving text-base"></i> Chào mừng</>
                    )}
                  </button>
                </div>
              </>
            )}

          </div>
        </div>
      )}

      {toast.msg && (
        <div className={`fixed bottom-8 left-1/2 transform -translate-x-1/2 text-white px-5 py-3 rounded-xl shadow-2xl text-sm font-bold z-[100] animate-fade-in flex items-center gap-2 min-w-[280px] justify-center transition-colors ${toast.type === 'success' ? 'bg-green-600' : toast.type === 'error' ? 'bg-red-600' : 'bg-gray-800'}`}>
          <i className={`ph ${toast.type === 'success' ? 'ph-check-circle' : toast.type === 'error' ? 'ph-warning' : 'ph-info'}`}></i>
          <span>{toast.msg}</span>
        </div>
      )}

      {/* MODAL THÊM NGƯỜI THAM DỰ THỦ CÔNG (nhiều dòng 1 lần, tạo vé 'registered' ngay) */}
      {ticketModal.open && ticketModal.form && (() => {
        const f = ticketModal.form;
        const item = ticketModal.item;
        const showPerson = can('ticket.edit');
        const showTicket = can('ticket.pay');
        const galaOn = f.Attend_gala;

        // style ô nhập: ô đã sửa đổi nền vàng
        const inp = (k) =>
          `w-full border rounded-lg px-3 py-2 text-sm transition-colors focus:outline-none focus:ring-1 focus:ring-blue-300 disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed ${
            isChanged(k) ? 'bg-amber-50 border-amber-400' : 'bg-white border-gray-300'
          }`;
        const lbl = (text, k) => (
          <div className="flex items-center justify-between mb-1 h-4">
            <span className={`text-[11px] font-bold uppercase tracking-wide truncate ${isChanged(k) ? 'text-amber-700' : 'text-gray-500'}`}>{text}</span>
            {isChanged(k) && (
              <button
                type="button"
                onClick={() => restoreFields([k])}
                className="shrink-0 text-[10px] font-bold text-amber-700 hover:underline flex items-center gap-0.5 cursor-pointer"
                title="Trả về giá trị ban đầu"
              >
                <i className="ph ph-arrow-counter-clockwise"></i> Khôi phục
              </button>
            )}
          </div>
        );
        const card = 'bg-slate-50 border border-blue-100 rounded-xl p-3 sm:p-4 space-y-3';
        const cardTitle = (icon, text, right) => (
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-extrabold text-blue-600 uppercase tracking-wider m-0 flex items-center gap-1.5">
              <i className={`ph ${icon} text-sm`}></i> {text}
            </h4>
            {right}
          </div>
        );
        const readonlyBox = 'w-full border border-gray-200 bg-gray-100 text-gray-500 rounded-lg px-3 py-2 text-sm';
        // Ảnh chân dung: mặc định khóa, chỉ sửa link (tải ảnh làm ở Thư viện Media rồi dán link vào đây)
        const avatarSrc = f.Avatar_url || avatarFallback(f.Fullname, 'ff0000');
        const avatarBlock = (
          <div className="sm:shrink-0 sm:w-32">
            {lbl('Ảnh', 'Avatar_url')}
            <div className={`relative w-24 h-24 sm:w-32 sm:h-32 rounded-xl overflow-hidden border-2 bg-gray-100 ${isChanged('Avatar_url') ? 'border-amber-400' : 'border-gray-200'}`}>
              <img
                src={avatarSrc} alt="Ảnh chân dung" className="w-full h-full object-cover"
                onError={(e) => { e.target.src = avatarFallback(f.Fullname, 'ff0000'); }}
              />
            </div>
          </div>
        );
        const invOrig = ticketModal.orig.Invite_status;
        const inviteLinks = parseInviteLinks(item?.Invite_links);
        const invOptions = ['todo', 'pending', ...(['todo', 'pending'].includes(invOrig) ? [] : [invOrig])];
        const sectionRestore = (keys) => keys.some(isChanged) && (
          <button type="button" onClick={() => restoreFields(keys)}
            className="text-[10px] font-bold text-amber-700 hover:underline flex items-center gap-0.5 cursor-pointer">
            <i className="ph ph-arrow-counter-clockwise"></i> Khôi phục phần này
          </button>
        );

        return (
          <>
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-2 sm:p-4" onClick={closeTicketModal}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[96vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>

              {/* Tiêu đề */}
              <div className="px-3 sm:px-6 py-3 bg-white border-b border-gray-100 shrink-0 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold text-gray-800 m-0 flex items-center gap-2 font-mono truncate">
                    <i className="ph ph-ticket text-blue-600"></i> {item?.Ticket_id}
                  </h3>
                  <p className="text-xs text-gray-500 m-0">Chi tiết vé và người tham dự</p>
                </div>
                {isDirty ? (
                  <span className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">
                    Đã sửa {changedKeys.length} mục
                  </span>
                ) : (
                  <span className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-400">
                    Chưa có thay đổi
                  </span>
                )}
              </div>

              {/* Nội dung */}
              <div className="px-3 sm:px-6 py-3 sm:py-4 space-y-3 overflow-y-auto bg-gradient-to-b from-slate-50 to-blue-50/40">

                {/* Thông tin hệ thống + thiệp mời */}
                <div className={card}>
                  {cardTitle('ph-info', 'Thông tin hệ thống và thiệp mời')}
                  <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Đăng ký lúc</span>
                      <div className={readonlyBox}>{formatDateTime(item?.Registered_at)}</div>
                    </div>
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Check-in lúc</span>
                      <div className={readonlyBox}>{item?.Checked_in_at ? formatDateTime(item.Checked_in_at) : 'Chưa check-in'}</div>
                    </div>
                    <div>
                      {lbl('Thiệp mời', 'Invite_status')}
                      {showPerson ? (
                        <select
                          value={f.Invite_status}
                          disabled={invOrig === 'doing'}
                          onChange={e => setTicketForm({ Invite_status: e.target.value })}
                          className={inp('Invite_status')}
                          title={invOrig === 'doing' ? 'Thiệp đang được gửi, chưa thể đổi' : 'Chỉ đặt được Chờ gửi hoặc Hủy gửi; Đã gửi / Gửi lỗi do hệ thống ghi'}
                        >
                          {invOptions.map(v => (
                            <option key={v} value={v}>
                              {INVITE_LABEL[v]}{v === invOrig && !['todo', 'pending'].includes(v) ? ' (hiện tại)' : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className={readonlyBox}>{INVITE_LABEL[f.Invite_status] || f.Invite_status}</div>
                      )}
                    </div>
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Gửi lần cuối lúc</span>
                      <div className={readonlyBox}>{item?.Invite_sent_at ? formatDateTime(item.Invite_sent_at) : '-'}</div>
                    </div>
                    <div className="col-span-2">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Link thiệp mời</span>
                      {inviteLinks.length > 0 ? (
                        <div className="flex flex-wrap gap-2 min-h-[38px] items-center">
                          {inviteLinks.map((l, i) => (
                            <span key={i} className="inline-flex items-stretch rounded-lg border border-blue-200 bg-white overflow-hidden text-xs font-semibold">
                              <a
                                href={l.url} target="_blank" rel="noopener noreferrer"
                                className="px-2.5 py-2 text-blue-700 hover:bg-blue-50 flex items-center gap-1 whitespace-nowrap"
                                title={l.url}
                              >
                                {l.label} <i className="ph ph-arrow-square-out"></i>
                              </a>
                              <button
                                type="button" onClick={() => copyLink(l.url)}
                                className="px-2 border-l border-blue-200 text-gray-500 hover:bg-gray-50 cursor-pointer"
                                title="Chép link để gửi khách"
                              >
                                <i className="ph ph-copy"></i>
                              </button>
                              {canShare && (
                                <button
                                  type="button" onClick={() => shareLink(l, f.Fullname)}
                                  className="px-2 border-l border-blue-200 text-gray-500 hover:bg-gray-50 cursor-pointer"
                                  title="Chia sẻ link"
                                >
                                  <i className="ph ph-share-network"></i>
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className={readonlyBox}>-</div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Người tham dự */}
                {showPerson && (
                  <div className={card}>
                    {cardTitle('ph-user', 'Người tham dự', sectionRestore(PERSON_FIELDS))}

                    <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
                    {avatarBlock}
                    <div className="flex-1 min-w-0 grid grid-cols-2 md:grid-cols-4 gap-3 content-start">
                      <div className="col-span-2">
                        {lbl('Họ tên *', 'Fullname')}
                        <input type="text" value={f.Fullname} onChange={e => setTicketForm({ Fullname: e.target.value })} className={inp('Fullname')} />
                      </div>
                      <div>
                        {lbl('Xưng hô', 'Gender')}
                        <select value={f.Gender} onChange={e => setTicketForm({ Gender: e.target.value })} className={inp('Gender')}>
                          <option value="male">Ông</option>
                          <option value="female">Bà</option>
                          <option value="">Khác</option>
                        </select>
                      </div>
                      <div>
                        {lbl('Tên gọi khác', 'Alt_name')}
                        <input type="text" value={f.Alt_name} onChange={e => setTicketForm({ Alt_name: e.target.value })} className={inp('Alt_name')} />
                      </div>

                      <div className="col-span-2 md:col-span-1">
                        {lbl('Số điện thoại', 'Phone')}
                        <input type="text" inputMode="tel" value={f.Phone} onChange={e => setTicketForm({ Phone: e.target.value })} className={inp('Phone') + ' font-mono'} />
                      </div>
                      <div className="col-span-2 md:col-span-1">
                        {lbl('Email', 'Email')}
                        <input type="email" value={f.Email} onChange={e => setTicketForm({ Email: e.target.value })} className={inp('Email')} />
                      </div>
                      <div className="col-span-2">
                        {lbl('Vai trò tại các hiệp hội', 'Role')}
                        <input type="text" value={f.Role} onChange={e => setTicketForm({ Role: e.target.value })} className={inp('Role')} />
                      </div>

                      <div className="col-span-2">
                        {lbl('Chức vụ', 'Position')}
                        <input type="text" value={f.Position} onChange={e => setTicketForm({ Position: e.target.value })} className={inp('Position')} />
                      </div>
                      <div className="col-span-2">
                        {lbl('Đơn vị / Công ty', 'Company')}
                        <input type="text" value={f.Company} onChange={e => setTicketForm({ Company: e.target.value })} className={inp('Company')} />
                      </div>

                      <div className="col-span-2">
                        {lbl('Ghi chú', 'Note')}
                        <input type="text" value={f.Note} onChange={e => setTicketForm({ Note: e.target.value })} className={inp('Note')} />
                      </div>
                      <div className="col-span-2">
                        {lbl('Link ảnh chân dung', 'Avatar_url')}
                        <div className="flex gap-2">
                          <input
                            type="text" value={f.Avatar_url} disabled={!avatarUnlocked}
                            onChange={e => setTicketForm({ Avatar_url: e.target.value })}
                            placeholder={avatarUnlocked ? 'Dán link ảnh từ Thư viện Media (https://...)' : 'Đang khóa — bấm ổ khóa bên phải để sửa'}
                            className={inp('Avatar_url')}
                          />
                          <button
                            type="button"
                            onClick={() => (avatarUnlocked ? setAvatarUnlocked(false) : setAvatarConfirmOpen(true))}
                            className={`shrink-0 w-[38px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                              avatarUnlocked ? 'bg-amber-50 border-amber-400 text-amber-600 hover:bg-amber-100' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
                            }`}
                            title={avatarUnlocked ? 'Khóa lại ảnh' : 'Mở khóa để sửa ảnh'}
                          >
                            <i className={`ph text-base ${avatarUnlocked ? 'ph-lock-simple-open' : 'ph-lock-simple'}`}></i>
                          </button>
                        </div>
                      </div>
                    </div>
                    </div>
                  </div>
                )}

                {/* Vé / Gala */}
                {showTicket && (
                  <div className={card}>
                    {cardTitle('ph-ticket', 'Vé và Gala', sectionRestore(TICKET_FIELDS))}

                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                      <div>
                        {lbl('Tư cách', 'Attendee_type')}
                        <select value={f.Attendee_type} onChange={e => onTicketTypeChange(e.target.value)} className={inp('Attendee_type')}>
                          <option value="">— Chưa xác định —</option>
                          <option value="member">Hội viên</option>
                          <option value="guest">Khách</option>
                        </select>
                      </div>

                      <div>
                        {lbl('Gala Dinner', 'Attend_gala')}
                        <label className={`flex items-center gap-2 border rounded-lg px-3 py-2 text-sm font-semibold cursor-pointer select-none transition-colors ${
                          isChanged('Attend_gala') ? 'bg-amber-50 border-amber-400 text-amber-800' : 'bg-white border-gray-300 text-gray-700'
                        }`}>
                          <input
                            type="checkbox"
                            checked={galaOn}
                            onChange={e => onTicketGalaToggle(e.target.checked)}
                            className="w-4 h-4"
                          />
                          Tham gia
                        </label>
                      </div>

                      <div>
                        {lbl('Số tiền Gala (đ)', 'Gala_fee')}
                        <input
                          type="number" min="0" step="1000" disabled={!galaOn}
                          value={f.Gala_fee}
                          onChange={e => setTicketForm({ Gala_fee: e.target.value })}
                          className={inp('Gala_fee') + ' font-mono'}
                        />
                      </div>

                      <div>
                        {lbl('Thanh toán', 'Paid')}
                        <select
                          value={f.Paid ? '1' : '0'} disabled={!galaOn}
                          onChange={e => setTicketForm({ Paid: e.target.value === '1' })}
                          className={inp('Paid')}
                        >
                          <option value="0">Chưa thanh toán</option>
                          <option value="1">Thanh toán</option>
                        </select>
                      </div>

                      <div>
                        <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1 h-4">Thanh toán lúc</span>
                        <div className={readonlyBox}>
                          {galaOn && f.Paid
                            ? (item?.Paid_at ? formatDateTime(item.Paid_at) : 'Ghi nhận khi lưu')
                            : '-'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Chân: Khôi phục / Đóng / Lưu */}
              <div className="px-3 sm:px-6 py-3 border-t border-gray-100 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
                <button
                  type="button" onClick={restoreAll} disabled={!isDirty || isTicketSaving}
                  className="px-3 py-2 rounded-lg text-sm font-semibold text-amber-700 hover:bg-amber-50 disabled:text-gray-300 disabled:hover:bg-transparent disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="ph ph-arrow-counter-clockwise"></i> Khôi phục tất cả
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button" onClick={closeTicketModal} disabled={isTicketSaving}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button" onClick={saveTicketModal} disabled={!isDirty || isTicketSaving}
                    className="px-5 py-2 rounded-lg text-sm font-bold bg-[#1e3a8a] text-white hover:bg-[#172554] disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    {isTicketSaving ? 'Đang lưu...' : isDirty ? `Lưu thay đổi (${changedKeys.length})` : 'Lưu'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {avatarConfirmOpen && (
            <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4" onClick={() => setAvatarConfirmOpen(false)}>
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
                <div className="flex items-start gap-3">
                  <div className="shrink-0 w-10 h-10 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
                    <i className="ph ph-lock-simple-open text-xl"></i>
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-gray-800 m-0">Chỉnh sửa ảnh chân dung?</h4>
                    <p className="text-sm text-gray-600 m-0 mt-1 leading-relaxed">
                      Bạn muốn chỉnh sửa thông tin này? Ảnh đã được người tham dự gửi khi đăng ký và sẽ hiện trên màn hình chào mừng.
                      Chỉ đổi khi cần thiết.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-5">
                  <button type="button" onClick={() => setAvatarConfirmOpen(false)}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer">Hủy</button>
                  <button type="button" onClick={() => { setAvatarUnlocked(true); setAvatarConfirmOpen(false); }}
                    className="px-4 py-2 rounded-lg text-sm font-bold bg-[#1e3a8a] text-white hover:bg-[#172554] cursor-pointer">Mở khóa</button>
                </div>
              </div>
            </div>
          )}
          </>
        );
      })()}

      {isAddModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in px-4">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-[1400px] h-[85vh] flex flex-col">

            <div className="shrink-0 px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <i className="ph ph-user-plus text-green-600"></i> Thêm người tham dự (nhập tay)
              </h3>
              <button type="button" onClick={closeAddModal} disabled={isAdding} className="text-gray-400 hover:text-red-600 transition text-xl leading-none disabled:opacity-40">
                &times;
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col gap-3">
              <p className="text-xs text-gray-500 -mt-1 mb-1">
                Chỉ <b>Họ tên</b> là bắt buộc. Mỗi dòng sẽ tạo 1 hồ sơ tham dự và 1 vé "Chưa check-in" cho sự kiện này ngay khi lưu.
              </p>

              {addRows.map((row) => {
                const isExpanded = !!expandedAddRows[row._id];
                return (
                <div key={row._id} className="border border-gray-200 rounded-lg p-3 bg-gray-50/50 relative flex flex-col gap-2.5">
                  {addRows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeAddRow(row._id)}
                      disabled={isAdding}
                      title="Xóa dòng này"
                      className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition disabled:opacity-40"
                    >
                      <i className="ph ph-x text-sm"></i>
                    </button>
                  )}

                  {/* DÒNG 1: Họ tên / Tên gọi khác / Chức danh / Chức vụ / Đơn vị / Giới tính — 1 hàng duy nhất, Đơn vị rộng hơn, Giới tính hẹp lại */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[1.2fr_1fr_1fr_1fr_1.6fr_0.8fr] gap-2.5 pr-6">
                    <div className="relative">
                      <input
                        type="text" placeholder="Họ tên" value={row.Fullname} disabled={isAdding}
                        onChange={e => updateAddRow(row._id, 'Fullname', e.target.value)}
                        className={`w-full pl-2.5 pr-5 py-1.5 border rounded text-sm focus:outline-none bg-white ${
                          !isAddRowBlank(row, keywordDraft[row._id]) && !row.Fullname.trim()
                            ? 'border-red-400 focus:border-red-500 ring-1 ring-red-100'
                            : 'border-gray-300 focus:border-[#1e3a8a]'
                        }`}
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-red-500 text-xs font-bold">*</span>
                    </div>
                    <input
                      type="text" placeholder="Tên gọi khác" value={row.Alt_name} disabled={isAdding}
                      onChange={e => updateAddRow(row._id, 'Alt_name', e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:border-[#1e3a8a] bg-white"
                    />
                    <input
                      type="text" placeholder="Vai trò tại các hiệp hội" value={row.Role} disabled={isAdding}
                      onChange={e => updateAddRow(row._id, 'Role', e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:border-[#1e3a8a] bg-white"
                    />
                    <input
                      type="text" placeholder="Chức vụ" value={row.Position} disabled={isAdding}
                      onChange={e => updateAddRow(row._id, 'Position', e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:border-[#1e3a8a] bg-white"
                    />
                    <input
                      type="text" placeholder="Đơn vị / Công ty" value={row.Company} disabled={isAdding}
                      onChange={e => updateAddRow(row._id, 'Company', e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:border-[#1e3a8a] bg-white"
                    />
                    <select
                      value={row.Gender} disabled={isAdding}
                      onChange={e => updateAddRow(row._id, 'Gender', e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:border-[#1e3a8a] bg-white text-gray-700"
                    >
                      <option value="">Giới tính...</option>
                      <option value="male">Nam</option>
                      <option value="female">Nữ</option>
                    </select>
                  </div>

                  {/* NÚT MỞ RỘNG THÔNG TIN THÊM */}
                  <button
                    type="button"
                    onClick={() => toggleExpandAddRow(row._id)}
                    className="self-start text-[11px] font-semibold text-gray-500 hover:text-[#1e3a8a] flex items-center gap-1 transition-colors"
                  >
                    <i className={`ph ${isExpanded ? 'ph-check-square' : 'ph-square'} text-sm`}></i>
                    Thông tin thêm (Email, SĐT, Ghi chú, Từ khóa, Ảnh đại diện)
                  </button>

                  {/* DÒNG 3 (ẨN MẶC ĐỊNH): Email / SĐT / Ghi chú / Từ khóa + Avatar URL */}
                  {isExpanded && (
                    <div className="flex flex-col gap-2.5 pt-2.5 border-t border-gray-200 animate-fade-in">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pr-6">
                        <input
                          type="text" placeholder="Email" value={row.Email} disabled={isAdding}
                          onChange={e => updateAddRow(row._id, 'Email', e.target.value)}
                          className="px-2.5 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:border-[#1e3a8a] bg-white"
                        />
                        <input
                          type="text" placeholder="Số điện thoại" value={row.Phone} disabled={isAdding}
                          onChange={e => updateAddRow(row._id, 'Phone', e.target.value)}
                          className="px-2.5 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:border-[#1e3a8a] bg-white"
                        />
                        <input
                          type="text" placeholder="Ghi chú" value={row.Note} disabled={isAdding}
                          onChange={e => updateAddRow(row._id, 'Note', e.target.value)}
                          className="px-2.5 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:border-[#1e3a8a] bg-white"
                        />
                        <div className="flex flex-wrap items-center gap-1 px-2 py-1 border border-gray-300 rounded text-sm bg-white focus-within:border-[#1e3a8a] min-h-[34px]">
                          {row.Keyword.map(tag => (
                            <span key={tag} className="inline-flex items-center gap-1 bg-blue-50 text-[#1e3a8a] text-[11px] font-semibold pl-1.5 pr-1 py-0.5 rounded">
                              {tag}
                              <button
                                type="button"
                                onClick={() => removeKeywordTag(row._id, tag)}
                                disabled={isAdding}
                                className="hover:text-red-600 disabled:opacity-40"
                              >
                                <i className="ph ph-x text-[10px]"></i>
                              </button>
                            </span>
                          ))}
                          <input
                            type="text"
                            value={keywordDraft[row._id] || ''}
                            disabled={isAdding}
                            placeholder={row.Keyword.length === 0 ? "Từ khóa, gõ xong bấm dấu phẩy..." : ""}
                            onChange={e => handleKeywordChange(row._id, e.target.value)}
                            onKeyDown={e => handleKeywordKeyDown(e, row._id)}
                            className="flex-1 min-w-[70px] outline-none text-sm bg-transparent"
                          />
                        </div>
                      </div>
                      <input
                        type="text" placeholder="Link ảnh đại diện (dán URL — muốn tải ảnh lên thì dùng Thư viện Media)" value={row.Avatar_url} disabled={isAdding}
                        onChange={e => updateAddRow(row._id, 'Avatar_url', e.target.value)}
                        className="px-2.5 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:border-[#1e3a8a] bg-white mr-6"
                      />
                    </div>
                  )}
                </div>
              );})}

              <button
                type="button"
                onClick={addEmptyRow}
                disabled={isAdding}
                className="self-start text-xs font-semibold text-[#1e3a8a] hover:text-[#172554] flex items-center gap-1.5 px-2 py-1.5 disabled:opacity-40"
              >
                <i className="ph ph-plus-circle text-base"></i> Thêm dòng
              </button>
            </div>

            <div className="shrink-0 px-5 py-4 border-t border-gray-200 flex items-center justify-between gap-3">
              {invalidAddRows.length > 0 ? (
                <p className="text-xs font-semibold text-red-600 flex items-center gap-1.5">
                  <i className="ph ph-warning-circle text-sm"></i>
                  Còn {invalidAddRows.length} dòng thiếu Họ tên
                </p>
              ) : <span />}

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={closeAddModal}
                  disabled={isAdding}
                  className="py-2.5 px-5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg transition-colors disabled:opacity-50 text-sm cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={submitAddParticipants}
                  disabled={isAdding || !canSubmitAdd}
                  className="py-2.5 px-6 bg-green-600 hover:bg-green-700 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed text-sm shadow-sm cursor-pointer"
                >
                {isAdding ? (
                  <><i className="ph ph-spinner animate-spin text-base"></i> Đang lưu...</>
                ) : (
                  <><i className="ph ph-floppy-disk text-base"></i> Lưu tất cả ({validAddCount})</>
                )}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      <div className="bg-white p-3 sm:p-4 rounded-xl shadow-sm border border-gray-100 relative md:overflow-hidden flex flex-col gap-4 md:flex-1 md:min-h-0">

        <div className="shrink-0 pb-3 border-b border-gray-200 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
          <div className="flex flex-col">
            <h2 className="text-lg font-bold text-[#1e3a8a] flex items-center gap-2">
              <i className="ph ph-address-book"></i> Danh sách đăng ký
            </h2>
          </div>

          <div className="flex items-center gap-2 w-full lg:w-auto bg-gray-50 p-1 rounded-lg border border-gray-200">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider pl-2">Event ID:</span>
              <input 
                type="text" 
                value={searchEventIdInput}
                disabled={isEventIdLocked}
                onChange={e => setSearchEventIdInput(e.target.value)}
                placeholder="Mã sự kiện..." 
                className={`px-2 py-1 border rounded text-xs font-mono font-bold w-32 focus:outline-none transition-colors ${
                  isEventIdLocked 
                    ? 'bg-gray-200 text-gray-600 border-gray-300 cursor-not-allowed' 
                    : 'bg-white text-gray-900 border-gray-400 focus:border-[#1e3a8a]'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={handleEventIdAction}
              className={`px-3 py-1 text-xs font-bold rounded transition-colors active:scale-95 flex items-center gap-1 ${
                isEventIdLocked 
                  ? 'bg-white border border-gray-300 text-gray-700 hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a]' 
                  : 'bg-[#1e3a8a] text-white border border-[#1e3a8a] hover:bg-[#172554]'
              }`}
            >
              {isEventIdLocked ? <><i className="ph ph-lock-key-open"></i> Mở khóa</> : <><i className="ph ph-magnifying-glass"></i> Tìm</>}
            </button>
          </div>

          <div className="shrink-0 w-full sm:w-auto grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            {can('ticket.add') && (
              <button
                type="button"
                onClick={openAddModal}
                className="w-full sm:w-auto bg-green-600 text-white hover:bg-green-700 transition-colors px-3 py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
              >
                <i className="ph ph-user-plus text-base"></i> Thêm
              </button>
            )}

            {can('ticket.checkin') && (
              <Link
                  to={`/event/scanner/${eventId}`}
                  className="w-full sm:w-auto bg-gray-800 text-white hover:bg-black transition-colors px-3 py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                >
                  <i className="ph ph-qr-code text-base"></i> Check-in QR
              </Link>
            )}
            
            {can('led.use') && (
              <Link
                to={`/event/quick-welcome/${eventId}`}
                className="w-full sm:w-auto bg-amber-500 text-white hover:bg-amber-600 transition-colors px-3 py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 whitespace-nowrap"
                title="Chào mừng nhanh khách không đăng ký (không lưu danh sách)"
              >
                <i className="ph ph-hand-waving text-base"></i> Chào nhanh
              </Link>
            )}

            {can('led.use') && (
              <Link 
                to={selectedGate ? `/event/led-screen/${eventId}/${selectedGate}` : `/event/led-screen/${eventId}`} 
                target="_blank"
                className="w-full sm:w-auto bg-white text-[#1e3a8a] hover:bg-[#1e3a8a] hover:text-white border border-[#1e3a8a] transition-colors px-3 py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                title="Mở màn hình LED ở tab mới"
              >
                <i className="ph ph-monitor-play text-base"></i> Màn hình LED
              </Link>
            )}

            <Link 
              to="/event" 
              className="col-span-2 sm:col-span-1 w-full sm:w-auto bg-gray-100 hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a] border border-gray-200 transition-colors px-3 py-1.5 rounded text-xs font-semibold text-gray-700 flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
            >
              <i className="ph ph-arrow-left"></i> Quay lại danh sách
            </Link>
          </div>
        </div>

        <div className="shrink-0 grid grid-cols-3 gap-2 sm:gap-3">
          <div className="bg-gray-50 border border-gray-200 py-2 px-2 sm:px-3 rounded-lg flex items-center gap-2 sm:gap-3">
            <div className="hidden sm:flex w-8 h-8 rounded bg-blue-50 items-center justify-center border border-blue-100 text-[#1e3a8a]">
              <i className="ph ph-ticket text-lg font-bold"></i>
            </div>
            <div>
              <span className="block text-[9px] sm:text-[10px] font-bold text-gray-400 uppercase tracking-tight sm:tracking-wider leading-tight">Tổng lượt đăng ký</span>
              <span className="text-lg font-black text-gray-800 font-mono leading-none">{loading ? '...' : stats.total}</span>
            </div>
          </div>

          <div className="bg-gray-50 border border-gray-200 py-2 px-2 sm:px-3 rounded-lg flex items-center gap-2 sm:gap-3">
            <div className="hidden sm:flex w-8 h-8 rounded bg-green-50 items-center justify-center border border-green-100 text-green-600">
              <i className="ph ph-user-check text-lg font-bold"></i>
            </div>
            <div>
              <span className="block text-[9px] sm:text-[10px] font-bold text-gray-400 uppercase tracking-tight sm:tracking-wider leading-tight">Đã Check-in</span>
              <span className="text-lg font-black text-green-600 font-mono leading-none">{loading ? '...' : stats.checkedIn}</span>
            </div>
          </div>

          <div className="bg-gray-50 border border-gray-200 py-2 px-2 sm:px-3 rounded-lg flex items-center gap-2 sm:gap-3">
            <div className="hidden sm:flex w-8 h-8 rounded bg-yellow-50 items-center justify-center border border-yellow-100 text-yellow-600">
              <i className="ph ph-clock text-lg font-bold"></i>
            </div>
            <div>
              <span className="block text-[9px] sm:text-[10px] font-bold text-gray-400 uppercase tracking-tight sm:tracking-wider leading-tight">Chưa Check-In</span>
              <span className="text-lg font-black text-yellow-600 font-mono leading-none">{loading ? '...' : stats.registered}</span>
            </div>
          </div>
        </div>

        {can('ticket.pay') && (
          <div className="shrink-0 grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Vé dự Gala', value: stats.galaCount, color: 'text-[#1e3a8a]' },
              { label: 'Đã thu', value: `${stats.paidCount}/${stats.galaCount}`, color: 'text-green-600' },
              { label: 'Tiền đã thu', value: fmtMoney(stats.collected), color: 'text-green-600' },
              { label: 'Còn phải thu', value: fmtMoney(stats.expected - stats.collected), color: 'text-amber-600' },
            ].map(card => (
              <div key={card.label} className="bg-gray-50 border border-gray-200 py-2 px-3 rounded-lg">
                <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">{card.label}</span>
                <span className={`text-lg font-black font-mono leading-none ${card.color}`}>{loading ? '...' : card.value}</span>
              </div>
            ))}
          </div>
        )}

        <div className="shrink-0 flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
          <div className="flex flex-col sm:flex-row items-center gap-2 w-full md:w-auto">
            
            <div className="relative w-full sm:w-[280px]">
              <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-gray-400">
                <i className="ph ph-magnifying-glass text-base"></i>
              </div>
              <input
                type="text"
                placeholder="Tìm theo tên, mã vé, chức vụ..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-blue-100 focus:border-[#1e3a8a] outline-none transition bg-gray-50 focus:bg-white text-xs"
              />
              {searchTerm && (
                <button onClick={() => setSearchTerm('')} className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-red-600 transition">
                  <i className="ph ph-x-circle text-base"></i>
                </button>
              )}
            </div>

            <button 
              onClick={() => {
                fetchRegistrations(eventId);
                setCountdown(30); // Reset timer khi bấm làm mới thủ công
              }}
              disabled={loading}
              className="w-full sm:w-auto bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-1.5 rounded text-xs font-semibold transition flex items-center justify-center gap-1.5 border border-gray-200 shrink-0"
            >
              <i className={`ph ph-arrows-clockwise text-base ${loading ? 'animate-spin' : ''}`}></i> Làm mới
            </button>

            <div className="flex items-center gap-1.5 bg-gray-50 p-1 rounded border border-gray-200 w-full sm:w-auto ml-0 sm:ml-2">
              <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider pl-1.5 whitespace-nowrap">Gate:</span>
              <select 
                value={selectedGate}
                disabled={isGateLocked}
                onChange={(e) => setSelectedGate(e.target.value)}
                className={`px-1.5 py-1 border rounded text-xs font-semibold w-24 focus:outline-none transition-colors ${
                  isGateLocked 
                    ? 'bg-gray-200 text-gray-600 border-gray-300 cursor-not-allowed' 
                    : 'bg-white text-gray-900 border-gray-400 focus:border-[#1e3a8a]'
                }`}
              >
                <option value="">Mặc định</option>
                {AVAILABLE_GATES.map(g => (
                  <option key={g.id} value={g.id}>{g.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsGateLocked(!isGateLocked)}
                className={`px-2 py-1 text-xs font-bold rounded transition-colors active:scale-95 flex items-center gap-1 border ${
                  isGateLocked 
                    ? 'bg-white border-gray-300 text-gray-700 hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a]' 
                    : 'bg-[#1e3a8a] text-white border-[#1e3a8a] hover:bg-[#172554]'
                }`}
              >
                {isGateLocked ? (
                  <><i className="ph ph-pencil-simple text-sm"></i> Thay đổi</>
                ) : (
                  <><i className="ph ph-check-circle text-sm"></i> Chọn</>
                )}
              </button>
            </div>

          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto mt-2 md:mt-0">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-2 py-1.5 border border-gray-300 rounded text-xs font-semibold bg-white focus:outline-none focus:border-[#1e3a8a]"
            title="Lọc theo tư cách"
          >
            <option value="all">Mọi tư cách</option>
            <option value="member">Hội viên</option>
            <option value="guest">Khách</option>
          </select>
          <select
            value={galaFilter}
            onChange={(e) => setGalaFilter(e.target.value)}
            className="px-2 py-1.5 border border-gray-300 rounded text-xs font-semibold bg-white focus:outline-none focus:border-[#1e3a8a]"
            title="Lọc theo Gala"
          >
            <option value="all">Tất cả Gala</option>
            <option value="gala">Có dự Gala</option>
            <option value="unpaid">Gala chưa thu tiền</option>
            <option value="paid">Gala đã thu tiền</option>
            <option value="nogala">Không dự Gala</option>
          </select>
          <button
            type="button"
            onClick={exportCsv}
            disabled={loading || filteredData.length === 0}
            className="bg-white border border-gray-300 text-gray-700 hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a] disabled:opacity-50 px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors"
            title="Tải danh sách đang hiển thị (mở được bằng Excel)"
          >
            <i className="ph ph-file-xls text-base"></i> Xuất Excel
          </button>
          <div className="flex bg-gray-100 p-1 rounded w-full md:w-auto border border-gray-200">
            {[
              { id: 'all', label: 'Tất cả' },
              { id: 'checked-in', label: 'Đã Check-in' },
              { id: 'registered', label: 'Chưa Check-in' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setCurrentTab(tab.id)}
                className={`flex-1 md:flex-none px-3 py-1 text-xs font-semibold rounded transition-colors duration-200 ${
                  currentTab === tab.id 
                    ? 'bg-white text-[#1e3a8a] shadow-sm border border-gray-200' 
                    : 'text-gray-500 hover:bg-[#1e3a8a] hover:text-white border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          </div>
        </div>

        <div className="md:flex-1 md:min-h-0 md:overflow-y-auto">
        {loading ? (
          <>
          <div className="md:hidden space-y-2">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={`m-sk-${idx}`} className="animate-pulse border border-gray-200 rounded-lg p-3 flex gap-3">
                <div className="w-11 h-11 rounded-full bg-gray-200 shrink-0"></div>
                <div className="flex-1 space-y-2"><div className="h-4 bg-gray-200 rounded w-2/3"></div><div className="h-3 bg-gray-100 rounded w-1/2"></div></div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse table-fixed min-w-[1100px]">
              <thead className="sticky top-0 z-10">
                <tr className="bg-blue-50 text-[#1e3a8a] text-[11px] uppercase tracking-wider border-b border-blue-100 select-none">
                  <th className="py-2.5 px-3 font-bold w-[12%]">Mã số vé</th>
                  <th className="py-2.5 px-3 font-bold w-[17%]">Người tham gia</th>
                  <th className="py-2.5 px-3 font-bold w-[10%]">Vai trò hiệp hội</th>
                  <th className="py-2.5 px-3 font-bold w-[12%]">Chức vụ & Đơn vị</th>
                  <th className="py-2.5 px-3 font-bold w-[16%]">Thời gian</th>
                  <th className="py-2.5 px-3 font-bold w-[8%]">Tư cách</th>
                  <th className="py-2.5 px-3 font-bold w-[15%]">Gala</th>
                  <th className="py-2.5 px-3 font-bold w-[7%] text-center">Check-in</th>
                  <th className="py-2.5 px-2 font-bold w-[3%]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
                {Array.from({ length: 5 }).map((_, idx) => <SkeletonRow key={`skeleton-${idx}`} />)}
              </tbody>
            </table>
          </div>
          </>
        ) : error ? (
          <div className="p-8 text-center text-red-500 bg-white border border-gray-200 rounded-lg flex items-center justify-center gap-2">
            <i className="ph ph-warning-circle text-xl"></i>
            <span>{error}</span>
          </div>
        ) : registrations.length === 0 ? (
          <div className="p-12 text-center bg-white border border-gray-200 rounded-lg flex flex-col items-center justify-center text-gray-400">
            <i className="ph ph-ticket text-5xl mb-3 text-gray-300"></i>
            <p className="text-sm font-semibold text-gray-500">Sự kiện này hiện chưa có dữ liệu đăng ký vé tham gia.</p>
            <p className="text-xs text-gray-400 mt-1">Hệ thống sẽ tự động cập nhật khi có đăng ký mới.</p>
          </div>
        ) : (
          <>
          <div className="md:hidden space-y-2">
            {filteredData.length > 0 ? filteredData.map(renderMobileCard) : (
              <div className="p-8 text-center text-gray-500 border border-gray-200 rounded-lg">
                <i className="ph ph-magnifying-glass text-3xl mb-2 text-gray-300"></i>
                <p className="m-0">Không tìm thấy kết quả nào phù hợp với bộ lọc.</p>
              </div>
            )}
          </div>
          <div className="hidden md:block overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse table-fixed min-w-[1100px]">
              <thead className="sticky top-0 z-10">
                <tr className="bg-blue-50 text-[#1e3a8a] text-[11px] uppercase tracking-wider border-b border-blue-100 select-none">
                  <th className="py-2.5 px-3 font-bold w-[12%]">Mã số vé</th>
                  <th className="py-2.5 px-3 font-bold w-[17%]">Người tham gia</th>
                  <th className="py-2.5 px-3 font-bold w-[10%]">Vai trò hiệp hội</th>
                  <th className="py-2.5 px-3 font-bold w-[12%]">Chức vụ & Đơn vị</th>
                  <th className="py-2.5 px-3 font-bold w-[16%]">Thời gian</th>
                  <th className="py-2.5 px-3 font-bold w-[8%]">Tư cách</th>
                  <th className="py-2.5 px-3 font-bold w-[15%]">Gala</th>
                  <th className="py-2.5 px-3 font-bold w-[7%] text-center">Check-in</th>
                  <th className="py-2.5 px-2 font-bold w-[3%]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
                {filteredData.length > 0 ? (
                  filteredData.map((item) => {
                    const isTicketCheckedIn = item.Status_ticket === 'checked-in';
                    const isTicketLocked = item.Status_ticket === 'lock';
                    const rowKey = item.ticket_record_id || item.Ticket_id;
                    const isExpanded = expandedRows[rowKey];

                    return (
                      <React.Fragment key={rowKey}>
                        <tr className={`transition-colors h-[65px] hover:bg-blue-50/20 bg-white ${isExpanded ? 'border-b-0' : ''}`}>
                          
                          <td className="py-2 px-4">
                            <span className="inline-block bg-blue-50 text-[#1e3a8a] border border-blue-100 px-2.5 py-1.5 rounded text-[11px] font-mono font-bold tracking-wider shadow-sm whitespace-nowrap">
                              {item.Ticket_id || '-'}
                            </span>
                          </td>
                          
                          <td className="py-2 px-4">
                            <div className="flex items-center gap-3">
                              <img
                                src={item.Avatar_url || avatarFallback(item.Fullname, 'ff0000')}
                                alt="avatar"
                                className="w-8 h-8 object-cover rounded-full border border-gray-200 shadow-sm shrink-0"
                                onError={(e) => { e.target.src = avatarFallback(item.Fullname, 'ff0000'); }}
                              />
                              <div className="flex-1 truncate">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-gray-800 text-[13px] tracking-tight truncate">{item.Fullname || '-'}</span>
                                  {parseInviteLinks(item.Invite_links).length > 0 && (
                                    <i className="ph ph-envelope-simple-open text-green-600 text-sm shrink-0" title="Đã có link thiệp mời"></i>
                                  )}

                                  {(item.Phone || item.Email || item.Note) && (
                                    <button
                                      type="button"
                                      onClick={() => toggleRowExpansion(rowKey)}
                                      className={`shrink-0 flex items-center justify-center w-[22px] h-[22px] rounded border transition-colors ${
                                        isExpanded
                                          ? 'border-[#1e3a8a] text-[#1e3a8a] bg-blue-50'
                                          : 'border-transparent text-gray-400 hover:border-[#1e3a8a] hover:text-[#1e3a8a]'
                                      }`}
                                      title="Xem thông tin liên hệ"
                                    >
                                      <i className={`ph text-sm ${isExpanded ? 'ph-caret-up' : 'ph-caret-down'}`}></i>
                                    </button>
                                  )}

                                </div>
                                {item.Alt_name && (
                                  <div className="text-[11px] text-gray-400 italic font-medium mt-0.5">({item.Alt_name})</div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-2 px-4">
                            <span className="text-[12.5px] font-semibold text-gray-700">
                              {item.Role || '-'}
                            </span>
                          </td>

                          <td className="py-2 px-4">
                            <div className="text-[12.5px] font-semibold text-gray-700 truncate">{item.Position || '-'}</div>
                            <div className="text-[11px] text-gray-400 font-bold truncate mt-0.5">{item.Company || 'Chưa cập nhật'}</div>
                          </td>

                          <td className="py-2 px-4 text-xs font-semibold text-gray-500">
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-gray-400 uppercase w-14 shrink-0">Đăng ký:</span>
                                <span className="text-gray-700 font-mono whitespace-nowrap">{formatDateTime(item.Registered_at)}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-gray-400 uppercase w-14 shrink-0">Check-in:</span>
                                <span className={`font-mono whitespace-nowrap ${isTicketCheckedIn ? 'text-[#1e3a8a] font-bold' : 'text-gray-400'}`}>
                                  {item.Checked_in_at ? formatDateTime(item.Checked_in_at) : '-'}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td className="py-2 px-3">
                            {item.Attendee_type ? (
                              <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${
                                item.Attendee_type === 'member' ? 'bg-blue-50 text-[#1e3a8a]' : 'bg-gray-100 text-gray-600'
                              }`}>
                                {TYPE_LABEL[item.Attendee_type]}
                              </span>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </td>

                          <td className="py-2 px-3">
                            {item.Attend_gala ? (
                              <>
                                {item.Paid_at ? (
                                  <span
                                    className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-green-100 text-green-700 whitespace-nowrap"
                                    title={`Thanh toán lúc ${formatDateTime(item.Paid_at)}`}
                                  >
                                    Đã thanh toán
                                  </span>
                                ) : (
                                  <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700 whitespace-nowrap">
                                    Chưa thanh toán
                                  </span>
                                )}
                                <div className="text-[11px] font-mono text-gray-500 mt-0.5">{fmtMoney(item.Gala_fee)}</div>
                              </>
                            ) : (
                              <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-500 whitespace-nowrap">
                                Không tham gia
                              </span>
                            )}
                          </td>

                          <td className="py-2 px-4 text-center">
                            <div className="flex items-center justify-center">
                              {isTicketLocked ? (
                                <div title="Hệ thống đã khóa" className="p-1">
                                  <i className="ph ph-lock-simple font-bold text-red-600 text-lg"></i>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleToggleClick(item.Ticket_id, item.Status_ticket)}
                                  disabled={!can('ticket.checkin')}
                                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                    isTicketCheckedIn ? 'bg-green-500' : 'bg-gray-200'
                                  }`}
                                  title={isTicketCheckedIn ? "Gạt để hủy check-in" : "Gạt để check-in"}
                                >
                                  <span
                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                      isTicketCheckedIn ? 'translate-x-4' : 'translate-x-0'
                                    }`}
                                  />
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="py-2 px-2 text-center">
                            {can('ticket.pay', 'ticket.edit') && (
                              <button
                                type="button"
                                onClick={() => openTicketModal(item)}
                                className="inline-flex items-center justify-center w-[26px] h-[26px] rounded border border-transparent text-gray-400 hover:border-[#1e3a8a] hover:text-[#1e3a8a] transition-colors cursor-pointer"
                                title="Sửa thông tin người tham dự / vé / thanh toán"
                              >
                                <i className="ph ph-pencil-simple text-sm"></i>
                              </button>
                            )}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-gray-50/50">
                            <td colSpan="9" className="py-3 px-4 pt-0">
                              <div className="flex flex-col gap-2 p-3 bg-white border border-gray-200 rounded-lg shadow-sm text-xs animate-fade-in ml-[16%] lg:ml-[16%]">
                                <div className="flex items-center gap-8">
                                  <div className="flex items-center gap-2">
                                    <i className="ph ph-envelope-simple text-gray-400 text-sm"></i>
                                    <span className="font-semibold text-gray-600">Email:</span>
                                    <span className="text-gray-800 font-medium">{item.Email || '-'}</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <i className="ph ph-phone text-gray-400 text-sm"></i>
                                    <span className="font-semibold text-gray-600">SĐT:</span>
                                    <span className="text-gray-800 font-mono font-medium">{item.Phone || '-'}</span>
                                  </div>
                                </div>
                                <div className="flex items-start gap-2 mt-1 pt-2 border-t border-gray-100">
                                  <i className="ph ph-note text-gray-400 text-sm mt-0.5"></i>
                                  <span className="font-semibold text-gray-600 shrink-0">Ghi chú:</span>
                                  <span className="text-gray-800 italic">{item.Note || '-'}</span>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="9" className="p-10 text-center text-gray-500 bg-white">
                      <div className="flex flex-col items-center justify-center">
                        <i className="ph ph-magnifying-glass text-3xl mb-2 text-gray-300"></i>
                        <p>Không tìm thấy kết quả nào phù hợp với bộ lọc tìm kiếm cục bộ.</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          </>
        )}
        </div>

        {/* KHU VỰC THÔNG TIN LỌC VÀ ĐẾM NGƯỢC */}
        <div className="shrink-0 flex flex-col md:flex-row justify-between items-end gap-2 mt-1">
          {!loading && registrations.length > 0 && (searchTerm || currentTab !== 'all') ? (
            <div className="text-xs text-gray-600 bg-blue-50/50 py-2 px-3 rounded border border-blue-100 flex items-center gap-1.5 animate-fade-in w-full md:w-auto">
              <i className="ph ph-info text-blue-500 text-base"></i>
              Đang lọc cục bộ: Tìm thấy <b>{filteredData.length}</b> kết quả trên tổng số <b>{registrations.length}</b> lượt đăng ký.
            </div>
          ) : (
            <div></div>
          )}

          {!loading && !error && registrations.length > 0 && (
            <div className="text-[10px] text-gray-400 font-mono flex items-center gap-1 animate-fade-in shrink-0">
              {confirmModal.isOpen ? (
                 <><i className="ph ph-pause-circle text-xs"></i> Tạm dừng làm mới</>
              ) : (
                 <> Làm mới danh sách sau [{countdown}] giây.</>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}