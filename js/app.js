// ============================================================
//  APP — точка входа
//  Собирает модули и запускает портал
// ============================================================

import { state } from './lib/state.js';
import { showMainContent } from './ui/layout.js';
import { initModalBackdrop, closeModal } from './ui/modal.js';
import { initAuthForms, initAuthState, applyRoleUi } from './pages/auth.js';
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
  initModalBackdrop();
  initAuthForms();
  bindNav();

  const card = document.getElementById('newAchievementCard');
  if (card && !card.innerHTML.trim()) {
    card.innerHTML = '<div class="feed__card-placeholder">Загрузка...</div>';
  }

  initAuthState(async (userDoc) => {
    applyRoleUi(userDoc);
    await loadNewAchievement();
  });
});