import React, { useState, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';

// CẤU HÌNH MENU CÓ PHÂN QUYỀN (RBAC) — 2 cấp: admin > staff
const MENU_CONFIG = [
  {
    type: 'group', title: 'Sự kiện', key: 'event', icon: 'ph-calendar-star',
    roles: ['admin', 'staff'],
    children: [
      { title: 'Danh sách sự kiện', path: '/event', roles: ['admin', 'staff'] },
      { title: 'Thêm sự kiện', path: '/event/add', roles: ['admin'] }
    ]
  },

  {
    type: 'group', title: 'Quản trị', key: 'adminGroup', icon: 'ph-gear',
    roles: ['admin'],
    children: [
      { title: 'Thư viện Media', path: '/admin/media', roles: ['admin'] }
    ]
  }
];

const AdminLayout = () => {
  const location = useLocation();
  const [pageTitle, setPageTitle] = useState('Danh sách sự kiện');

  const [isSidebarOpen, setIsSidebarOpen] = useState(window.innerWidth > 768);

  const [userInfo, setUserInfo] = useState(() => {
    const name = localStorage.getItem('binh_fullname') || 'Người dùng';
    const role = localStorage.getItem('binh_role')?.toLowerCase() || 'staff';
    return { name, role, avatar: name.charAt(0).toUpperCase() };
  });

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) setIsSidebarOpen(false);
      else setIsSidebarOpen(true);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!localStorage.getItem('binh_token')) {
      window.location.href = '/login';
      return;
    }

    const currentPath = location.pathname;
    let currentTitle = 'Danh sách sự kiện';

    MENU_CONFIG.forEach(item => {
      if (item.type === 'link') {
        if (item.exact ? currentPath === item.path : currentPath.startsWith(item.path)) {
          currentTitle = item.title;
        }
      } else if (item.type === 'group') {
        item.children.forEach(child => {
          if (currentPath === child.path || (currentPath.startsWith(child.path) && child.path !== '/')) {
            currentTitle = child.title;
          }
        });
      }
    });

    setPageTitle(currentTitle);
  }, [location.pathname]);

  const handleLogout = () => {
    if (window.confirm("Bạn có chắc chắn muốn đăng xuất?")) {
      localStorage.removeItem('binh_token');
      localStorage.removeItem('binh_fullname');
      localStorage.removeItem('binh_role');
      window.location.href = '/login';
    }
  };

  const visibleMenuItems = MENU_CONFIG.reduce((acc, item) => {
    if (!item.roles || !item.roles.includes(userInfo.role)) return acc;

    if (item.type === 'link') {
      acc.push(item);
    } else if (item.type === 'group') {
      const visibleChildren = item.children.filter(child =>
        !child.roles || child.roles.includes(userInfo.role)
      );

      if (visibleChildren.length > 0) {
        acc.push({ ...item, children: visibleChildren });
      }
    }
    return acc;
  }, []);

  return (
    <div className="flex h-screen bg-gray-100 font-sans overflow-hidden">

      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden transition-opacity duration-300"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <Sidebar
        menuItems={visibleMenuItems}
        userInfo={userInfo}
        onLogout={handleLogout}
        isOpen={isSidebarOpen}
        setIsOpen={setIsSidebarOpen}
      />

      <main className="flex-1 flex flex-col min-w-0 overflow-hidden transition-all duration-300">

        <header className="h-[65px] bg-[#990000] text-white flex items-center px-4 md:px-8 shadow-sm z-10 shrink-0 border-l border-white/10">
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="mr-4 p-1.5 rounded-lg hover:bg-white/15 transition flex items-center justify-center focus:outline-none"
            title="Đóng/Mở thanh công cụ"
          >
            <i className="ph ph-list text-2xl"></i>
          </button>
          <h2 className="m-0 text-lg font-medium truncate">{pageTitle}</h2>
        </header>

        <div className="flex-1 p-4 md:p-8 overflow-y-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default AdminLayout;
