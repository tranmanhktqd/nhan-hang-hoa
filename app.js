// Chuyển trang theo mục đang chọn trên thanh điều hướng
function showPage() {
  const id = location.hash.slice(1);
  const page = document.getElementById(id);
  const current = page && page.tagName === 'SECTION' ? id : 'trang-chu';
  document.querySelectorAll('section').forEach(s => s.classList.toggle('active', s.id === current));
  document.querySelectorAll('nav a').forEach(a => {
    if (a.hash === '#' + current) {
      a.setAttribute('aria-current', 'page');
      a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else a.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', showPage);
showPage();

// Xem trước ảnh ngay trên thiết bị
const preview = document.getElementById('preview');
document.querySelectorAll('input[type=file]').forEach(input => {
  input.addEventListener('change', () => {
    const file = input.files[0];
    if (!file) return;
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.src = URL.createObjectURL(file);
    preview.hidden = false;
  });
});
