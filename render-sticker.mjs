const size = 512;
const backgrounds = { mint: "#dcf3e5", cream: "#fff2d7", white: "#ffffff", navy: "#172745" };
const maxBackgroundLength = 350000;
const rasterURL = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+={0,2}$/i;

function asParameters(value) {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function hexColor(value, fallback) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function numberIn(value, fallback, lower, upper) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(lower, Math.min(upper, Math.round(value))) : fallback;
}

export function stickerSettings(value, style = "") {
  const options = asParameters(value);
  const isFrame = options.layout === "frame";
  const preset = Object.hasOwn(backgrounds, options.background) ? backgrounds[options.background] : backgrounds.mint;
  const background = hexColor(options.background, preset);
  const [red, green, blue] = background.slice(1).match(/../g).map(channel => parseInt(channel, 16));
  const dark = red * 0.299 + green * 0.587 + blue * 0.114 < 138;
  const caption = typeof options.caption === "string" ? [...options.caption.trim()].slice(0, 28).join("") : "";
  const image = typeof options.backgroundImage === "string" ? options.backgroundImage.trim() : "";
  const backgroundMode = ["color", "library", "upload"].includes(options.backgroundMode)
    ? options.backgroundMode : !image ? "color" : /^data:/i.test(image) ? "upload" : "library";
  return {
    ...options, caption, background, backgroundMode,
    backgroundImage: backgroundMode === "color" ? "" : image,
    backgroundAssetId: backgroundMode === "library" ? (options.backgroundAssetId ?? "") : "",
    backgroundName: backgroundMode !== "color" && typeof options.backgroundName === "string"
      ? [...options.backgroundName.trim()].slice(0, 160).join("") : "",
    subjectScale: numberIn(options.subjectScale, 100, 30, 175),
    subjectX: numberIn(options.subjectX, 50, 0, 100),
    subjectY: numberIn(options.subjectY, isFrame ? 50 : caption ? 66 : 54, 0, 100),
    overlay: numberIn(options.overlay, 0, 0, 80),
    cutout: options.cutout === true,
    textColor: hexColor(options.textColor, isFrame ? "#ffffff" : dark ? "#fff4d7" : "#224836"),
    captionSize: numberIn(options.captionSize, isFrame ? 30 : 78, 24, 108),
    ...(isFrame ? { captionY: numberIn(options.captionY, 90, 6, 94) } : {}),
    outline: numberIn(options.outline, isFrame ? 0 : 4, 0, 12),
    layout: isFrame ? "frame" : options.layout === "line" || (options.layout !== "sticker" && String(style ?? "").includes("线稿")) ? "line" : "sticker",
  };
}

function canvas(width = size, height = size) {
  const result = document.createElement("canvas");
  result.width = width;
  result.height = height;
  return result;
}

async function loadImage(source, description = "素材") {
  const image = new Image();
  let url;
  try { url = new URL(source, location.href); } catch { throw new Error(description + "图片地址有误"); }
  if (["http:", "https:"].includes(url.protocol) && url.origin !== location.origin) image.crossOrigin = "anonymous";
  image.src = url.href;
  try {
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error();
  } catch {
    throw new Error("无法读取" + description + "图片，请换一张可打开的图片");
  }
  return image;
}

function checkDimensions(width, height) {
  if (!width || !height || Math.max(width, height) > 8192 || width * height > 24000000) {
    throw new Error("背景图最长边不能超过 8192 像素，总像素不能超过 2400 万");
  }
}

