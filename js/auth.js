// ============================================================
// auth.js — экран входа и сессия
// ------------------------------------------------------------
// Пароль НИКОГДА не проверяется на сервере (сервера нет) и не
// сверяется с хэшем — он используется напрямую как ключ шифра
// F👁️toona. Это значит: вход всегда «успешен», но если введённый
// пароль отличается от того, которым фото были зашифрованы раньше,
// расшифровка на дашборде/в истории покажет шум вместо кадра.
// Логин (имя) хранится отдельно, только для приветствия на экране —
// он не участвует в шифровании и не является секретом.
// ============================================================

const Auth = (() => {
  const SS_KEY = 'tt_session_password';
  const SS_LOGIN = 'tt_session_login';

  let password = null;
  let login = null;

  function restoreFromSession() {
    try {
      const p = sessionStorage.getItem(SS_KEY);
      const l = sessionStorage.getItem(SS_LOGIN);
      if (p) { password = p; login = l; return true; }
    } catch (e) { /* sessionStorage может быть недоступен в приватном режиме */ }
    return false;
  }

  function signIn(loginName, pass) {
    password = pass;
    login = loginName || 'Оператор';
    try {
      sessionStorage.setItem(SS_KEY, password);
      sessionStorage.setItem(SS_LOGIN, login);
    } catch (e) { /* ок, останется только в памяти вкладки */ }
  }

  function signOut() {
    password = null;
    login = null;
    try {
      sessionStorage.removeItem(SS_KEY);
      sessionStorage.removeItem(SS_LOGIN);
    } catch (e) {}
  }

  function isSignedIn() { return !!password; }
  function getPassword() { return password; }
  function getLogin() { return login; }

  return { restoreFromSession, signIn, signOut, isSignedIn, getPassword, getLogin };
})();
