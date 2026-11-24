// src/modules/cms/auth/auth.cms.service.js
const supabase = require('../../../database/supabaseClient');
const logger = require('../../../core/utils/logger');
const { generateAdminToken } = require('../../../core/utils/token.util');

class AuthCmsService {
  /**
   * Xử lý so khớp mật khẩu và khởi tạo phiên làm việc mới cho tài khoản quản trị
   */
  async login(username, password, userAgent) {
    try {
      // 1. Kiểm tra tài khoản đối chiếu thẳng với database
      const { data: user, error: userError } = await supabase
        .from('admin')
        .select('*')
        .eq('Username', username)
        .eq('Password', password)
        .limit(1)
        .maybeSingle();

      if (userError || !user) {
        const err = new Error('Tài khoản hoặc mật khẩu hệ thống không chính xác');
        err.code = 'LOGIN_FAILED';
        throw err;
      }

      // 2. Khởi tạo mã Token mới
      const token = generateAdminToken();

      // 3. Cập nhật dấu vết phiên làm việc (Session) và thiết bị truy cập vào DB
      const { error: updateError } = await supabase
        .from('admin')
        .update({ Token: token, Device_infor: userAgent })
        .eq('id', user.id);

      if (updateError) throw updateError;

      logger.info(`✅ [ADMIN AUTH SERVICE] Đồng bộ Session thành công cho tài khoản: [${user.Fullname}]`);

      // 4. Lấy danh sách quyền của vai trò (bảng role) để frontend ẩn/hiện chức năng
      const { data: roleRow } = await supabase
        .from('role')
        .select('Permissions')
        .eq('Role_id', user.Role)
        .maybeSingle();

      return {
        token,
        permissions: roleRow?.Permissions || [],
        fullname: user.Fullname,
        role: user.Role || null
      };
    } catch (error) {
      if (error.code === 'LOGIN_FAILED') throw error;
      logger.error('❌ [ADMIN AUTH SERVICE] Gặp sự cố ngoại lệ truy vấn DB:', error.message);
      throw new Error('Xử lý thông tin đăng nhập hệ thống thất bại');
    }
  }
}

module.exports = new AuthCmsService();