function inspectRaster(buffer, mime) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const field = (offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  const invalid = new Error("请选择有效的 JPG、PNG 或 WebP 静态图片");
  if (bytes.length < 24) throw invalid;
  if (mime === "image/png" && view.getUint32(0) === 0x89504e47 &&
      view.getUint32(4) === 0x0d0a1a0a && field(12) === "IHDR") {
    checkDimensions(view.getUint32(16), view.getUint32(20));
    for (let i = 8; i + 12 <= bytes.length; i += view.getUint32(i) + 12) {
      const type = field(i + 4);
      if (type === "acTL") throw invalid;
      if (type === "IDAT") return;
    }
  }
  if (mime === "image/jpeg" && view.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 <= bytes.length && bytes[i] === 0xff) {
      while (bytes[i] === 0xff) i++;
      const marker = bytes[i++];
      if (i + 7 > bytes.length || marker === 0xda || marker === 0xd9) break;
      const length = view.getUint16(i);
      if (length < 2 || i + length > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8) {
        return checkDimensions(view.getUint16(i + 5), view.getUint16(i + 3));
      }
      i += length;
    }
  }
  if (mime === "image/webp" && bytes.length >= 30 && field(0) === "RIFF" && field(8) === "WEBP") {
    const type = field(12);
    if (type === "VP8X" && !(bytes[20] & 2)) {
      const uint24 = (n) => bytes[n] | (bytes[n + 1] << 8) | (bytes[n + 2] << 16);
      return checkDimensions(uint24(24) + 1, uint24(27) + 1);
    }
    if (type === "VP8 " && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a) {
      return checkDimensions(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
    }
    if (type === "VP8L" && bytes[20] === 0x2f) {
      const bits = view.getUint32(21, true);
      return checkDimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
  }
  throw invalid;
}

function downsample(image, limit) {
  const ratio = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
  const result = canvas(Math.max(1, Math.round(image.naturalWidth * ratio)),
    Math.max(1, Math.round(image.naturalHeight * ratio)));
  const context = result.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, result.width, result.height);
  return result;
}

