// Danh sách link thiệp mời của một vé: mỗi link là một nút bấm mở cửa sổ mới, kèm icon chép link bên cạnh.
// onCopy(link, ok) do trang truyền vào để hiện thông báo ("Đã chép Thiệp ảnh").
import React from 'react';
import { copyText } from '../utils/inviteLinks';

export default function InviteLinkList({ links, onCopy, className = '' }) {
  const doCopy = async (l) => onCopy?.(l, await copyText(l.url));
  return (
    <div className={`flex flex-wrap gap-2 items-center ${className}`}>
      {links.map((l, i) => (
        <span key={i} className="inline-flex items-stretch rounded-lg border border-blue-200 bg-white overflow-hidden text-xs font-semibold">
          <a
            href={l.url} target="_blank" rel="noopener noreferrer"
            className="px-2.5 py-2 md:py-1.5 text-blue-700 hover:bg-blue-50 flex items-center gap-1 whitespace-nowrap"
            title={`Mở ${l.label} ở cửa sổ mới`}
          >
            {l.label} <i className="ph ph-arrow-square-out"></i>
          </a>
          <button
            type="button" onClick={() => doCopy(l)}
            className="px-2.5 md:px-2 border-l border-blue-200 text-gray-500 hover:bg-gray-50 active:bg-gray-100 cursor-pointer"
            title={`Chép link ${l.label}`} aria-label={`Chép link ${l.label}`}
          >
            <i className="ph ph-copy"></i>
          </button>
        </span>
      ))}
    </div>
  );
}
