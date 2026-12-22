// Membaca durasi (detik) langsung dari isi file video, untuk menegakkan batas durasi.
// Mengembalikan null bila tidak bisa dibaca (mis. WebM rekaman browser yang tidak mencantumkan durasi).

// MP4/MOV: moov > mvhd
const readBoxes = (buffer, start, end, wanted) => {
  let offset = start;
  while (offset + 8 <= end) {
    let size = buffer.readUInt32BE(offset);
    let header = 8;
    if (size === 1 && offset + 16 <= end) {
      size = Number(buffer.readBigUInt64BE(offset + 8));
      header = 16;
    } else if (size === 0) size = end - offset;
    if (size < header) return null;
    if (buffer.toString("latin1", offset + 4, offset + 8) === wanted) {
      return [offset + header, Math.min(offset + size, end)];
    }
    offset += size;
  }
  return null;
};

const mp4Duration = (buffer) => {
  const moov = readBoxes(buffer, 0, buffer.length, "moov");
  const mvhd = moov && readBoxes(buffer, moov[0], moov[1], "mvhd");
  if (!mvhd) return null;
  const at = mvhd[0];
  const wide = buffer[at] === 1;
  if (at + (wide ? 32 : 20) > mvhd[1]) return null;
  const scale = buffer.readUInt32BE(at + (wide ? 20 : 12));
  const duration = wide ? Number(buffer.readBigUInt64BE(at + 24)) : buffer.readUInt32BE(at + 16);
  return scale ? duration / scale : null;
};

// WebM: Segment > Info > (TimecodeScale, Duration)
const readVint = (buffer, offset, keepMarker) => {
  const first = buffer[offset];
  if (!first) return null;
  const length = Math.clz32(first) - 23;
  if (offset + length > buffer.length) return null;
  let value = keepMarker ? first : first & (0xff >> length);
  for (let i = 1; i < length; i += 1) value = value * 256 + buffer[offset + i];
  const unknown = !keepMarker && value === 2 ** (7 * length) - 1;
  return { value, length, unknown };
};

const findElement = (buffer, start, end, wanted) => {
  let offset = start;
  while (offset < end) {
    const id = readVint(buffer, offset, true);
    const size = id && readVint(buffer, offset + id.length, false);
    if (!size) return null;
    const from = offset + id.length + size.length;
    const to = size.unknown ? end : Math.min(from + size.value, end);
    if (id.value === wanted) return [from, to];
    offset = to;
  }
  return null;
};

const webmDuration = (buffer) => {
  const segment = findElement(buffer, 0, buffer.length, 0x18538067);
  const info = segment && findElement(buffer, segment[0], segment[1], 0x1549a966);
  const duration = info && findElement(buffer, info[0], info[1], 0x4489);
  if (!duration) return null;
  const size = duration[1] - duration[0];
  if (size !== 4 && size !== 8) return null;
  const ticks = size === 4 ? buffer.readFloatBE(duration[0]) : buffer.readDoubleBE(duration[0]);
  const scaleAt = findElement(buffer, info[0], info[1], 0x2ad7b1);
  const scale = scaleAt ? buffer.readUIntBE(scaleAt[0], Math.min(scaleAt[1] - scaleAt[0], 6)) : 1_000_000;
  return (ticks * scale) / 1e9;
};

const readVideoDuration = (buffer, mimeType) => {
  try {
    const seconds = mimeType === "video/webm" ? webmDuration(buffer) : mp4Duration(buffer);
    return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 100) / 100 : null;
  } catch {
    return null;
  }
};

module.exports = { readVideoDuration };
