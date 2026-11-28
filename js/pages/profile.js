// ============================================================
//  PROFILE — профиль ученика
// ============================================================

import {
    $id, escapeHtml, formatDateLong, formatAge, calcAge,
    validateRussianLetter, hasRole, plural, ROLE_ADMIN,
    getClassDisplayWithQuotes
} from '../lib/utils.js';
import { state } from '../lib/state.js';
import {
    fetchUserDoc, fetchUserAchievements, fetchAuthorName,
    updateUserProfile, deleteUserAccount, addAchievement
} from '../lib/api.js';
import { showPage, backToMainButtonHtml, bindBackToMain, showLoadingState } from '../ui/layout.js';
import { achievementCardHtml, emptyAchievementsHtml, achievementsCountLabel } from '../ui/card.js';
import { showAchievement, closeModal } from '../ui/modal.js';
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
        const user = await fetchUserDoc(uid);
        if (!user) {
            showPage(`<p class="state-block__text">Пользователь не найден</p>`);
            return;
        }

        const isOwn = state.currentUser && state.currentUser.uid === uid;
        const isAdmin = hasRole(state.currentUserDoc, ROLE_ADMIN);
        const achievements = await fetchUserAchievements(uid);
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
    } catch (e) {
        console.error('Ошибка профиля:', e);
        showPage(`<p class="state-block__text state-block__text--error">Ошибка: ${escapeHtml(e.message)}</p>`);
    }
}

function sortAchievements(list, mode) {
    const arr = [...list];
    if (mode === 'popular') {
        return arr.sort((a, b) => (b.likesCount || 0) - (a.likesCount || 0));
    }
    return arr.sort((a, b) => {
        const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
        const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
        return db - da;
    });
}

// ============================================================
//  СОБЫТИЯ ПРОФИЛЯ
// ============================================================

function bindProfileEvents(user, isOwn, isAdmin) {
    // клик по карточке — открыть
    document.querySelectorAll('.js-open-achievement').forEach((el) => {
        el.addEventListener('click', () => {
            showAchievement(el.getAttribute('data-id'), () => showProfile(profileUid));
        });
    });

    // сортировка
    document.querySelectorAll('.sort-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            profileSort = btn.getAttribute('data-sort');
            showProfile(profileUid);
        });
    });

    // редактирование профиля
    $id('editProfileBtn')?.addEventListener('click', () => openEditProfileForm(user));

    // добавление достижения
    $id('showAddAchievementBtn')?.addEventListener('click', () => {
        const form = $id('addAchievementForm');
        if (!form) return;
        if (form.style.display === 'block') {
            form.style.display = 'none';
        } else {
            form.style.display = 'block';
            renderAddAchievementForm();
        }
    });

    // удаление аккаунта админом
    $id('adminDeleteUserBtn')?.addEventListener('click', async () => {
        if (!confirm('Удалить аккаунт этого ученика?')) return;
        try {
            await deleteUserAccount(user.uid);
            alert('Аккаунт удалён');
            window.__showMain && window.__showMain();
        } catch (e) {
            alert('Ошибка: ' + e.message);
        }
    });
}

// ============================================================
//  РЕДАКТИРОВАНИЕ ПРОФИЛЯ
// ============================================================

