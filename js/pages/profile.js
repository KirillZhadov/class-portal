// ============================================================
//  PROFILE — профиль ученика
// ============================================================

import {
  $id, escapeHtml, formatAge, calcAge,
  validateRussianLetter, hasRole, ROLE_ADMIN,
  getClassDisplayWithQuotes
} from '../lib/utils.js';
import { state } from '../lib/state.js';
import {
  fetchUserDoc, fetchUserAchievements,
  updateUserProfile, deleteUserAccount, addAchievement
} from '../lib/api.js';
import {
  showPage, backToMainButtonHtml, bindBackToMain, showLoadingState
} from '../ui/layout.js';
import { achievementCardHtml, emptyAchievementsHtml, achievementsCountLabel } from '../ui/card.js';
import { showAchievement } from '../ui/modal.js';
import { bindLikeButtons } from '../ui/likes.js';
import { CATEGORIES_CONFIG, buildCategoryPath } from '../config/categories.js';

let profileUid = null;
let profileSort = 'date'; // 'date' | 'popular'

// ============================================================
//  ОТРИСОВКА ПРОФИЛЯ
// ============================================================

export async function showProfile(uid, onBack) {
  profileUid = uid;
  showLoadingState('Загрузка профиля...');

  try {
    // параллельно: пользователь и его достижения
    const [user, achievements] = await Promise.all([
      fetchUserDoc(uid),
      fetchUserAchievements(uid)
    ]);

    if (!user) {
      showPage(`<p class="state-block__text">Пользователь не найден</p>`);
      return;
    }

    const isOwn = state.currentUser && state.currentUser.uid === uid;
    const isAdmin = hasRole(state.currentUserDoc, ROLE_ADMIN);
    const sorted = sortAchievements(achievements, profileSort);

    const classStr = user.classLetter
      ? getClassDisplayWithQuotes(user)
      : (user.classDisplay || '');
    const ageStr = formatAge(user.birthDate);
    const roleLabel = (user.roles || []).includes('teacher') ? 'Учитель' : 'Ученик';

    showPage(`
      <div class="profile">
        <div class="profile__head">
          <h2 class="profile__name">${escapeHtml(user.fullName || user.firstName || 'Без имени')}</h2>
          <p class="profile__meta">
            Класс: ${escapeHtml(classStr)}
            ${ageStr ? ` · ${ageStr}` : ''}
            · ${roleLabel}
          </p>
        </div>

        ${isOwn ? `
          <div class="profile__actions">
            <button id="editProfileBtn" class="btn-ghost">Редактировать профиль</button>
            <button id="showAddAchievementBtn" class="btn-primary">Добавить достижение</button>
          </div>
          <div id="editProfileForm" class="edit-panel" style="display:none;"></div>
          <div id="addAchievementForm" class="edit-panel" style="display:none;"></div>
        ` : ''}

        ${isAdmin && !isOwn ? `
          <div class="profile__actions">
            <button id="adminDeleteUserBtn" class="btn-danger">Удалить аккаунт</button>
          </div>
        ` : ''}

        <div class="profile__section-head">
          <h3 class="profile__section-title">Достижения</h3>
          <span class="profile__count">${achievementsCountLabel(achievements.length)}</span>
        </div>

        <div class="profile__sorts">
          <button class="sort-btn ${profileSort === 'date' ? 'is-active' : ''}" data-sort="date">По дате (новые)</button>
          <button class="sort-btn ${profileSort === 'popular' ? 'is-active' : ''}" data-sort="popular">По популярности</button>
        </div>

        <div id="profileAchievements">
          ${sorted.length
            ? sorted.map((a) => achievementCardHtml(a, {
                liked: state.userLikesSet.has(a.id),
                date: a.createdAt
              })).join('')
            : emptyAchievementsHtml('Пока нет ни одного достижения')}
        </div>
      </div>
      ${backToMainButtonHtml()}
    `);

    bindBackToMain(onBack || (() => window.__showMain && window.__showMain()));
    bindProfileEvents(user, isOwn, isAdmin);
    bindLikeButtons(document.getElementById('profileAchievements'));
  } catch (e) {
    console.error('Ошибка профиля:', e);
    showPage(`<p class="state-block__text state-block__text--error">Ошибка: ${escapeHtml(e.message)}</p>`);
  }
}