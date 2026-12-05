/**
 * Block "Header Menu" chỉ chứa dữ liệu cho header (xem blocks/header/header.js).
 * Không biến đổi DOM ở đây để header đọc được nguyên các dòng và Universal Editor
 * vẫn chọn được từng mục khi sửa trang /nav.
 */
export default function decorate(block) {
  block.dataset.role = 'header-menu';
}
