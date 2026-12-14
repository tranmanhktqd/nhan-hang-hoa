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
    const cut = document.createElement('button');
    cut.textContent = p.crop ? 'Khoanh lại (đã khoanh)' : 'Khoanh vùng chữ';
    cut.disabled = busy;
    cut.onclick = () => openCrop(p);
    li.append(img, cut, del);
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
      const { data } = await worker.recognize(await prepare(p));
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

// Khoanh vùng chữ: kéo ngón tay hoặc chuột trên ảnh
const canvas = $('cropCanvas');
const ctx = canvas.getContext('2d');
let cropPhoto, picture, start, box;

async function loadImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

async function openCrop(p) {
  cropPhoto = p;
  picture = await loadImage(p.url);
  canvas.width = Math.min(1000, picture.naturalWidth);
  canvas.height = canvas.width * picture.naturalHeight / picture.naturalWidth;
  box = p.crop;
  draw();
  $('cropBox').hidden = false;
  $('cropBox').scrollIntoView();
}

function draw() {
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  if (!box) return;
  ctx.strokeStyle = '#ffd400';
  ctx.lineWidth = 6;
  ctx.strokeRect(box.x * canvas.width, box.y * canvas.height, box.w * canvas.width, box.h * canvas.height);
}

function point(e) {
  const r = canvas.getBoundingClientRect();
  const limit = v => Math.max(0, Math.min(1, v));
  return { x: limit((e.clientX - r.left) / r.width), y: limit((e.clientY - r.top) / r.height) };
}
canvas.onpointerdown = e => { start = point(e); canvas.setPointerCapture(e.pointerId); };
canvas.onpointermove = e => {
  if (!start) return;
  const p = point(e);
  box = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
  draw();
};
canvas.onpointerup = canvas.onpointercancel = () => { start = null; };

$('cropOk').onclick = () => {
  cropPhoto.crop = box && box.w > 0.05 && box.h > 0.05 ? box : null;
  $('cropBox').hidden = true;
  render();
};
$('cropAll').onclick = () => { box = null; draw(); };

// Cắt, phóng to và làm đậm chữ trước khi đọc
async function prepare(p) {
  const img = await loadImage(p.url);
  const c = p.crop || { x: 0, y: 0, w: 1, h: 1 };
  const sw = c.w * img.naturalWidth, sh = c.h * img.naturalHeight;
  const k = Math.min(3, 3000 / Math.max(sw, sh));
  const out = document.createElement('canvas');
  out.width = Math.round(sw * k);
  out.height = Math.round(sh * k);
  const g = out.getContext('2d');
  g.drawImage(img, c.x * img.naturalWidth, c.y * img.naturalHeight, sw, sh, 0, 0, out.width, out.height);
  const data = g.getImageData(0, 0, out.width, out.height);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 2] = d[i + 1]; // kênh xanh lá: làm rõ chữ đỏ, hồng, đen
  g.putImageData(data, 0, 0);
  return out;
}
