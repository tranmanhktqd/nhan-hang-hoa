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
  renderResults();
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
  $('stop').hidden = !value;
  $('cropOk').disabled = value;
  document.querySelectorAll('input[type=file]').forEach(i => i.disabled = value);
  render();
}

// ===== Xử lý ảnh (ảnh gốc luôn được giữ nguyên) =====
const MODES = { orig: 'Ảnh gốc', gray: 'Xám tăng tương phản', binary: 'Nhị phân' };

async function prepare(p, mode) {
  const img = await loadImage(p.url);
  const c = p.crop || { x: 0, y: 0, w: 1, h: 1 };
  const sw = c.w * img.naturalWidth, sh = c.h * img.naturalHeight;
  const k = Math.min(3, 2800 / Math.max(sw, sh)); // cùng hệ số cho 2 chiều nên không méo
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(sw * k));
  out.height = Math.max(1, Math.round(sh * k));
  const g = out.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, c.x * img.naturalWidth, c.y * img.naturalHeight, sw, sh, 0, 0, out.width, out.height);
  if (mode === 'orig') return out;
  const data = g.getImageData(0, 0, out.width, out.height);
  const gray = toGray(data.data);
  balance(gray, +$('contrast').value);
  const sharp = sharpen(gray, out.width, out.height, 0.5);
  const result = mode === 'binary' ? binarize(sharp, out.width, out.height) : sharp;
  const d = data.data;
  for (let i = 0; i < result.length; i++) {
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = result[i];
    d[i * 4 + 3] = 255;
  }
  g.putImageData(data, 0, 0);
  return out;
}

function toGray(d) {
  const gray = new Uint8ClampedArray(d.length / 4);
  for (let i = 0; i < gray.length; i++)
    gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return gray;
}

// Kéo giãn mức sáng (bỏ 1% hai đầu), cân bằng độ sáng rồi chỉnh tương phản
function balance(gray, contrast) {
  const hist = new Array(256).fill(0);
  for (const v of gray) hist[v]++;
  const level = q => { let sum = 0, v = 0; while (v < 255 && (sum += hist[v]) < gray.length * q) v++; return v; };
  const lo = level(0.01), range = Math.max(1, level(0.99) - lo);
  let mean = 0;
  for (const v of gray) mean += Math.max(0, Math.min(1, (v - lo) / range));
  mean = Math.max(0.05, Math.min(0.95, mean / gray.length));
  const gamma = Math.max(0.6, Math.min(1.6, Math.log(0.6) / Math.log(mean)));
  const table = Array.from({ length: 256 }, (_, v) => {
    const x = Math.pow(Math.max(0, Math.min(1, (v - lo) / range)), gamma);
    return ((x - 0.5) * contrast + 0.5) * 255;
  });
  for (let i = 0; i < gray.length; i++) gray[i] = table[gray[i]];
}

function sharpen(src, w, h, amount) {
  const out = src.slice();
  for (let y = 1; y < h - 1; y++)
    for (let x = 1, i = y * w + 1; x < w - 1; x++, i++)
      out[i] = src[i] + amount * (src[i] - (src[i - 1] + src[i + 1] + src[i - w] + src[i + w]) / 4);
  return out;
}

// Nhị phân theo vùng lân cận: chịu được ảnh sáng tối không đều
function binarize(src, w, h) {
  const W = w + 1, sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0, row = 0; x < w; x++) {
      row += src[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  const out = new Uint8ClampedArray(src.length), r = 20;
  for (let y = 0; y < h; y++) {
    const y1 = Math.max(0, y - r), y2 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - r), x2 = Math.min(w, x + r + 1);
      const mean = (sum[y2 * W + x2] - sum[y1 * W + x2] - sum[y2 * W + x1] + sum[y1 * W + x1]) / ((x2 - x1) * (y2 - y1));
      out[y * w + x] = src[y * w + x] < mean * 0.9 ? 0 : 255;
    }
  }
  return out;
}

