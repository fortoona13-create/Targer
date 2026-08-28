// ============================================================
// F👁️toona — визуальный шифр (модуль)
// ------------------------------------------------------------
// Чистые, не зависящие от DOM-состояния функции для шифрования и
// расшифровки изображений «на лету». Ключ — пароль пользователя.
// Алгоритм: SHA-256(password) -> seed -> Fisher-Yates перестановка
// квадратов сетки N×rows (N = длина пароля) + поворот каждого
// квадрата + XOR цветовой маской. Всё обратимо ровно тем же
// паролем, ничего не хранится в открытом виде.
// ============================================================

const Ftoona = (() => {

  // ---------- базовые примитивы ----------

  async function sha256Hex(str) {
    const enc = new TextEncoder().encode(str);
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function hexToBytes(hex) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
    return bytes;
  }

  // Детерминированный PRNG (mulberry32)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seededShuffle(n, rng) {
    const arr = Array.from({ length: n }, (_, i) => i);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // Полный детерминированный профиль перемешивания из пароля
  async function deriveScramble(password, totalSquares) {
    const hash = await sha256Hex(password);
    const bytes = hexToBytes(hash);
    let asciiSum = 0;
    for (let i = 0; i < password.length; i++) {
      asciiSum = (asciiSum + password.charCodeAt(i) * (i + 1)) >>> 0;
    }
    const seed = (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) ^ asciiSum;
    const rng = mulberry32(seed);

    const permutation = seededShuffle(totalSquares, rng);
    const rotations = [];
    const colors = [];
    const inverts = [];
    for (let i = 0; i < totalSquares; i++) {
      const b1 = bytes[i % bytes.length];
      const b2 = bytes[(i * 3 + 7) % bytes.length];
      const b3 = bytes[(i * 5 + 13) % bytes.length];
      const charCode = password.charCodeAt(i % password.length);
      rotations.push(((b1 ^ charCode) % 4) * 90);
      colors.push({ r: b1 ^ charCode, g: b2 ^ charCode, b: b3 ^ charCode });
      inverts.push(((b1 + charCode) % 2) === 0);
    }
    return { hash, permutation, rotations, colors, inverts };
  }

  // Сетка: ширина колонки = width / N, квадрат w×w
  function buildGrid(width, height, N) {
    const colWidth = width / N;
    const rows = Math.max(1, Math.ceil(height / colWidth));
    const squares = [];
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < N; c++) {
        const srcX = c * colWidth;
        const srcY = r * colWidth;
        const srcW = Math.min(colWidth, width - srcX);
        const srcH = Math.min(colWidth, height - srcY);
        squares.push({ index: idx++, col: c, row: r, srcX, srcY, srcW, srcH, size: colWidth });
      }
    }
    return { N, colWidth, rows, squares, total: squares.length };
  }

  function slotPosition(slotIndex, gridObj) {
    const col = slotIndex % gridObj.N;
    const row = Math.floor(slotIndex / gridObj.N);
    return { x: col * gridObj.colWidth, y: row * gridObj.colWidth };
  }

  function xorPixels(imgData, r, g, b) {
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] ^= r; d[i + 1] ^= g; d[i + 2] ^= b;
    }
    return imgData;
  }

  // ---------- вспомогательное: работа с картинками ----------

  function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = dataUrl;
    });
  }

  // Уменьшает изображение перед шифрованием (экономия места в IndexedDB)
  function drawScaled(img, maxDim = 900) {
    let { naturalWidth: w, naturalHeight: h } = img;
    if (Math.max(w, h) > maxDim) {
      const scale = maxDim / Math.max(w, h);
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  }

  function cropCanvas(srcCanvas, sx, sy, sw, sh) {
    const c = document.createElement('canvas');
    c.width = sw; c.height = sh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return c;
  }

  // ---------- публичный API: шифрование / расшифровка фото ----------

  // Принимает dataURL (любой формат), пароль. Возвращает dataURL PNG
  // зашифрованного изображения. N (размер сетки) = длина пароля.
  async function encryptImage(dataUrl, password) {
    if (!password || password.length < 2) {
      throw new Error('Пароль должен содержать минимум 2 символа');
    }
    const img = await loadImage(dataUrl);
    const srcCanvas = drawScaled(img);
    const width = srcCanvas.width, height = srcCanvas.height;
    const N = password.length;
    const grid = buildGrid(width, height, N);
    const scramble = await deriveScramble(password, grid.total);

    const out = document.createElement('canvas');
    out.width = width; out.height = height;
    const octx = out.getContext('2d');

    for (let i = 0; i < grid.total; i++) {
      const sq = grid.squares[i];
      const targetSlot = scramble.permutation[i];
      const pos = slotPosition(targetSlot, grid);
      const w = sq.srcW, h = sq.srcH;

      let piece = cropCanvas(srcCanvas, sq.srcX, sq.srcY, w, h);
      if (scramble.inverts[i]) {
        const pctx = piece.getContext('2d', { willReadFrequently: true });
        const data = pctx.getImageData(0, 0, w, h);
        xorPixels(data, scramble.colors[i].r, scramble.colors[i].g, scramble.colors[i].b);
        pctx.putImageData(data, 0, 0);
      }

      octx.save();
      octx.translate(pos.x + w / 2, pos.y + h / 2);
      octx.rotate((scramble.rotations[i] * Math.PI) / 180);
      octx.drawImage(piece, -w / 2, -h / 2, w, h);
      octx.restore();
    }

    return out.toDataURL('image/png');
  }

  // Принимает dataURL зашифрованного PNG + пароль. Если пароль верный —
  // вернёт исходное изображение. Если неверный — визуальный шум
  // (это ожидаемое поведение шифра, не ошибка).
  async function decryptImage(dataUrl, password) {
    if (!password || password.length < 2) {
      throw new Error('Пароль должен содержать минимум 2 символа');
    }
    const img = await loadImage(dataUrl);
    // При расшифровке НЕ уменьшаем повторно — изображение уже в
    // финальном сохранённом размере.
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);

    const width = canvas.width, height = canvas.height;
    const N = password.length;
    const grid = buildGrid(width, height, N);
    const scramble = await deriveScramble(password, grid.total);

    const out = document.createElement('canvas');
    out.width = width; out.height = height;
    const octx = out.getContext('2d');

    for (let i = 0; i < grid.total; i++) {
      const sq = grid.squares[i];
      const slot = scramble.permutation[i];
      const slotPos = slotPosition(slot, grid);
      const w = sq.srcW, h = sq.srcH;

      let piece = cropCanvas(canvas, slotPos.x, slotPos.y, w, h);
      if (scramble.inverts[i]) {
        const pctx = piece.getContext('2d', { willReadFrequently: true });
        const data = pctx.getImageData(0, 0, w, h);
        xorPixels(data, scramble.colors[i].r, scramble.colors[i].g, scramble.colors[i].b);
        pctx.putImageData(data, 0, 0);
      }

      octx.save();
      octx.translate(sq.srcX + w / 2, sq.srcY + h / 2);
      octx.rotate((-scramble.rotations[i] * Math.PI) / 180);
      octx.drawImage(piece, -w / 2, -h / 2, w, h);
      octx.restore();
    }

    return out.toDataURL('image/png');
  }

  return { encryptImage, decryptImage, sha256Hex, deriveScramble, buildGrid, xorPixels, slotPosition };
})();