export async function prepareBackground(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size) {
    throw new Error("请选择 JPG、PNG 或 WebP 静态图片");
  }
  if (file.size > 12 * 1024 * 1024) throw new Error("背景图片不能超过 12 MB");
  inspectRaster(await file.arrayBuffer(), file.type);
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url, "背景");
    checkDimensions(image.naturalWidth, image.naturalHeight);
    for (const limit of [1200, 960, 768, 576, 384, 240]) {
      const result = downsample(image, limit);
      for (const quality of [0.9, 0.8, 0.68]) {
        const value = result.toDataURL("image/webp", quality);
        if (value.length <= maxBackgroundLength && rasterURL.test(value)) return value;
        if (!value.startsWith("data:image/webp")) break;
      }
    }
    throw new Error("背景图片压缩失败，请尝试较小的图片");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function backgroundSource(settings) {
  const source = settings.backgroundImage;
  if (!source) throw new Error(settings.backgroundMode === "upload" ? "请上传背景图" : "请选择图库背景");
  if (source.length <= maxBackgroundLength && rasterURL.test(source)) {
    const binary = atob(source.slice(source.indexOf(",") + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    inspectRaster(bytes.buffer, source.slice(5, source.indexOf(";")).toLowerCase());
    return source;
  }
  if (settings.backgroundMode === "library" && source.length < 4096) {
    let url;
    try { url = new URL(source, location.href); } catch { throw new Error("图库背景地址有误"); }
    if (["http:", "https:"].includes(url.protocol) && url.origin === location.origin) return url.href;
  }
  throw new Error("背景图不可用，请重新选择图库图片或上传本地图片");
}

function accent(context, x, y, radius) {
  context.beginPath();
  context.moveTo(x, y - radius);
  context.quadraticCurveTo(x + 2, y - 2, x + radius, y);
  context.quadraticCurveTo(x + 2, y + 2, x, y + radius);
  context.quadraticCurveTo(x - 2, y + 2, x - radius, y);
  context.quadraticCurveTo(x - 2, y - 2, x, y - radius);
  context.fill();
}

function drawBackground(context, photo, settings) {
  context.fillStyle = settings.background;
  context.fillRect(0, 0, size, size);
  if (photo) {
    const edge = Math.min(photo.naturalWidth, photo.naturalHeight);
    context.imageSmoothingQuality = "high";
    context.drawImage(photo, (photo.naturalWidth - edge) / 2, (photo.naturalHeight - edge) / 2,
      edge, edge, 0, 0, size, size);
    context.globalAlpha = settings.overlay / 100;
    context.fillRect(0, 0, size, size);
    context.globalAlpha = 1;
    return;
  }
  context.globalAlpha = 0.12;
  context.fillStyle = settings.textColor;
  context.beginPath();
  context.arc(256, settings.caption ? 344 : 278, 164, 0, Math.PI * 2);
  context.fill();
  context.globalAlpha = 1;
  accent(context, 72, 228, 13);
  accent(context, 435, 190, 10);
}

function cutoutSubject(image) {
  const layer = downsample(image, 1024);
  const { width: w, height: h } = layer;
  if (w < 8 || h < 8) return image;
  const ctx = layer.getContext("2d");
  const pixels = ctx.getImageData(0, 0, w, h);
  const rgba = pixels.data;
  const edges = [];
  for (let x = 0; x < w; x++) edges.push(x, w * (h - 1) + x);
  for (let y = 1; y < h - 1; y++) edges.push(y * w, y * w + w - 1);
  const solid = edges.filter(i => rgba[i * 4 + 3] >= 248);
  if (solid.length < edges.length * 0.95) return image;
  const [r, g, b] = [0, 1, 2].map(channel => {
    const values = solid.map(i => rgba[i * 4 + channel]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
  const distance = (i) => Math.max(Math.abs(rgba[i * 4] - r), Math.abs(rgba[i * 4 + 1] - g),
    Math.abs(rgba[i * 4 + 2] - b));
  const neutralPaper = Math.min(r,g,b) >= 238 && Math.max(r,g,b)-Math.min(r,g,b) < 12;
  const edgeFill = solid.filter(i => distance(i) <= 12).length / edges.length;
  if (edgeFill < (neutralPaper ? 0.63 : 0.72)) return image;
  function isPaperShadow(i) {
    if (!neutralPaper || edgeFill >= 0.72) return false;
    const offset=i*4, red=rgba[offset], green=rgba[offset+1], blue=rgba[offset+2];
    const low = Math.min(red,green,blue);
    return low >= 186 && Math.max(red,green,blue)-low <= 19;
  }
  const count = w * h;
  const visited = new Uint8Array(count);
  const queue = new Uint32Array(count);
  let end = 0;
  function visit(i) {
    if (visited[i]) return;
    visited[i] = 1;
    if (rgba[i * 4 + 3] >= 248 && (distance(i) <= 28 || isPaperShadow(i))) queue[end++] = i;
  }
  edges.forEach(visit);
  for (let n = 0; n < end; n++) {
    const i = queue[n];
    if (i % w > 0) visit(i - 1);
    if (i % w < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < count - w) visit(i + w);
  }
  if (end < count * 0.02 || end > count * 0.97) return image;
  for (let n = 0; n < end; n++) {
    const i = queue[n];
    rgba[i * 4 + 3] *= isPaperShadow(i) ? 0 : Math.max(0, (distance(i) - 14) / 14);
  }
  ctx.putImageData(pixels, 0, 0);
  return layer;
}

function drawSubject(output, image, settings) {
  const layer = canvas();
  const context = layer.getContext("2d");
  const scale = Math.min(350 / image.naturalWidth, (settings.caption ? 335 : 380) / image.naturalHeight)
    * settings.subjectScale / 100;
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const x = size * settings.subjectX / 100 - width / 2;
  const y = size * settings.subjectY / 100 - height / 2;
  if (settings.layout === "line") context.filter = "grayscale(100%) contrast(155%)";
  context.imageSmoothingQuality = "high";
  context.drawImage(settings.cutout ? cutoutSubject(image) : image, x, y, width, height);
  if (settings.outline > 0) {
    const silhouette = canvas();
    const mask = silhouette.getContext("2d");
    mask.drawImage(layer, 0, 0);
    mask.globalCompositeOperation = "source-in";
    mask.fillStyle = settings.layout === "line" ? settings.textColor : "#fff";
    mask.fillRect(0, 0, size, size);
    for (let side = 0; side < 12; side++) {
      const angle = side * Math.PI / 6;
      output.drawImage(silhouette, Math.cos(angle) * settings.outline, Math.sin(angle) * settings.outline);
    }
  }
  output.drawImage(layer, 0, 0);
}

function drawFrameCaption(ctx, width, height, settings) {
  if (!settings.caption) return;
  const limit = width * 0.91;
  let fontSize = settings.captionSize * Math.min(width, height) / size;
  const font = () => { ctx.font = 'bold ' + fontSize + 'px "Microsoft YaHei", "PingFang SC", sans-serif'; };
  font();
  const lines = [settings.caption];
  if (ctx.measureText(settings.caption).width > limit) {
    const chars = [...settings.caption];
    const split = Math.ceil(chars.length / 2);
    if (split < chars.length) lines.splice(0, 1, chars.slice(0, split).join(""), chars.slice(split).join(""));
    const longest = Math.max(...lines.map(text => ctx.measureText(text).width));
    if (longest > limit) { fontSize *= limit / longest; font(); }
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.fillStyle = settings.textColor;
  const [r,g,b] = settings.textColor.slice(1).match(/../g).map(c => parseInt(c, 16));
  ctx.strokeStyle = r * 0.299 + g * 0.587 + b * 0.114 < 128 ? "#fff9ec" : "#121728";
  ctx.lineWidth = Math.max(1, fontSize * (0.10 + settings.outline / 80));
  const gap = fontSize * 1.2;
  const top = Math.max(fontSize * 0.72, Math.min(
    height * settings.captionY / 100 - gap * (lines.length - 1) / 2,
    height - fontSize * 0.72 - gap * (lines.length - 1)
  ));
  lines.forEach((text, i) => {
    ctx.strokeText(text, width / 2, top + gap * i, limit);
    ctx.fillText(text, width / 2, top + gap * i, limit);
  });
}

function renderFrame(source, image, photo, settings) {
  if (!settings.caption && !settings.cutout && settings.subjectScale === 100 &&
      settings.subjectX === 50 && settings.subjectY === 50 && !photo &&
      (/^\/materials\//i.test(source) || rasterURL.test(source))) return source;
  const ratio = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * ratio));
  const height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const output = canvas(width, height);
  const ctx = output.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = settings.background;
  if (photo) {
    const zoom = Math.max(width / photo.naturalWidth, height / photo.naturalHeight);
    const w = photo.naturalWidth * zoom, h = photo.naturalHeight * zoom;
    ctx.drawImage(photo, (width - w) / 2, (height - h) / 2, w, h);
    ctx.globalAlpha = settings.overlay / 100;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  } else if (settings.cutout || settings.subjectScale !== 100 || settings.subjectX !== 50 || settings.subjectY !== 50) {
    ctx.fillRect(0, 0, width, height);
  }
  const w = width * settings.subjectScale / 100, h = height * settings.subjectScale / 100;
  ctx.drawImage(settings.cutout ? cutoutSubject(image) : image,
    width * settings.subjectX / 100 - w / 2, height * settings.subjectY / 100 - h / 2, w, h);
  drawFrameCaption(ctx, width, height, settings);
  try {
    for (const quality of [0.94, 0.88, 0.78, 0.66]) {
      const encoded = output.toDataURL("image/webp", quality);
      if (encoded.startsWith("data:image/") && encoded.length < 1500000) return encoded;
    }
    return downsampleCanvas(output, 1024);
  } catch {
    throw new Error("无法导出原比例图片，请检查素材是否可用");
  }
}

function downsampleCanvas(input, limit) {
  const ratio = Math.min(1, limit / Math.max(input.width, input.height));
  const target = canvas(Math.max(1, Math.round(input.width * ratio)), Math.max(1, Math.round(input.height * ratio)));
  const ctx = target.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(input, 0, 0, target.width, target.height);
  const encoded = target.toDataURL("image/webp", 0.84);
  if (!encoded.startsWith("data:image/")) throw new Error();
  return encoded;
}

export async function renderSticker(source, settings) {
  settings = stickerSettings(settings);
  const photoSource = settings.backgroundMode === "color" ? null : backgroundSource(settings);
  const [image, photo] = await Promise.all([
    loadImage(source),
    photoSource ? loadImage(photoSource, "背景") : null,
  ]);
  if (settings.layout === "frame") return renderFrame(source, image, photo, settings);
  const result = canvas();
  const context = result.getContext("2d", { alpha: false });
  drawBackground(context, photo, settings);
  drawSubject(context, image, settings);
  if (settings.caption) {
    context.font = `bold ${settings.captionSize}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = settings.textColor;
    if (photo) {
      const [r, g, b] = settings.textColor.slice(1).match(/../g).map(c => parseInt(c, 16));
      context.strokeStyle = r * 0.299 + g * 0.587 + b * 0.114 < 128 ? "#fff9e9" : "#14233d";
      context.lineJoin = "round";
      context.lineWidth = Math.max(4, Math.round(settings.captionSize * 0.12));
      context.strokeText(settings.caption, size / 2, 98, size - 64);
    }
    context.fillText(settings.caption, size / 2, 98, size - 64);
  }
  try {
    const imagePath = result.toDataURL("image/webp", 0.88);
    if (!imagePath.startsWith("data:image/")) throw new Error();
    return imagePath;
  } catch {
    throw new Error("无法导出这张素材，请换一张本机图片");
  }
}
