// src/modules/cms/auth/auth.cms.controller.js
const authCmsService = require('./auth.cms.service');
const logger = require('../../../core/utils/logger');

class AuthCmsController {
  /**
   * API: POST /api/v1/cms/auth/login
   */
  async login(req, res, next) {
    try {
      const { username, password } = req.body;
      const userAgent = req.headers['user-agent'] || 'Unknown Device';

      logger.debug(`🔍 [CMS AUTH CONTROLLER] Tiếp nhận yêu cầu đăng nhập tài khoản: [${username}]`);

      // Đẩy xuống tầng Service giải quyết nghiệp vụ kiểm tra DB
      const result = await authCmsService.login(username, password, userAgent);

      return res.json({
        status: 'success',
        error_code: null,
        message: 'Đăng nhập thành công',
        data: result
      });
    } catch (error) {
      if (error.code === 'LOGIN_FAILED') {
        logger.warn(`⚠️ [CMS AUTH CONTROLLER] Từ chối quyền truy cập: ${error.message}`);
        return res.status(401).json({
          status: 'failed',
          error_code: 'LOGIN_FAILED',
          message: error.message,
          data: null
        });
      }
      logger.error('❌ [CMS AUTH CONTROLLER] Sự cố hệ thống tầng điều khiển:', error.message);
      next(error);
    }
  }
}

module.exports = new AuthCmsController();