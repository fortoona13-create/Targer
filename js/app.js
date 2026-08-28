// ============================================================
// app.js — контроллер приложения
// ============================================================

(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // ---------- элементы ----------
  const loginScreen = $('#loginScreen');
  const appScreen = $('#appScreen');
  const loginForm = $('#loginForm');
  const loginNameInput = $('#loginName');
  const loginPasswordInput = $('#loginPassword');
  const togglePwBtn = $('#togglePw');
  const loginBadge = $('#loginBadge');
  const logoutBtn = $('#logoutBtn');

  const todayLabel = $('#todayLabel');
  const dayCounter = $('#dayCounter');
  const categoriesRoot = $('#categoriesRoot');
  const abstinenceRoot = $('#abstinenceRoot');

  const dashboardView = $('#dashboardView');
  const historyView = $('#historyView');
  const navDashboard = $('#navDashboard');
  const navHistory = $('#navHistory');
  const historyList = $('#historyList');

  const dayModal = $('#dayModal');
  const dayModalTitle = $('#dayModalTitle');
  const dayModalBody = $('#dayModalBody');
  const dayModalClose = $('#dayModalClose');

  const hiddenFileInput = $('#hiddenFileInput');

  // ---------- состояние UI ----------
  const todayKey = Utils.todayKey();
  let currentDay = null;
  const openForms = { sport: null, work: null, development: null };
  let abstFailFormOpen = false;
  const pendingPhoto = { sport: null, work: null, development: null }; // dataURL до шифрования, для формы "Заменить"
  let fileTarget = null; // { cat, mode: 'done' | 'replace' }

  // ============================================================
  // ВХОД
  // ============================================================
  togglePwBtn.addEventListener('click', () => {
    const isPw = loginPasswordInput.type === 'password';
    loginPasswordInput.type = isPw ? 'text' : 'password';
    togglePwBtn.textContent = isPw ? '🙈' : '👁';
  });

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = loginNameInput.value.trim();
    const pass = loginPasswordInput.value;
    if (pass.length < 2) {
      UI.toast('Пароль должен быть не короче 2 символов', 'err');
      return;
    }
    Auth.signIn(name, pass);
    enterApp();
  });

  logoutBtn.addEventListener('click', () => {
    Auth.signOut();
    location.reload();
  });

  async function enterApp() {
    loginScreen.classList.remove('active');
    appScreen.classList.add('active');
    loginBadge.textContent = Auth.getLogin();
    todayLabel.textContent = Utils.formatHuman(todayKey);
    currentDay = await DB.getDay(todayKey);
    renderDashboard();
    await refreshDayCounter();
  }

  async function refreshDayCounter() {
    const days = await DB.listDays();
    dayCounter.textContent = days.length ? `запись #${days.length + (days.some(d => d.date === todayKey) ? 0 : 1)}` : 'первая запись';
  }

  // ============================================================
  // ДАШБОРД: рендер
  // ============================================================
  function renderDashboard() {
    UI.renderCategories(categoriesRoot, currentDay, openForms);
    UI.renderAbstinence(abstinenceRoot, currentDay, abstFailFormOpen);
    decryptVisiblePhotos(categoriesRoot, currentDay);
  }

  // Находит все .photo-frame в контейнере и асинхронно расшифровывает
  // соответствующее сохранённое фото текущим паролем сессии.
  function decryptVisiblePhotos(container, dayRecord) {
    $$('.photo-frame', container).forEach(async (frame) => {
      const catKey = frame.dataset.photoSlot;
      const entry = dayRecord.categories[catKey];
      if (!entry || !entry.photo) return;
      const img = $('[data-role="photo-img"]', frame);
      try {
        const decrypted = await Ftoona.decryptImage(entry.photo, Auth.getPassword());
        img.src = decrypted;
      } catch (err) {
        console.error(err);
      }
    });
  }

  // ============================================================
  // ДАШБОРД: действия категорий (клик-делегирование)
  // ============================================================
  categoriesRoot.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const cat = btn.dataset.cat;
    const role = btn.dataset.role;

    if (role === 'action-done') {
      openForms[cat] = null;
      fileTarget = { cat, mode: 'done' };
      hiddenFileInput.click();
    } else if (role === 'action-replace') {
      openForms[cat] = 'replace';
      pendingPhoto[cat] = null;
      renderDashboard();
    } else if (role === 'action-fail') {
      openForms[cat] = 'fail';
      renderDashboard();
    } else if (role === 'cancel-form') {
      openForms[cat] = null;
      pendingPhoto[cat] = null;
      renderDashboard();
    } else if (role === 'attach-photo') {
      fileTarget = { cat, mode: btn.dataset.mode };
      hiddenFileInput.click();
    } else if (role === 'submit-replace') {
      submitReplace(cat);
    } else if (role === 'submit-fail') {
      submitFail(cat);
    }
  });

  hiddenFileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    hiddenFileInput.value = '';
    if (!file || !fileTarget) return;
    const { cat, mode } = fileTarget;
    fileTarget = null;

    try {
      const dataUrl = await Utils.fileToDataUrl(file);
      if (mode === 'done') {
        UI.toast('Шифрование фото…');
        const encrypted = await Ftoona.encryptImage(dataUrl, Auth.getPassword());
        currentDay.categories[cat] = {
          status: 'done', note: '', photo: encrypted, updatedAt: new Date().toISOString(),
        };
        await DB.saveDay(currentDay);
        openForms[cat] = null;
        renderDashboard();
        UI.toast('Отмечено как выполнено ✅', 'ok');
      } else if (mode === 'replace') {
        pendingPhoto[cat] = dataUrl;
        const nameEl = document.querySelector(`.inline-form[data-cat="${cat}"] [data-role="file-name"]`);
        if (nameEl) nameEl.textContent = `📎 ${file.name}`;
      }
    } catch (err) {
      console.error(err);
      UI.toast('Не удалось обработать фото', 'err');
    }
  });

  async function submitReplace(cat) {
    const form = document.querySelector(`.inline-form[data-cat="${cat}"][data-form="replace"]`);
    const note = $('[data-role="replace-note"]', form)?.value.trim() || '';
    if (!note) { UI.toast('Опишите, чем заменили задачу', 'err'); return; }
    if (!pendingPhoto[cat]) { UI.toast('Прикрепите фото-доказательство', 'err'); return; }

    try {
      UI.toast('Шифрование фото…');
      const encrypted = await Ftoona.encryptImage(pendingPhoto[cat], Auth.getPassword());
      currentDay.categories[cat] = {
        status: 'replaced', note, photo: encrypted, updatedAt: new Date().toISOString(),
      };
      await DB.saveDay(currentDay);
      openForms[cat] = null;
      pendingPhoto[cat] = null;
      renderDashboard();
      UI.toast('Замена сохранена 🔁', 'ok');
    } catch (err) {
      console.error(err);
      UI.toast('Не удалось сохранить', 'err');
    }
  }

  async function submitFail(cat) {
    const form = document.querySelector(`.inline-form[data-cat="${cat}"][data-form="fail"]`);
    const note = $('[data-role="fail-note"]', form)?.value.trim() || '';
    if (!note) { UI.toast('Укажите причину невыполнения', 'err'); return; }

    currentDay.categories[cat] = {
      status: 'failed', note, photo: null, updatedAt: new Date().toISOString(),
    };
    await DB.saveDay(currentDay);
    openForms[cat] = null;
    renderDashboard();
    UI.toast('Причина сохранена', 'ok');
  }

  // ============================================================
  // ТАРГЕТ ВОЗДЕРЖАНИЯ
  // ============================================================
  abstinenceRoot.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const role = btn.dataset.role;

    if (role === 'abst-success') {
      currentDay.abstinence = { status: 'success', note: '', updatedAt: new Date().toISOString() };
      abstFailFormOpen = false;
      await DB.saveDay(currentDay);
      renderDashboard();
      UI.toast('Записано: сегодня ни-ни 🎯', 'ok');
    } else if (role === 'abst-fail-open') {
      abstFailFormOpen = true;
      renderDashboard();
    } else if (role === 'cancel-abst-form') {
      abstFailFormOpen = false;
      renderDashboard();
    } else if (role === 'submit-abst-fail') {
      const note = $('[data-role="abst-note"]', abstinenceRoot)?.value.trim() || '';
      if (!note) { UI.toast('Опишите, что произошло и какие выводы сделаны', 'err'); return; }
      currentDay.abstinence = { status: 'failure', note, updatedAt: new Date().toISOString() };
      abstFailFormOpen = false;
      await DB.saveDay(currentDay);
      renderDashboard();
      UI.toast('Срыв зафиксирован. Продолжайте дальше.', 'ok');
    }
  });

  // ============================================================
  // НАВИГАЦИЯ (дашборд / история)
  // ============================================================
  function switchView(viewId) {
    [dashboardView, historyView].forEach(v => v.classList.add('hidden'));
    document.getElementById(viewId).classList.remove('hidden');
    [navDashboard, navHistory].forEach(b => b.classList.remove('active'));
    (viewId === 'dashboardView' ? navDashboard : navHistory).classList.add('active');
    if (viewId === 'historyView') loadHistory();
  }
  navDashboard.addEventListener('click', () => switchView('dashboardView'));
  navHistory.addEventListener('click', () => switchView('historyView'));

  async function loadHistory() {
    const days = await DB.listDays();
    UI.renderHistoryList(historyList, days);
  }

  historyList.addEventListener('click', async (e) => {
    const item = e.target.closest('[data-open-day]');
    if (!item) return;
    const date = item.dataset.openDay;
    const day = await DB.getDay(date);
    openDayModal(day);
  });

  async function openDayModal(day) {
    dayModalTitle.textContent = Utils.formatHuman(day.date);
    UI.renderDayModalBody(dayModalBody, day);
    decryptVisiblePhotos(dayModalBody, day);
    dayModal.classList.remove('hidden');
  }
  dayModalClose.addEventListener('click', () => dayModal.classList.add('hidden'));
  dayModal.addEventListener('click', (e) => { if (e.target === dayModal) dayModal.classList.add('hidden'); });

  // ============================================================
  // ИНИЦИАЛИЗАЦИЯ
  // ============================================================
  (function init() {
    if (Auth.restoreFromSession()) {
      enterApp();
    }
  })();
})();
