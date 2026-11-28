// ============================================================
//  MODAL — просмотр и редактирование достижения
// ============================================================

import { $id, escapeHtml, formatDateTime, hasRole } from '../lib/utils.js';
import { state, markLiked, markUnliked } from '../lib/state.js';
import { ROLE_ADMIN } from '../lib/utils.js';
import {
    fetchAchievement, fetchAuthorName, toggleLike,
    editAchievement, deleteAchievement
} from '../lib/api.js';
import { buildCategoryPath, parseCategoryPath, CATEGORIES_CONFIG } from '../config/categories.js';
import { likeButtonHtml } from './card.js';

// Храним для текущей открытой карточки
let modalLikeDocId = null;

// ============================================================
//  ОТКРЫТЬ / ЗАКРЫТЬ
// ============================================================

export function openModal(html) {
    const modal = $id('modal');
    const body = $id('modalBody');
    if (!modal || !body) return;
    body.innerHTML = html;
    modal.style.display = 'block';
    bindModalClose();
}

export function closeModal() {
    const modal = $id('modal');
    const body = $id('modalBody');
    if (modal) modal.style.display = 'none';
    if (body) body.innerHTML = '';
    modalLikeDocId = null;
}

function bindModalClose() {
    const closeBtn = document.querySelector('.modal-close');
    if (closeBtn) closeBtn.onclick = closeModal;
}

// Клик по фону закрывает окно
export function initModalBackdrop() {
    const modal = $id('modal');
    if (!modal) return;
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });
}

// ============================================================
//  ПРОСМОТР
// ============================================================

