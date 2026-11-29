// ============================================================
//  FEED — лента новых достижений на главной
// ============================================================

import { $id, escapeHtml, formatDateTime } from '../lib/utils.js';
import { formatCategoryPath } from '../config/categories.js';
import { state } from '../lib/state.js';
import { fetchAchievements, fetchAuthors, fetchUserLikes } from '../lib/api.js';
import { showAchievement } from '../ui/modal.js';

// Состояние ленты: список свежих и текущая карточка
let feedItems = [];
let feedAuthors = {};
let feedIndex = 0;

export async function loadNewAchievement() {
    const card = $id('newAchievementCard');
    if (!card) return;

    card.innerHTML = '<div class="feed__card-placeholder">Загрузка...</div>';

    try {
        const all = await fetchAchievements();
        const now = new Date();
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

        feedItems = all
            .filter((a) => {
                const d = a.createdAt && typeof a.createdAt.toDate === 'function'
                    ? a.createdAt.toDate()
                    : a.createdAt ? new Date(a.createdAt) : null;
                return d && d >= weekAgo;
            })
            .sort((a, b) => {
                const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
                const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
                return db - da;
            });

        if (!feedItems.length) {
            card.classList.remove('feed__card--list');
            card.innerHTML = '<div class="feed__card-placeholder">Новых достижений за неделю нет</div>';
            return;
        }

        feedAuthors = await fetchAuthors(feedItems.map((a) => a.userId));

        // индекс не выходит за пределы после перезагрузки списка
        if (feedIndex >= feedItems.length) feedIndex = 0;

        card.classList.add('feed__card--list');
        renderPreview(card);
    } catch (e) {
        console.error('Ошибка загрузки ленты:', e);
        card.innerHTML = `<div class="feed__card-placeholder">Не удалось загрузить ленту</div>`;
    }
}

// ============================================================
//  ПРЕДПРОСМОТР — одна карточка без описания
// ============================================================

function renderPreview(card) {
    const a = feedItems[feedIndex];
    if (!a) return;

    const author = feedAuthors[a.userId] || { name: 'Неизвестно', classDisplay: '' };
    const authorLine = author.classDisplay
        ? `${escapeHtml(author.name)} (${escapeHtml(author.classDisplay)})`
        : escapeHtml(author.name);

    const liked = state.userLikesSet.has(a.id);
    const total = feedItems.length;
    const prevDisabled = feedIndex === 0 ? 'disabled' : '';
    const nextDisabled = feedIndex === total - 1 ? 'disabled' : '';

    card.innerHTML = `
    <article class="feed-preview" data-id="${escapeHtml(a.id)}">
      <div class="feed-preview__head">
        <span class="feed-preview__counter">${feedIndex + 1} из ${total}</span>
        <button type="button" class="feed-preview__open js-open-full">Читать полностью</button>
      </div>

      <h3 class="feed-preview__title js-open-full">${escapeHtml(a.title)}</h3>

      <p class="feed-preview__author">${authorLine}</p>
      <p class="feed-preview__meta">${escapeHtml(formatCategoryPath(a.category))}</p>
      <p class="feed-preview__date">${formatDateTime(a.createdAt)}</p>

      <div class="feed-preview__actions">
        <button type="button" id="feedLikeBtn" class="like-btn ${liked ? 'like-btn--active' : ''}" data-id="${escapeHtml(a.id)}">
          <span class="like-btn__icon">${liked ? '♥' : '♡'}</span>
          <span class="like-btn__count">${a.likesCount || 0}</span>
        </button>

        <div class="feed-preview__nav">
          <button type="button" class="feed-preview__arrow" id="feedPrevBtn" ${prevDisabled} aria-label="Предыдущее">←</button>
          <button type="button" class="feed-preview__arrow" id="feedNextBtn" ${nextDisabled} aria-label="Следующее">→</button>
        </div>
      </div>
    </article>
  `;

    bindPreviewHandlers(card, a);
}

function bindPreviewHandlers(card, a) {
    // стрелки листают ленту без перезагрузки страницы
    $id('feedPrevBtn')?.addEventListener('click', () => {
        if (feedIndex > 0) {
            feedIndex--;
            renderPreview(card);
        }
    });

    $id('feedNextBtn')?.addEventListener('click', () => {
        if (feedIndex < feedItems.length - 1) {
            feedIndex++;
            renderPreview(card);
        }
    });

    // полное достижение — только по кнопке или заголовку
    card.querySelectorAll('.js-open-full').forEach((el) => {
        el.addEventListener('click', (e) => {
            e.stopPropagation();
            openFull(a.id);
        });
    });

    // лайк прямо из предпросмотра
    $id('feedLikeBtn')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!state.currentUser) return;
        try {
            const { toggleLike } = await import('../lib/api.js');
            const likeDocId = state.userLikesDoc?.[a.id];
            const wasLiked = state.userLikesSet.has(a.id);
            const nowLiked = await toggleLike(a.id, wasLiked, likeDocId);

            if (nowLiked) state.userLikesSet.add(a.id);
            else state.userLikesSet.delete(a.id);

            a.likesCount = Math.max(0, (a.likesCount || 0) + (nowLiked ? 1 : -1));
            renderPreview(card);
        } catch (err) {
            console.error('Ошибка лайка:', err);
        }
    });
}

// Просмотр фиксируется только при открытии полного достижения,
// поэтому карточка не исчезает из ленты от простого листания
function openFull(id) {
    showAchievement(id, () => {
        loadNewAchievement();
    });
}

/**
 * @param {Object} handlers { profile, students, top, statistics }
 */
export function bindFeedLinks(handlers = {}) {
    const map = {
        showProfileLink: handlers.profile,
        showStudentsLink: handlers.students,
        showTopLink: handlers.top,
        showStatisticsLink: handlers.statistics
    };

    Object.entries(map).forEach(([id, fn]) => {
        const el = $id(id);
        if (!el || typeof fn !== 'function') return;
        el.addEventListener('click', (e) => {
            e.preventDefault();
            fn();
        });
    });
}

export async function refreshUserLikes() {
    if (!state.currentUser) return;
    try {
        const likes = await fetchUserLikes(state.currentUser.uid);
        state.userLikesSet = new Set(likes.ids);
    } catch (e) {
        console.warn('Не удалось обновить лайки:', e.message);
    }
}