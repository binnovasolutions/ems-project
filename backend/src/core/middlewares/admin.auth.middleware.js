// src/core/middlewares/admin.auth.middleware.js
const supabase = require('../../database/supabaseClient');
const logger = require('../utils/logger');

/**
 * Xác thực tài khoản quản trị.
 * Kiểm tra Token trong bảng admin, gắn { id, Fullname, Role, Permissions } vào req.admin.
 * Việc chặn theo quyền do requirePerm() ở lớp route quyết định.
 */
const adminAuthMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ status: 'failed', error_code: 'TOKEN_MISSING', message: 'Không tìm thấy Token' });
    }

    const token = authHeader.replace('Bearer ', '').trim();

    const { data, error } = await supabase
      .from('admin')
      .select('id, Fullname, Role, role_info:role!admin_Role_fkey(Permissions)')
      .eq('Token', token)
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      logger.warn('⚠️ [ADMIN AUTH] Bị chặn: Token không hợp lệ hoặc hết hạn');
      return res.status(401).json({ status: 'failed', error_code: 'TOKEN_FAILED', message: 'Token hết hạn' });
    }

    // Quyền lấy từ bảng role (cột Permissions). '*' = toàn quyền.
    const { role_info, ...admin } = data;
    admin.Permissions = role_info?.Permissions || [];
    req.admin = admin;
    next();
  } catch (error) {
    logger.error('❌ [ADMIN AUTH] Lỗi Middleware:', error.message);
    return res.status(500).json({ status: 'error', message: 'Lỗi xác thực hệ thống' });
  }
};

/**
 * Chặn theo quyền: truyền 1 hoặc nhiều tên quyền, có ÍT NHẤT 1 quyền (hoặc '*') là được đi tiếp.
 * Ví dụ: requirePerm('event.edit') hoặc requirePerm('event.edit', 'media.manage').
 */
const requirePerm = (...perms) => (req, res, next) => {
  const have = req.admin?.Permissions || [];
  if (have.includes('*') || perms.some(p => have.includes(p))) return next();
  logger.error(`❌ [ADMIN AUTH] BỊ CHẶN: Tài khoản [${req.admin?.Role}] thiếu quyền [${perms.join('|')}]: ${req.originalUrl}`);
  return res.status(403).json({
    status: 'failed',
    error_code: 'FORBIDDEN',
    message: 'Tài khoản của bạn không có quyền thực hiện thao tác này.'
  });
};

module.exports = adminAuthMiddleware;
module.exports.requirePerm = requirePerm;
