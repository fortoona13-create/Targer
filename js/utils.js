// ============================================================
// utils.js — даты и мелкие хелперы
// ============================================================

const Utils = (() => {
  function pad(n) { return String(n).padStart(2, '0'); }

  function todayKey(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

  function formatHuman(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return `${d} ${MONTHS[m - 1]} ${y}, ${WEEKDAYS[dt.getDay()]}`;
  }

  function formatShort(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    return `${pad(d)}.${pad(m)}.${y}`;
  }

  // читает File -> dataURL (base64)
  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str ?? '';
    return div.innerHTML;
  }

  return { todayKey, formatHuman, formatShort, fileToDataUrl, escapeHtml, pad };
})();
