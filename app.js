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

// Danh sách ảnh và nhận diện chữ (xử lý ngay trên thiết bị)
const $ = id => document.getElementById(id);
const photos = [];
let busy = false;

function render() {
  $('thumbs').replaceChildren(...photos.map((p, i) => {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.src = p.url;
    img.alt = 'Ảnh ' + (i + 1);
    const del = document.createElement('button');
    del.textContent = 'Xóa ảnh ' + (i + 1);
    del.disabled = busy;
    del.onclick = () => { URL.revokeObjectURL(p.url); photos.splice(i, 1); render(); };
    li.append(img, del);
    return li;
  }));
  $('count').textContent = photos.length ? 'Đã có ' + photos.length + ' ảnh.' : 'Chưa có ảnh.';
}

document.querySelectorAll('input[type=file]').forEach(input => {
  input.addEventListener('change', () => {
    for (const file of input.files) photos.push({ file, url: URL.createObjectURL(file) });
    input.value = '';
    render();
  });
});

function setBusy(value) {
  busy = value;
  $('run').disabled = value;
  document.querySelectorAll('input[type=file]').forEach(i => i.disabled = value);
  render();
}

$('run').onclick = async () => {
  const status = $('progress');
  if (!photos.length) { status.textContent = 'Chưa có ảnh. Vào mục "1. Ảnh nhãn" để thêm.'; return; }
  if (!window.Tesseract) { status.textContent = 'Chưa tải được thư viện OCR. Kiểm tra mạng rồi tải lại trang.'; return; }
  if ($('text').value.trim() && !confirm('Kết quả mới sẽ thay nội dung đang có. Tiếp tục?')) return;
  setBusy(true);
  let worker, current = 0;
  try {
    status.textContent = 'Đang tải bộ đọc tiếng Việt…';
    worker = await Tesseract.createWorker('vie', 1, {
      logger: m => {
        if (m.status === 'recognizing text')
          status.textContent = 'Đang đọc ảnh ' + current + '/' + photos.length + ': ' + Math.round(m.progress * 100) + '%';
      }
    });
    const parts = [];
    for (const p of photos) {
      current++;
      const { data } = await worker.recognize(p.file);
      parts.push('--- Ảnh ' + current + ' ---\n' + (data.text.trim() || '(Không đọc được chữ trên ảnh này)'));
      $('text').value = parts.join('\n\n');
    }
    status.textContent = 'Đã đọc xong ' + current + ' ảnh.';
  } catch (e) {
    status.textContent = 'Không nhận diện được. Kiểm tra mạng, thử ảnh JPG hoặc PNG rồi bấm lại.';
  } finally {
    if (worker) await worker.terminate();
    setBusy(false);
  }
};
