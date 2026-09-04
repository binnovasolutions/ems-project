import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';

export default function Sidebar({ menuItems = [], userInfo = {}, onLogout, isOpen, setIsOpen }) {
  const location = useLocation();
  const [openGroups, setOpenGroups] = useState({});

  // Hàm checkActive chuẩn xác, chống nhận diện nhầm khi trùng tiền tố URL
  const checkActive = (itemPath, exact) => {
    if (exact) return location.pathname === itemPath;
    if (itemPath === '/') return location.pathname === '/';
    
    // Đảm bảo khớp trọn vẹn thư mục (ví dụ /member/add khớp với /member, nhưng /member-vip thì không)
    return location.pathname === itemPath || location.pathname.startsWith(itemPath + '/');
  };

  useEffect(() => {
    const newOpenGroups = { ...openGroups };
    
    menuItems.forEach(item => {
      if (item.type === 'group') {
        const isGroupActive = item.children.some(child => checkActive(child.path, false));
        if (isGroupActive) newOpenGroups[item.key] = true;
      }
    });
    setOpenGroups(newOpenGroups);
  }, [location.pathname, menuItems]);

  const toggleGroup = (key) => {
    // Nếu Sidebar đang đóng trên Desktop mà bấm vào Icon, tự động mở Sidebar ra
    if (!isOpen && window.innerWidth >= 768) {
        setIsOpen(true);
        setOpenGroups(prev => ({ ...prev, [key]: true }));
    } else {
        setOpenGroups(prev => ({ ...prev, [key]: !prev[key] }));
    }
  };

  // Nếu đang dùng điện thoại, bấm vào link xong thì tự đóng Sidebar lại cho gọn
  const handleLinkClick = () => {
    if (window.innerWidth < 768) setIsOpen(false);
  };

  return (
    <aside 
      className={`fixed md:relative z-50 h-full bg-[#1e3a8a] shrink-0 transition-all duration-300 ease-in-out shadow-2xl md:shadow-none overflow-x-hidden ${
        isOpen 
          ? 'w-[240px] translate-x-0' 
          : 'w-[240px] md:w-[80px] -translate-x-full md:translate-x-0'
      }`}
    >
      {/* Thêm CSS cho thanh cuộn màu xanh dương */}
      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background-color: #172554;
          border-radius: 9999px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background-color: #0f172a;
        }
      `}</style>

      <div className="w-full h-full flex flex-col overflow-hidden whitespace-nowrap">
        
        {/* Logo */}
        <div className={`px-6 py-5 border-b border-white/10 flex items-center shrink-0 ${isOpen ? 'justify-between' : 'justify-center md:px-0'}`}>
          <div className="flex items-center gap-3 justify-center w-full">
            <i className="ph ph-buildings text-3xl text-white"></i>
            {isOpen && <span className="text-xl font-bold text-white tracking-wide transition-opacity duration-300">EMS</span>}
          </div>
          <button className="md:hidden text-white/70 hover:text-white transition absolute right-4" onClick={() => setIsOpen(false)}>
            <i className="ph ph-x text-2xl"></i>
          </button>
        </div>

        {/* Menu Navigation */}
        <nav className="flex-1 overflow-y-auto p-4 flex flex-col gap-1 custom-scrollbar overflow-x-hidden">
          {menuItems.map((menu, index) => {
            if (menu.type === 'link') {
              const isActive = checkActive(menu.path, menu.exact);
              return (
                <Link 
                  key={index} 
                  to={menu.path} 
                  onClick={handleLinkClick}
                  title={!isOpen ? menu.title : ""}
                  className={`flex items-center px-4 py-3 rounded-lg cursor-pointer select-none transition-colors ${
                    isActive ? 'bg-white/15 text-white' : 'bg-transparent text-white/70 hover:bg-white/10 hover:text-white'
                  } ${!isOpen ? 'justify-center' : 'justify-start'}`}
                >
                  <div className={`flex items-center gap-3 ${!isOpen ? 'justify-center w-full' : ''}`}>
                    <i className={`ph ${menu.icon} text-xl ${isActive ? 'text-white' : 'text-white/70'}`}></i>
                    {isOpen && <span className={`text-[15px] font-medium ${isActive ? 'text-white' : 'text-white/70'}`}>{menu.title}</span>}
                  </div>
                </Link>
              );
            }

            const isOpenGroup = openGroups[menu.key];
            const isGroupActive = menu.children.some(child => checkActive(child.path, false));

            return (
              <div key={index} className="flex flex-col">
                <div 
                  onClick={() => toggleGroup(menu.key)}
                  title={!isOpen ? menu.title : ""}
                  className={`flex items-center justify-between px-4 py-3 rounded-lg cursor-pointer select-none transition-colors ${
                    (isOpenGroup || isGroupActive) ? 'bg-white/15 text-white' : 'bg-transparent text-white/70 hover:bg-white/10 hover:text-white'
                  } ${!isOpen ? 'justify-center' : ''}`}
                >
                  <div className={`flex items-center gap-3 ${!isOpen ? 'justify-center w-full' : ''}`}>
                    <i className={`ph ${menu.icon} text-xl ${(isOpenGroup || isGroupActive) ? 'text-white' : 'text-white/70'}`}></i>
                    {isOpen && <span className={`text-[15px] font-medium ${(isOpenGroup || isGroupActive) ? 'text-white' : 'text-white/70'}`}>{menu.title}</span>}
                  </div>
                  {isOpen && <i className={`ph ${isOpenGroup ? 'ph-caret-down' : 'ph-caret-right'} text-sm text-white/50`}></i>}
                </div>
                
                {/* Chỉ render submenu khi isOpenGroup là true VÀ Sidebar đang mở (isOpen) */}
                {isOpenGroup && isOpen && (
                  <div className="flex flex-col py-1">
                    {menu.children.map((child, childIndex) => {
                      const isChildActive = checkActive(child.path, true);
                      return (
                        <Link 
                          key={childIndex} 
                          to={child.path}
                          onClick={handleLinkClick}
                          className={`block w-full truncate py-2.5 pl-5 pr-4 text-sm rounded-md transition-colors my-[1px] ${
                            // Đổi isChildActive thành nền trắng chữ xanh dương ở đây
                            isChildActive ? 'bg-white text-[#1e3a8a] font-medium' : 'text-white/70 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          {child.title}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Thông tin tài khoản dưới cùng */}
        <div className={`p-5 border-t border-white/10 shrink-0 ${!isOpen ? 'flex flex-col items-center justify-center' : ''}`}>
          <div className={`flex items-center gap-3 mb-4 ${!isOpen ? 'justify-center' : ''}`}>
            <div className="w-9 h-9 rounded-full bg-white text-[#1e3a8a] flex items-center justify-center font-bold shrink-0 shadow-sm" title={!isOpen ? userInfo?.name : ""}>
              {userInfo?.avatar || 'G'}
            </div>
            {isOpen && (
              <div className="overflow-hidden">
                <p className="m-0 text-[14px] font-bold text-white truncate" title={userInfo?.name}>{userInfo?.name || 'Người dùng'}</p>
                <p className="m-0 text-[12px] text-white/70 truncate capitalize" title={userInfo?.role}>{userInfo?.role || 'guest'}</p>
              </div>
            )}
          </div>
          <button 
            onClick={onLogout}
            title={!isOpen ? "Đăng xuất" : ""}
            className={`w-full p-2.5 bg-white text-[#1e3a8a] rounded-lg text-sm font-bold flex items-center justify-center gap-2 hover:bg-gray-100 transition shadow-sm ${!isOpen ? 'px-0 w-9 h-9' : ''}`}
          >
            <i className="ph ph-sign-out text-base"></i> {isOpen && 'Đăng xuất'}
          </button>
        </div>

      </div>
    </aside>
  );
}