function openEditProfileForm(user) {
    const form = $id('editProfileForm');
    if (!form) return;
    form.style.display = 'block';
    form.innerHTML = `
    <h4 class="edit-panel__title">Редактировать профиль</h4>
    <label class="edit-panel__label">Имя
      <input type="text" id="editFirstName" class="field" value="${escapeHtml(user.firstName || '')}" />
    </label>
    <label class="edit-panel__label">Фамилия
      <input type="text" id="editLastName" class="field" value="${escapeHtml(user.lastName || '')}" />
    </label>
    <div class="edit-panel__row">
      <label class="edit-panel__label">Класс
        <input type="number" id="editClassNumber" class="field" value="${escapeHtml(user.classNumber || '')}" />
      </label>
      <label class="edit-panel__label">Буква
        <input type="text" id="editClassLetter" class="field" maxlength="1" value="${escapeHtml(user.classLetter || '')}" />
      </label>
    </div>
    <label class="edit-panel__label">Дата рождения
      <input type="date" id="editBirthDate" class="field" value="${escapeHtml(user.birthDate || '')}" />
    </label>
    <div class="edit-panel__actions">
      <button id="saveProfileBtn" class="btn-primary">Сохранить</button>
      <button id="cancelEditProfileBtn" class="btn-ghost">Отмена</button>
    </div>
  `;

    $id('cancelEditProfileBtn').addEventListener('click', () => {
        form.style.display = 'none';
        form.innerHTML = '';
    });

    $id('saveProfileBtn').addEventListener('click', async () => {
        const firstName = $id('editFirstName').value.trim();
        const lastName = $id('editLastName').value.trim();
        const classNumber = $id('editClassNumber').value.trim();
        const classLetter = $id('editClassLetter').value.trim();
        const birthDate = $id('editBirthDate').value;

        if (!firstName || !lastName || !classNumber || !classLetter) {
            alert('Заполните имя, фамилию и класс');
            return;
        }
        if (!validateRussianLetter(classLetter)) {
            alert('Буква класса должна быть русской (А, Б, В...)');
            return;
        }

        try {
            await updateUserProfile(state.currentUser.uid, {
                firstName,
                lastName,
                classNumber: parseInt(classNumber, 10),
                classLetter: classLetter.toUpperCase(),
                birthDate: birthDate || null
            });
            showProfile(profileUid);
        } catch (e) {
            alert('Ошибка сохранения: ' + e.message);
        }
    });
}

// ============================================================
//  ФОРМА ДОБАВЛЕНИЯ ДОСТИЖЕНИЯ
// ============================================================

function renderAddAchievementForm() {
    const form = $id('addAchievementForm');
    if (!form) return;

    form.innerHTML = `
    <h4 class="edit-panel__title">Новое достижение</h4>
    <label class="edit-panel__label">Название
      <input type="text" id="achTitle" class="field" placeholder="Например: Призовое место на соревнованиях" />
    </label>

    <label class="edit-panel__label">Направление
      <select id="catLevel1" class="field">
        <option value="">Выберите направление</option>
        ${Object.keys(CATEGORIES_CONFIG).map((k) =>
        `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`
    ).join('')}
      </select>
    </label>
    <label class="edit-panel__label" id="catLevel2Wrap" style="display:none;">Категория
      <select id="catLevel2" class="field"></select>
    </label>
    <label class="edit-panel__label" id="catLevel3Wrap" style="display:none;">Детали
      <select id="catLevel3" class="field"></select>
    </label>
    <label class="edit-panel__label" id="catTextWrap" style="display:none;">Уточнение
      <input type="text" id="catTextInput" class="field" />
    </label>
    <label class="edit-panel__label" id="catPlaceWrap" style="display:none;">Результат
      <select id="catLevelPlace" class="field"></select>
    </label>

    <label class="edit-panel__label">Описание
      <textarea id="achDescription" class="field" rows="4"
        placeholder="Ссылки на фото можно вставить сюда (Google Диск, Яндекс Диск)"></textarea>
    </label>

    <div class="edit-panel__actions">
      <button id="submitAchievementBtn" class="btn-primary">Опубликовать</button>
      <button id="cancelAddAchievementBtn" class="btn-ghost">Отмена</button>
    </div>
  `;

    bindCategoryCascade();

    $id('cancelAddAchievementBtn').addEventListener('click', () => {
        form.style.display = 'none';
        form.innerHTML = '';
    });

    $id('submitAchievementBtn').addEventListener('click', async () => {
        const btn = $id('submitAchievementBtn');
        const title = $id('achTitle').value.trim();
        const category = buildCategoryPath(getFullPath());
        const description = $id('achDescription').value.trim();

        if (!title) {
            alert('Введите название достижения');
            return;
        }
        if (!category) {
            alert('Выберите категорию');
            return;
        }

        btn.disabled = true;
        btn.textContent = 'Публикация...';
        try {
            await addAchievement(title, category, description);
            form.style.display = 'none';
            form.innerHTML = '';
            showProfile(profileUid);
        } catch (e) {
            alert('Ошибка публикации: ' + e.message);
            btn.disabled = false;
            btn.textContent = 'Опубликовать';
        }
    });
}

