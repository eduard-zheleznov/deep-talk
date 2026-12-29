export const intervals = [
  ['Раз в неделю', 1, 'weeks'],
  ['Раз в две недели', 2, 'weeks'],
  ['Раз в месяц', 1, 'months'],
  ['Раз в два месяца', 2, 'months'],
  ['Раз в квартал', 3, 'months'],
  ['Раз в полгода', 6, 'months'],
  ['Раз в год', 1, 'years'],
];
export const limits = { days: 3650, weeks: 520, months: 120, years: 10 };

// Compare local calendar dates, not elapsed hours across a daylight-saving change.
const day = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

export function contactStatus(lastPoint, interval, today = new Date()) {
  const start = new Date(lastPoint);
  if (!interval || !lastPoint || Number.isNaN(start.getTime())) return { color: 'neutral', due: null };
  const { unit, amount } = interval;
  const due = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12);
  if (unit === 'days' || unit === 'weeks') {
    due.setDate(due.getDate() + amount * (unit === 'weeks' ? 7 : 1));
  } else {
    due.setDate(1);
    due.setMonth(due.getMonth() + amount * (unit === 'years' ? 12 : 1));
    const lastDay = new Date(due.getFullYear(), due.getMonth() + 1, 0).getDate();
    due.setDate(Math.min(start.getDate(), lastDay));
  }
  const remaining = day(due) - day(today);
  const near = (day(due) - day(start)) * 0.2;
  const color = remaining < 0 ? 'red' : remaining <= near ? 'yellow' : 'green';
  return { color, due };
}

export async function loadAvatarPhoto(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Выберите фото до 20 МБ');
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw new Error('Выберите фотографию');
  const url = URL.createObjectURL(file);
  try {
    const photo = new Image();
    photo.src = url;
    await photo.decode();
    if (!photo.naturalWidth || !photo.naturalHeight) throw new Error();
    return photo;
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('Не удалось открыть фото. Выберите другое изображение.');
  }
}

export function avatarThumbnail(photo, area) {
  const { x, y, width, height } = area;
  if (width <= 0 || height <= 0) throw new Error('Выберите область на фото');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, 160, 160);
  context.drawImage(photo, x, y, width, height, 0, 0, 160, 160);
  const result = canvas.toDataURL('image/jpeg', 0.82);
  if (!result.startsWith('data:image/jpeg;base64,') || result.length > 65536) {
    throw new Error('Не удалось обработать фото. Выберите другое изображение.');
  }
  return result;
}