export async function showAchievement(id, onChanged) {
    try {
        const a = await fetchAchievement(id);
        if (!a) {
            openModal('<p class="state-block__text">Достижение не найдено</p>');
            return;
        }

        const authorName = await fetchAuthorName(a.userId);
        const liked = state.userLikesSet.has(id);
        const isAuthor = state.currentUser && a.userId === state.currentUser.uid;
        const isAdmin = hasRole(state.currentUserDoc, ROLE_ADMIN);
        const canEdit = isAuthor || isAdmin;

        const rows = [
            ['Автор', authorName],
            ['Категория', escapeHtml(a.category || 'без категории')],
            ['Дата', formatDateTime(a.createdAt)]
        ];

        openModal(`
      <div class="modal-achievement">
        <h2 class="modal-achievement__title">${escapeHtml(a.title)}</h2>
        <dl class="modal-achievement__meta">
          ${rows.map(([k, v]) => `<div class="meta-row"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
        </dl>
        ${a.description ? `<p class="modal-achievement__text">${escapeHtml(a.description)}</p>` : ''}

        <div class="modal-actions">
          ${likeButtonHtml(a.id, liked, a.likesCount)}
          ${canEdit ? '<button id="modalEditBtn" class="btn-ghost">Редактировать</button>' : ''}
          ${canEdit ? '<button id="modalDeleteBtn" class="btn-danger">Удалить</button>' : ''}
        </div>

        <div id="modalEditContainer"></div>

        <div class="modal-footer">
          <button id="modalCloseBtn" class="btn-ghost">Закрыть</button>
        </div>
      </div>
    `);

        // ---- лайк ----
        document.querySelector('.js-like')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            const wasLiked = btn.classList.contains('is-liked');
            const countEl = btn.querySelector('.js-like__count');
            const currentCount = parseInt(countEl.textContent, 10) || 0;

            btn.classList.toggle('is-liked');
            btn.classList.toggle('is-not-liked');
            btn.querySelector('.js-like__icon').textContent = wasLiked ? '♡' : '♥';
            countEl.textContent = currentCount + (wasLiked ? -1 : 1);

            if (wasLiked) markUnliked(a.id); else markLiked(a.id);

            try {
                await toggleLike(a.id, wasLiked, modalLikeDocId);

                // Обновляем количество лайков в локальном кеше
                if (state.cache.achievements) {
                    const item = state.cache.achievements.find((x) => x.id === a.id);
                    if (item) item.likesCount = (item.likesCount || 0) + (wasLiked ? -1 : 1);
                }
                if (typeof onChanged === 'function') onChanged();
            } catch (err) {
                console.error('Ошибка лайка:', err);
            }
        });

        // ---- редактирование ----
        document.getElementById('modalEditBtn')?.addEventListener('click', () => {
            renderEditForm(a);
        });

        // ---- удаление ----
        document.getElementById('modalDeleteBtn')?.addEventListener('click', async () => {
            if (!confirm('Вы уверены, что хотите удалить это достижение?')) return;
            try {
                await deleteAchievement(a.id);
                closeModal();
                if (typeof onChanged === 'function') onChanged();
            } catch (err) {
                alert('Ошибка удаления: ' + err.message);
            }
        });

        document.getElementById('modalCloseBtn')?.addEventListener('click', closeModal);
    } catch (e) {
        console.error('Ошибка открытия достижения:', e);
        openModal(`<p class="state-block__text state-block__text--error">Ошибка загрузки: ${escapeHtml(e.message)}</p>`);
    }
}

// ============================================================
//  РЕДАКТИРОВАНИЕ
// ============================================================

function renderEditForm(a) {
    const container = $id('modalEditContainer');
    if (!container) return;

    const parts = parseCategoryPath(a.category);
    const dir = parts[0] || '';

    container.innerHTML = `
    <div class="edit-panel">
      <h4 class="edit-panel__title">Редактировать достижение</h4>
      <input type="text" id="editAchTitle" class="field" value="${escapeHtml(a.title)}" placeholder="Название" />

      <label class="edit-panel__label">Направление
        <select id="editCatLevel1" class="field">
          <option value="">Выберите направление</option>
          ${Object.keys(CATEGORIES_CONFIG).map((k) =>
        `<option value="${escapeHtml(k)}" ${k === dir ? 'selected' : ''}>${escapeHtml(k)}</option>`
    ).join('')}
        </select>
      </label>

      <label class="edit-panel__label">Категория
        <select id="editCatLevel2" class="field"><option value="">Выберите категорию</option></select>
      </label>

      <label class="edit-panel__label">Детали
        <select id="editCatLevel3" class="field"><option value="">Выберите детали</option></select>
      </label>

      <label class="edit-panel__label" id="editTextWrap" style="display:none;">Уточнение
        <input type="text" id="editCatText" class="field" />
      </label>

      <label class="edit-panel__label">Результат
        <select id="editCatPlace" class="field"><option value="">Выберите результат</option></select>
      </label>

      <textarea id="editAchDesc" class="field" rows="4" placeholder="Описание">${escapeHtml(a.description || '')}</textarea>

      <div class="edit-panel__actions">
        <button id="saveEditBtn" class="btn-primary">Сохранить</button>
        <button id="cancelEditAchBtn" class="btn-ghost">Отмена</button>
      </div>
    </div>
  `;
    container.style.display = 'block';

    // Каскад — заполняем по существующей категории
    prefillEditSelects(parts);

    document.getElementById('editCatLevel1').addEventListener('change', () => onEditLevel1(parts));
    document.getElementById('editCatLevel2').addEventListener('change', () => onEditLevel2(parts));
    document.getElementById('editCatLevel3').addEventListener('change', () => onEditLevel3(parts));

    document.getElementById('cancelEditAchBtn').addEventListener('click', () => {
        container.innerHTML = '';
    });

    document.getElementById('saveEditBtn').addEventListener('click', async () => {
        const title = document.getElementById('editAchTitle').value.trim();
        const category = buildEditPath();
        const desc = document.getElementById('editAchDesc').value.trim();

        if (!title || !category) {
            alert('Заполните название и категорию');
            return;
        }
        try {
            await editAchievement(a.id, title, category, desc);
            closeModal();
            if (typeof window.__onAchievementEdited === 'function') window.__onAchievementEdited();
        } catch (err) {
            alert('Ошибка редактирования: ' + err.message);
        }
    });
}

// ---- каскад в режиме редактирования ----

function prefillEditSelects(parts) {
    const l1 = document.getElementById('editCatLevel1');
    const l2 = document.getElementById('editCatLevel2');
    if (!l1 || !l2 || !parts.length) return;

    const node1 = CATEGORIES_CONFIG[parts[0]];
    if (!node1 || !node1.sub) return;

    l2.innerHTML = '<option value="">Выберите категорию</option>' +
        Object.keys(node1.sub).map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');

    if (parts[1]) {
        l2.value = parts[1];
        onEditLevel2(parts);
    }
}

function onEditLevel1(parts) {
    const l1 = document.getElementById('editCatLevel1');
    const l2 = document.getElementById('editCatLevel2');
    const l3 = document.getElementById('editCatLevel3');
    const textWrap = document.getElementById('editTextWrap');
    const place = document.getElementById('editCatPlace');

    [l3, place].forEach((el) => { if (el) { el.innerHTML = '<option value="">—</option>'; el.style.display = 'none'; } });
    if (textWrap) textWrap.style.display = 'none';

    const node1 = CATEGORIES_CONFIG[l1.value];
    if (!node1 || !node1.sub) {
        l2.innerHTML = '<option value="">Выберите категорию</option>';
        return;
    }
    l2.innerHTML = '<option value="">Выберите категорию</option>' +
        Object.keys(node1.sub).map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
}

function onEditLevel2(parts) {
    const l1 = document.getElementById('editCatLevel1');
    const l2 = document.getElementById('editCatLevel2');
    const l3 = document.getElementById('editCatLevel3');
    const textWrap = document.getElementById('editTextWrap');
    const textInput = document.getElementById('editCatText');
    const place = document.getElementById('editCatPlace');

    [l3, place].forEach((el) => { if (el) { el.innerHTML = '<option value="">—</option>'; el.style.display = 'none'; } });
    if (textWrap) textWrap.style.display = 'none';

    const node1 = CATEGORIES_CONFIG[l1.value];
    const node2 = node1 && node1.sub ? node1.sub[l2.value] : null;
    if (!node2) return;

    if (node2.inputType === 'text' && textWrap && textInput) {
        textInput.placeholder = node2.placeholder || '';
        const prev = parts[2] || '';
        textInput.value = prev.includes(':') ? '' : prev;
        textWrap.style.display = 'block';
        return;
    }

    if (node2.sub && l3) {
        l3.innerHTML = '<option value="">Выберите детали</option>' +
            Object.keys(node2.sub).map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
        l3.style.display = 'block';
        if (parts[2] && !parts[2].includes(':')) {
            l3.value = parts[2];
            onEditLevel3(parts);
        }
    }
}

function onEditLevel3(parts) {
    const l1 = document.getElementById('editCatLevel1');
    const l2 = document.getElementById('editCatLevel2');
    const l3 = document.getElementById('editCatLevel3');
    const textWrap = document.getElementById('editTextWrap');
    const textInput = document.getElementById('editCatText');
    const place = document.getElementById('editCatPlace');

    if (textWrap) textWrap.style.display = 'none';
    if (place) place.style.display = 'none';

    const node1 = CATEGORIES_CONFIG[l1.value];
    const node2 = node1 && node1.sub ? node1.sub[l2.value] : null;
    const node3 = node2 && node2.sub ? node2.sub[l3.value] : null;
    if (!node3) return;

    if (node3.inputType === 'text' && textWrap && textInput) {
        textInput.placeholder = node3.placeholder || '';
        const prev = parts[2] || '';
        textInput.value = prev.includes(':') ? prev.split(':').slice(1).join(':').trim() : '';
        textWrap.style.display = 'block';
    }

    if (node3.sub && place) {
        place.innerHTML = '<option value="">Выберите результат</option>' +
            Object.keys(node3.sub).map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
        place.style.display = 'block';
        if (parts[3]) place.value = parts[3];
    }
}

function buildEditPath() {
    const l1 = document.getElementById('editCatLevel1');
    const l2 = document.getElementById('editCatLevel2');
    const l3 = document.getElementById('editCatLevel3');
    const textWrap = document.getElementById('editTextWrap');
    const textInput = document.getElementById('editCatText');
    const place = document.getElementById('editCatPlace');

    if (!l1 || !l1.value) return '';
    const out = [l1.value];
    if (!l2 || !l2.value) return out.join('/');
    out.push(l2.value);

    const textShown = textWrap && textWrap.style.display !== 'none';
    const textValue = textInput ? textInput.value.trim() : '';

    if (l3 && l3.value && l3.style.display !== 'none') {
        out.push(textShown && textValue ? `${l3.value}:${textValue}` : l3.value);
    } else if (textShown && textValue) {
        out.push(textValue);
    }

    if (place && place.style.display !== 'none' && place.value) {
        out.push(place.value);
    }

    return out.join('/');
}