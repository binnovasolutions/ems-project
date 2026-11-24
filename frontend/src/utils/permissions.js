// Quyền của tài khoản đang đăng nhập (backend trả về lúc login, lưu ở localStorage).
// Chỉ để ẩn/hiện giao diện — backend mới là nơi chặn thật (requirePerm).
export const getPermissions = () => {
  try {
    return JSON.parse(localStorage.getItem('binh_perms') || '[]');
  } catch {
    return [];
  }
};

// can('event.edit') hoặc can('event.edit', 'media.manage') — có ít nhất 1 quyền là true. '*' = toàn quyền.
export const can = (...perms) => {
  const have = getPermissions();
  return have.includes('*') || perms.some(p => have.includes(p));
};