// ===== Nhận diện nhiều phương án =====
let runId = 0, activeWorker = null; // runId đổi khi bấm Dừng

$('run').onclick = async () => {
  const status = $('progress');
  const modes = Object.keys(MODES).filter(m => $('m-' + m).checked);
  if (!photos.length) { status.textContent = 'Chưa có ảnh. Vào mục "1. Ảnh nhãn" để thêm.'; return; }
  if (!modes.length) { status.textContent = 'Hãy chọn ít nhất một phương án ảnh.'; return; }
  if (!window.Tesseract) { status.textContent = 'Chưa tải được thư viện OCR. Kiểm tra mạng rồi tải lại trang.'; return; }
  if (photos.some(p => p.text) && !confirm('Đọc lại sẽ xóa nội dung đã sửa và xác nhận. Tiếp tục?')) return;
  const id = ++runId;
  const stopped = () => id !== runId;
  setBusy(true);
  $('stop').hidden = true;
  let step = '', failed = 0;
  try {
    status.textContent = 'Đang tải bộ đọc…';
    const worker = await Tesseract.createWorker($('lang').value, 1, {
      logger: m => {
        if (m.status === 'recognizing text' && !stopped())
          status.textContent = step + ': ' + Math.round(m.progress * 100) + '%';
      }
    });
    activeWorker = worker;
    $('stop').hidden = false;
    await worker.setParameters({ tessedit_pageseg_mode: $('psm').value, preserve_interword_spaces: '1', user_defined_dpi: '300' });
    for (const [i, p] of photos.entries()) {
      if (stopped()) break;
      Object.assign(p, { results: [], text: '', confirmed: false });
      for (const mode of modes) {
        if (stopped()) break;
        step = 'Ảnh ' + (i + 1) + '/' + photos.length + ', ' + MODES[mode];
        status.textContent = 'Đang xử lý ' + step;
        await new Promise(r => setTimeout(r, 30)); // nhường cho giao diện cập nhật
        try {
          const { data } = await worker.recognize(await prepare(p, mode));
          if (stopped()) break;
          p.results.push({ mode, text: data.text.normalize('NFC').trim(), conf: Math.round(data.confidence || 0) });
        } catch (e) {
          if (!stopped()) failed++;
        }
        renderResults();
      }
    }
    if (!stopped()) status.textContent = failed ? 'Đọc xong, có ' + failed + ' lượt bị lỗi.' : 'Đã đọc xong. Hãy kiểm tra và xác nhận từng ảnh.';
  } catch (e) {
    if (!stopped()) status.textContent = 'Không nhận diện được. Kiểm tra mạng rồi bấm lại.';
  } finally {
    if (!stopped()) {
      if (activeWorker) await activeWorker.terminate();
      activeWorker = null;
      setBusy(false);
    }
  }
};

$('stop').onclick = () => {
  runId++;
  if (activeWorker) activeWorker.terminate();
  activeWorker = null;
  setBusy(false);
  $('progress').textContent = 'Đã dừng. Kết quả đã đọc được giữ lại.';
};

// ===== So sánh, xác minh =====
function el(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const words = t => t.split(/\s+/).filter(Boolean);

// Vị trí các từ của a cũng có trong b theo đúng thứ tự (chuỗi con chung dài nhất)
function common(a, b) {
  const t = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const found = new Set();
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { found.add(i); i++; j++; }
    else if (t[i + 1][j] >= t[i][j + 1]) i++;
    else j++;
  }
  return found;
}

const level = c => c >= 80 ? ['ok', 'Độ tin cậy cao'] : c >= 60 ? ['miss', 'Cần kiểm tra'] : ['check', 'Nhận diện không rõ'];

