// src/core/utils/token.util.js
const crypto = require('crypto');

/**
 * Tạo token phiên đăng nhập cho tài khoản quản trị (admin / staff)
 */
const generateAdminToken = () => {
  const random = Math.random().toString(36).substring(2, 8);
  const timestamp = Date.now();
  return `token_binh_${random}_${timestamp}`;
};

module.exports = {
  generateAdminToken
};