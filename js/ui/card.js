// ============================================================
//  CARD — карточка достижения
//  Используется в ленте, профиле, топ-10 и списке учеников
// ============================================================

import { escapeHtml, formatRelative, plural } from '../lib/utils.js';
import { formatCategoryPath } from '../config/categories.js';

// ============================================================
//  ЛАЙК
// ============================================================

// Активный — салатовый, неактивный — бирюзовый.
// Цвет задан классом, а не инлайн-стилем, поэтому CSS его видит.
export function likeButtonHtml(achievementId, liked, count) {
    const cls = liked ? 'js-like is-liked' : 'js-like is-not-liked';
    const icon = liked ? '♥' : '♡';
    return `<button type="button" class="${cls}" data-id="${escapeHtml(achievementId)}"
    aria-label="${liked ? 'Убрать лайк' : 'Поставить лайк'}">
    <span class="js-like__icon">${icon}</span>
    <span class="js-like__count">${count || 0}</span>
  </button>`;
}

// ============================================================
//  КАРТОЧКА
// ============================================================

/**
 * @param {Object} a           достижение: { id, title, category, description, likesCount }
 * @param {Object} opts
 *   liked      — лайкнул ли текущий пользователь
 *   authorName — «Кирилл Жадов (7"В")», необязательно
 *   date       — дата достижения (Timestamp или Date)
 *   showLike   — показывать ли кнопку лайка (по умолчанию да)
 */
export function achievementCardHtml(a, opts = {}) {
    const {
        liked = false,
        authorName = '',
        date = null,
        showLike = true
    } = opts;

    const title = escapeHtml(a.title);
    const category = escapeHtml(formatCategoryPath(a.category));
    const dateText = date ? formatRelative(date) : '';

    return `
    <article class="achievement-card js-open-achievement" data-id="${escapeHtml(a.id)}">
      <h3 class="achievement-card__title">${title}</h3>
      <p class="achievement-card__meta">Категория: ${category}</p>
      ${authorName ? `<p class="achievement-card__meta">Автор: ${escapeHtml(authorName)}</p>` : ''}
      <div class="achievement-card__footer">
        ${showLike ? likeButtonHtml(a.id, liked, a.likesCount) : ''}
        ${dateText ? `<span class="achievement-card__date">${dateText}</span>` : ''}
      </div>
    </article>
  `;
}

// ============================================================
//  СПИСОК
// ============================================================

export function achievementListHtml(items, likedSet = new Set()) {
    if (!items || !items.length) return '';
    return items
        .map((a) => achievementCardHtml(a, { liked: likedSet.has(a.id), date: a.createdAt }))
        .join('');
}

// ============================================================
//  ПУСТОЕ СОСТОЯНИЕ
// ============================================================

export function emptyAchievementsHtml(text = 'Пока нет ни одного достижения') {
    return `<div class="state-block"><p class="state-block__text">${text}</p></div>`;
}

// ============================================================
//  ПОДПИСЬ «2 достижения»
// ============================================================

export function achievementsCountLabel(count) {
    return `${count} ${plural(count, 'достижение', 'достижения', 'достижений')}`;
}