function variant(p, r, editor, onUse) {
  const others = p.results.filter(o => o !== r).map(o => common(words(r.text), words(o.text)));
  const body = el('div', { className: 'ocr-text' });
  let n = 0;
  for (const part of r.text.split(/(\s+)/)) {
    if (!part.trim()) { body.append(part); continue; }
    const same = others.every(set => set.has(n));
    body.append(same ? part : el('mark', {}, part));
    n++;
  }
  if (!r.text) body.textContent = '(Không đọc được chữ)';
  const [cls, label] = level(r.conf);
  return el('details', { open: p.results.length === 1 },
    el('summary', {}, MODES[r.mode] + ' – ', el('span', { className: cls }, label + ' (' + r.conf + '/100)')),
    body,
    el('button', { className: 'alt', disabled: busy, onclick: () => {
      if (editor.value.trim() && !confirm('Thay nội dung đang sửa bằng bản này?')) return;
      editor.value = r.text; onUse();
    } }, 'Dùng bản này để sửa'));
}

function reviewCard(p, i) {
  const view = el('canvas');
  const show = async mode => {
    const c = await prepare(p, mode);
    view.width = c.width; view.height = c.height;
    view.getContext('2d').drawImage(c, 0, 0);
  };
  const zoom = el('input', { type: 'range', min: 100, max: 400, value: 100 });
  zoom.oninput = () => view.style.width = zoom.value + '%';
  const tabs = el('div', { className: 'tabs' }, ...Object.keys(MODES).map(m =>
    el('button', { className: 'alt', onclick: () => show(m) }, MODES[m])));
  const editor = el('textarea', { rows: 12, value: p.text || '', disabled: busy });
  const state = el('p', { role: 'status' });
  const mark = () => {
    state.className = p.confirmed ? 'ok' : 'miss';
    state.textContent = p.confirmed ? 'Đã xác nhận.' : 'Chưa xác nhận.';
  };
  const changed = () => { p.text = editor.value; p.confirmed = false; mark(); updateConfirmed(); };
  editor.oninput = changed;
  const ok = el('button', { disabled: busy, onclick: () => {
    if (!editor.value.trim()) { state.textContent = 'Chưa có nội dung để xác nhận.'; return; }
    p.text = editor.value; p.confirmed = true; mark(); updateConfirmed();
  } }, 'Xác nhận kết quả ảnh ' + (i + 1));
  mark();
  show('orig');
  return el('article', {}, el('h3', {}, 'Ảnh ' + (i + 1)),
    el('div', { className: 'review' },
      el('div', {}, tabs, el('div', { className: 'zoom' }, view), el('label', {}, 'Phóng to', zoom)),
      el('div', {},
        el('p', { className: 'note' }, 'Từ tô vàng là chỗ các bản đọc không giống nhau. Giống nhau chưa chắc đã đúng.'),
        ...p.results.map(r => variant(p, r, editor, changed)),
        el('label', {}, 'Nội dung đã kiểm tra, chỉnh sửa', editor), ok, state)));
}

function renderResults() {
  $('results').replaceChildren(...photos.flatMap((p, i) => p.results ? [reviewCard(p, i)] : []));
  updateConfirmed();
}

// Chỉ nội dung đã xác nhận mới được chuyển sang bước đối chiếu
function updateConfirmed() {
  const text = photos.flatMap((p, i) => p.confirmed ? ['--- Ảnh ' + (i + 1) + ' ---\n' + p.text.trim()] : []).join('\n\n');
  $('text').value = text;
  $('matchText').value = text;
}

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
  if (cropPhoto.results && !confirm('Đổi vùng khoanh sẽ xóa kết quả đọc của ảnh này. Tiếp tục?')) return;
  Object.assign(cropPhoto, { results: null, text: '', confirmed: false });
  cropPhoto.crop = box && box.w > 0.05 && box.h > 0.05 ? box : null;
  $('cropBox').hidden = true;
  render();
};
$('cropAll').onclick = () => { box = null; draw(); };