// ============================================================
//  КАСКАД КАТЕГОРИЙ
// ============================================================

function bindCategoryCascade() {
    $id('catLevel1').addEventListener('change', () => onLevel1());
    $id('catLevel2').addEventListener('change', () => onLevel2());
    $id('catLevel3').addEventListener('change', () => onLevel3());
}

function show(el, visible) {
    if (el) el.parentElement.style.display = visible ? 'block' : 'none';
}

function onLevel1() {
    const l1 = $id('catLevel1');
    const l2 = $id('catLevel2');
    const node = CATEGORIES_CONFIG[l1.value];
    hideFrom(2);
    if (!node || !node.sub) return;

    l2.innerHTML = '<option value="">Выберите категорию</option>' +
        Object.keys(node.sub).map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
    show(l2, true);
}

function onLevel2() {
    const l1 = $id('catLevel1');
    const l2 = $id('catLevel2');
    const l3 = $id('catLevel3');
    const text = $id('catTextInput');
    const place = $id('catLevelPlace');

    hideFrom(3);
    const n1 = CATEGORIES_CONFIG[l1.value];
    const n2 = n1 && n1.sub ? n1.sub[l2.value] : null;
    if (!n2) return;

    // сразу текстовый ввод (вид спорта, предмет)
    if (n2.inputType === 'text') {
        text.placeholder = n2.placeholder || '';
        text.value = '';
        show(text, true);
        if (n2.sub) fillPlace(n2.sub, place);
        return;
    }

    if (n2.sub) {
        l3.innerHTML = '<option value="">Выберите детали</option>' +
            Object.keys(n2.sub).map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
        show(l3, true);
    }
}

function onLevel3() {
    const l1 = $id('catLevel1');
    const l2 = $id('catLevel2');
    const l3 = $id('catLevel3');
    const text = $id('catTextInput');
    const place = $id('catLevelPlace');

    if (place) { place.innerHTML = '<option value="">—</option>'; show(place, false); }
    if (text) { show(text, false); text.value = ''; }

    const n1 = CATEGORIES_CONFIG[l1.value];
    const n2 = n1 && n1.sub ? n1.sub[l2.value] : null;
    const n3 = n2 && n2.sub ? n2.sub[l3.value] : null;
    if (!n3) return;

    if (n3.inputType === 'text') {
        text.placeholder = n3.placeholder || '';
        show(text, true);
    }
    if (n3.sub) fillPlace(n3.sub, place);
}

function fillPlace(sub, placeEl) {
    if (!placeEl) return;
    placeEl.innerHTML = '<option value="">Выберите результат</option>' +
        Object.keys(sub).map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
    show(placeEl, true);
}

function hideFrom(level) {
    ['catLevel2', 'catLevel3', 'catTextInput', 'catLevelPlace'].forEach((id, i) => {
        if (i + 2 >= level) {
            const el = $id(id);
            show(el, false);
            if (el && el.tagName === 'SELECT') el.innerHTML = '';
        }
    });
}

// Итоговый путь категории из формы
function getFullPath() {
    const parts = [];
    const l1 = $id('catLevel1');
    const l2 = $id('catLevel2');
    const l3 = $id('catLevel3');
    const text = $id('catTextInput');
    const place = $id('catLevelPlace');

    if (l1 && l1.value) parts.push(l1.value);
    if (l2 && l2.value) parts.push(l2.value);

    const l3Visible = l3 && l3.parentElement.style.display !== 'none' && l3.value;
    const textVisible = text && text.parentElement.style.display !== 'none' && text.value.trim();

    if (l3Visible && textVisible) {
        parts.push(`${l3.value}:${text.value.trim()}`);
    } else if (l3Visible) {
        parts.push(l3.value);
    } else if (textVisible) {
        parts.push(text.value.trim());
    }

    if (place && place.parentElement.style.display !== 'none' && place.value) {
        parts.push(place.value);
    }
    return parts;
}