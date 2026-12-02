// src/modules/cms/event/invite.rules.js
// Luật xếp hàng thiệp mời (thuần, không chạm database nên thử được riêng).
// Trạng thái Invite_status: todo=Chưa gửi, queued=Chờ gửi, doing=Đang gửi, done=Đã gửi, error=Gửi lỗi, pending=Tạm giữ.
// Chỉ luồng gửi (n8n) được ghi doing/done/error; người dùng chỉ đi qua 3 thao tác dưới đây.

const INVITE_ACTIONS = {
  queue:   { from: ['todo', 'error'], to: 'queued' },  // đưa vào hàng chờ (gồm cả gửi lại sau lỗi)
  resend:  { from: ['done'],          to: 'queued' },  // đã gửi, muốn gửi lại (từng người, có xác nhận ở giao diện)
  unqueue: { from: ['queued'],        to: 'todo'   }   // bỏ khỏi hàng chờ
};

const STATUS_REASON = {
  todo: 'chưa nằm trong hàng chờ',
  queued: 'đã trong hàng chờ',
  doing: 'đang gửi',
  done: 'đã gửi (muốn gửi lại thì bấm Gửi lại)',
  error: 'gửi lỗi trước đó',
  pending: 'đang tạm giữ'
};

// Trả { ok: true } hoặc { ok: false, reason } cho một vé có trạng thái thiệp `status` và email `email`.
function classifyInvite(action, status, email) {
  const rule = INVITE_ACTIONS[action];
  if (!rule) return { ok: false, reason: 'thao tác không hợp lệ' };
  if (!rule.from.includes(status)) {
    if (action === 'resend') return { ok: false, reason: status === 'queued' || status === 'doing' ? STATUS_REASON[status] : 'chưa gửi lần nào' };
    return { ok: false, reason: STATUS_REASON[status] || `trạng thái lạ (${status})` };
  }
  if (action !== 'unqueue' && !String(email || '').trim()) return { ok: false, reason: 'thiếu email' };
  return { ok: true };
}

module.exports = { INVITE_ACTIONS, classifyInvite };
