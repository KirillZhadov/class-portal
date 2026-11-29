// ============================================================
//  APP — точка входа
//  Собирает модули и запускает портал
// ============================================================

import { state } from './lib/state.js';
import { showMainContent, applyRoleUi } from './ui/layout.js';
import { initModalBackdrop, closeModal } from './ui/modal.js';
import { initAuthForms, initAuthState } from './pages/auth.js';
import { loadNewAchievement, bindFeedLinks } from './pages/feed.js';
import { showProfile } from './pages/profile.js';
import { showStudents } from './pages/students.js';
import { showTop } from './pages/top.js';
import { showStatistics } from './pages/stats.js';

// ============================================================
//  НАВИГАЦИЯ — доступна остальным модулям через window
// ============================================================

function backToMain() {
  closeModal();
  showMainContent();
  loadNewAchievement();
}

window.__showMain = backToMain;

window.__onAchievementEdited = () => {
  loadNewAchievement();
};

// ============================================================
//  НАВИГАЦИЯ ПО ССЫЛКАМ
// ============================================================

function bindNav() {
  bindFeedLinks({
    profile: () => {
      if (!state.currentUser) return;
      showProfile(state.currentUser.uid, backToMain);
    },
    students: () => showStudents(backToMain),
    top: () => showTop(backToMain),
    statistics: () => showStatistics(backToMain)
  });
}

// ============================================================
//  ЗАПУСК
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  // 1. Сначала — всё, что не требует сети: модалка, формы, навигация.
  initModalBackdrop();
  initAuthForms();
  bindNav();

  // 2. Контент-заглушка сразу, чтобы страница не была пустой.
  //    Лента заменит её сама, когда данные придут.
  const card = document.getElementById('newAchievementCard');
  if (card && !card.innerHTML.trim()) {
    card.innerHTML = '<div class="feed__card-placeholder">Загрузка...</div>';
  }

  // 3. Авторизация. Колбэк приходит один раз, когда auth готов,
  //    и не блокирует отрисовку навигации.
  initAuthState(async (userDoc) => {
    applyRoleUi(userDoc);
    await loadNewAchievement();
  });

  // 4. На случай, если auth не ответит (офлайн, медленная сеть) —
  //    лента всё равно попробует загрузиться.
  setTimeout(() => {
    const el = document.getElementById('newAchievementCard');
    if (el && el.querySelector('.feed__card-placeholder')?.textContent.includes('Загрузка')) {
      loadNewAchievement();
    }
  }, 2500);
});