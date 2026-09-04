// src/core/middlewares/admin.auth.middleware.js
const supabase = require('../../database/supabaseClient');
const logger = require('../utils/logger');

/**
 * Xác thực tài khoản quản trị.
 * Chỉ kiểm tra Token có tồn tại trong bảng binh_admin, lấy Role từ DB gắn vào req.admin.
 * Việc chặn theo role (admin / staff) do lớp route / frontend quyết định.
 */
const adminAuthMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ status: 'failed', error_code: 'TOKEN_MISSING', message: 'Không tìm thấy Token' });
    }

    const token = authHeader.replace('Bearer ', '').trim();

    const { data, error } = await supabase
      .from('binh_admin')
      .select('id, Fullname, Role')
      .eq('Token', token)
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      logger.warn('⚠️ [ADMIN AUTH] Bị chặn: Token không hợp lệ hoặc hết hạn');
      return res.status(401).json({ status: 'failed', error_code: 'TOKEN_FAILED', message: 'Token hết hạn' });
    }

    req.admin = data;
    next();
  } catch (error) {
    logger.error('❌ [ADMIN AUTH] Lỗi Middleware:', error.message);
    return res.status(500).json({ status: 'error', message: 'Lỗi xác thực hệ thống' });
  }
};

/**
 * Chặn các thao tác ghi/sửa: chỉ role 'admin' được đi tiếp, 'staff' bị từ chối.
 */
const requireAdmin = (req, res, next) => {
  if (req.admin && req.admin.Role === 'admin') return next();
  logger.error(`❌ [ADMIN AUTH] BỊ CHẶN: Tài khoản [${req.admin?.Role}] cố gọi API ghi/sửa: ${req.originalUrl}`);
  return res.status(403).json({
    status: 'error',
    error_code: 'FORBIDDEN_STAFF',
    message: 'Tài khoản của bạn chỉ có quyền check-in, không thể thực hiện thao tác này.'
  });
};

module.exports = adminAuthMiddleware;
module.exports.requireAdmin = requireAdmin;
