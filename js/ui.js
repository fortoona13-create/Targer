// ============================================================
// ui.js — рендеринг дашборда, истории и модалки дня
// Ничего не знает про IndexedDB/шифрование напрямую — получает
// уже готовые данные и колбэки от app.js (контроллера).
// ============================================================

const UI = (() => {
  const CATEGORIES = [
    { key: 'sport', emoji: '🏋️', label: 'Спорт' },
    { key: 'work', emoji: '💼', label: 'Работа' },
    { key: 'development', emoji: '📚', label: 'Развитие' },
  ];

  const STATUS_LABEL = { done: 'выполнено', replaced: 'заменено', failed: 'не выполнено' };

  function pill(status) {
    if (!status) return '';
    return `<span class="status-pill ${status}">${STATUS_LABEL[status]}</span>`;
  }

  // ---------- дашборд: категории ----------

  function categoryCardHtml(cat, entry, openForm) {
    const hasPhoto = !!entry.photo;
    let body = '';
    if (entry.status) {
      body += `<div class="cat-body">`;
      if (entry.note) body += `<div class="note-text">${Utils.escapeHtml(entry.note)}</div>`;
      if (hasPhoto) {
        body += `<div class="photo-frame" data-photo-slot="${cat.key}">
          <span class="frame-tag">F👁️TOONA</span>
          <img alt="доказательство" data-role="photo-img" src="">
        </div>`;
      }
      body += `</div>`;
    }

    let form = '';
    if (openForm === 'replace') {
      form = `
        <div class="inline-form" data-form="replace" data-cat="${cat.key}">
          <label style="font-size:10.5px;color:var(--text-dim);letter-spacing:1px;">ЧЕМ ЗАМЕНИЛ?</label>
          <textarea data-role="replace-note" placeholder="Опишите, чем заменили задачу…"></textarea>
          <div class="file-row">
            <button type="button" class="file-btn" data-role="attach-photo" data-cat="${cat.key}" data-mode="replace">📎 прикрепить фото-доказательство</button>
            <span class="file-name" data-role="file-name"></span>
          </div>
          <div class="form-submit-row">
            <button class="mini-btn mb-done" data-role="submit-replace" data-cat="${cat.key}">Сохранить</button>
            <button class="mini-btn" data-role="cancel-form" data-cat="${cat.key}">Отмена</button>
          </div>
        </div>`;
    } else if (openForm === 'fail') {
      form = `
        <div class="inline-form" data-form="fail" data-cat="${cat.key}">
          <label style="font-size:10.5px;color:var(--text-dim);letter-spacing:1px;">ПРИЧИНА</label>
          <textarea data-role="fail-note" placeholder="Почему не выполнено?"></textarea>
          <div class="form-submit-row">
            <button class="mini-btn mb-fail" data-role="submit-fail" data-cat="${cat.key}">Сохранить</button>
            <button class="mini-btn" data-role="cancel-form" data-cat="${cat.key}">Отмена</button>
          </div>
        </div>`;
    }

    return `
      <div class="cat-card" data-cat-card="${cat.key}">
        <div class="cat-head">
          <div class="cat-name"><span class="emoji">${cat.emoji}</span>${cat.label}</div>
          ${pill(entry.status)}
        </div>
        <div class="cat-actions">
          <button class="mini-btn mb-done" data-role="action-done" data-cat="${cat.key}">✅ Выполнено</button>
          <button class="mini-btn mb-replace" data-role="action-replace" data-cat="${cat.key}">🔁 Заменить</button>
          <button class="mini-btn mb-fail" data-role="action-fail" data-cat="${cat.key}">✖ Не выполнено</button>
        </div>
        ${form}
        ${body}
      </div>`;
  }

  function renderCategories(root, dayRecord, openForms) {
    root.innerHTML = CATEGORIES.map(cat =>
      categoryCardHtml(cat, dayRecord.categories[cat.key], openForms[cat.key])
    ).join('');
  }

  function renderAbstinence(root, dayRecord, failFormOpen) {
    const a = dayRecord.abstinence;
    let statusHtml = '';
    if (a.status === 'success') {
      statusHtml = `<div class="abst-status success-text">✔ Сегодня без срывов</div>`;
    } else if (a.status === 'failure') {
      statusHtml = `<div class="abst-status fail-text">✖ Срыв зафиксирован${a.note ? ':<br>' + Utils.escapeHtml(a.note) : ''}</div>`;
    }

    let form = '';
    if (failFormOpen) {
      form = `
        <div class="inline-form" data-form="abst-fail">
          <label style="font-size:10.5px;color:var(--text-dim);letter-spacing:1px;">ПОЧЕМУ ТАК ПРОИЗОШЛО И КАКИЕ ВЫВОДЫ СДЕЛАНЫ?</label>
          <textarea data-role="abst-note" placeholder="Опишите ситуацию и выводы…"></textarea>
          <div class="form-submit-row">
            <button class="mini-btn mb-fail" data-role="submit-abst-fail">Сохранить</button>
            <button class="mini-btn" data-role="cancel-abst-form">Отмена</button>
          </div>
        </div>`;
    }

    root.innerHTML = `
      <div class="abst-title">🎯 ЕЖЕДНЕВНЫЙ КОНТРОЛЬ</div>
      <div class="abst-sub">Отметьте, как прошёл сегодняшний день</div>
      <div class="abst-buttons">
        <button class="abst-btn success" data-role="abst-success">Сегодня ни-ни</button>
        <button class="abst-btn fail" data-role="abst-fail-open">Срыв</button>
      </div>
      ${form}
      ${statusHtml}
    `;
  }

  // ---------- история ----------

  function dotClass(status) {
    if (!status) return 'hdot';
    return `hdot ${status}`;
  }

  function historyItemHtml(day) {
    const c = day.categories;
    return `
      <div class="history-item" data-open-day="${day.date}">
        <div class="history-item-top">
          <div class="history-item-date">${Utils.formatShort(day.date)}
            <span class="dow">${Utils.formatHuman(day.date).split(', ')[1]}</span>
          </div>
          <span class="status-pill ${day.abstinence.status === 'failure' ? 'failed' : (day.abstinence.status === 'success' ? 'done' : '')}">
            ${day.abstinence.status === 'success' ? 'ни-ни' : (day.abstinence.status === 'failure' ? 'срыв' : '—')}
          </span>
        </div>
        <div class="history-dots">
          <span class="${dotClass(c.sport.status)}" title="Спорт"></span>
          <span class="${dotClass(c.work.status)}" title="Работа"></span>
          <span class="${dotClass(c.development.status)}" title="Развитие"></span>
        </div>
      </div>`;
  }

  function renderHistoryList(root, days) {
    if (!days.length) {
      root.innerHTML = `<div class="empty-state"><span class="big">🗂</span>Архив пуст.<br>Заполните сегодняшний день — и он появится здесь.</div>`;
      return;
    }
    root.innerHTML = days.map(historyItemHtml).join('');
  }

  function dayDetailCategoryHtml(cat, entry) {
    return `
      <div class="cat-card">
        <div class="cat-head">
          <div class="cat-name"><span class="emoji">${cat.emoji}</span>${cat.label}</div>
          ${pill(entry.status) || '<span class="status-pill">нет данных</span>'}
        </div>
        ${entry.note ? `<div class="cat-body"><div class="note-text">${Utils.escapeHtml(entry.note)}</div></div>` : ''}
        ${entry.photo ? `<div class="cat-body"><div class="photo-frame" data-photo-slot="${cat.key}"><span class="frame-tag">F👁️TOONA</span><img alt="доказательство" data-role="photo-img" src=""></div></div>` : ''}
      </div>`;
  }

  function renderDayModalBody(root, day) {
    const a = day.abstinence;
    let abstHtml = `<div class="abst-card" style="margin-bottom:14px;">
      <div class="abst-title">🎯 ТАРГЕТ ВОЗДЕРЖАНИЯ</div>
      ${a.status === 'success' ? '<div class="abst-status success-text">✔ Ни-ни</div>' :
        a.status === 'failure' ? `<div class="abst-status fail-text">✖ Срыв${a.note ? ':<br>' + Utils.escapeHtml(a.note) : ''}</div>` :
        '<div class="abst-status" style="color:var(--text-faint)">нет данных</div>'}
    </div>`;
    root.innerHTML = abstHtml + CATEGORIES.map(cat => dayDetailCategoryHtml(cat, day.categories[cat.key])).join('');
  }

  // ---------- toast ----------
  let toastTimer = null;
  function toast(msg, kind = '') {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = ''; }, 2800);
  }

  return { CATEGORIES, renderCategories, renderAbstinence, renderHistoryList, renderDayModalBody, toast };
})();
