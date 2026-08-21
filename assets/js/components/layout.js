// ===== 佈局包裝器 =====
// 將視圖內容包裝在含側邊欄與頂部列的完整頁面結構中

import * as Sidebar from './sidebar.js';
import * as Navbar from './navbar.js';

/**
 * 包裝視圖內容為完整頁面
 * @param {string} contentHtml - 視圖內容 HTML
 * @param {string} pageTitle - 頁面標題（顯示於頂部列）
 * @returns {string} 完整頁面 HTML
 */
export function wrap(contentHtml, pageTitle = '') {
  return `
    <div class="app-layout">
      ${Sidebar.render()}
      <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
      <div class="app-main">
        ${Navbar.render(pageTitle)}
        <div class="app-content">
          ${contentHtml}
        </div>
      </div>
    </div>
  `;
}

/**
 * 掛載佈局行為（側邊欄、頂部列、背景遮罩）
 */
export function mount() {
  Sidebar.mount();
  Navbar.mount();
  // 側邊欄背景遮罩點擊關閉
  const backdrop = document.getElementById('sidebar-backdrop');
  if (backdrop) {
    backdrop.addEventListener('click', () => {
      const sidebar = document.querySelector('.app-sidebar');
      sidebar?.classList.remove('open');
      backdrop.classList.remove('show');
    });
  }
}
