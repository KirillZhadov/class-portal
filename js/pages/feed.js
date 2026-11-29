// ============================================================
//  FEED — лента новых достижений на главной
//  Свёрнуто: название + счётчик. Клик → предпросмотр со стрелками.
//  Просмотр ставится при показе предпросмотра — достижение уходит из ленты.
// ============================================================

import { $id, escapeHtml, formatDateTime } from '../lib/utils.js';
import { formatCategoryPath } from '../config/categories.js';
import { state } from '../lib/state.js';
import {
    fetchAchievements, fetchAuthors, fetchUserLikes,
    fetchViewedIds, markAsViewed, toggleLike
} from '../lib/api.js';
import { showAchievement } from '../ui/modal.js';

let feedItems = [];
let feedAuthors = {};
let viewedIds = new Set();

// ============================================================
//  СВЁРНУТАЯ КАРТОЧКА
// ============================================================

export async function loadNewAchievement() {
    const card = $id('newAchievementCard');
    if (!card) return;

    card.classList.remove('feed__card--open');
    card.innerHTML = '<div class="feed__card-placeholder">Загрузка...</div>';

    try {
        const [all, viewed] = await Promise.all([
            fetchAchievements(),
            fetchViewedIds().catch(() => [])
        ]);
        viewedIds = new Set(viewed);

        const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

        feedItems = all
            .filter((a) => {
                const d = toDate(a.createdAt);
                return d && d >= weekAgo && !viewedIds.has(a.id);
            })
            .sort((x, y) => toDate(y.createdAt) - toDate(x.createdAt));

        if (!feedItems.length) {
            card.style.cursor = 'default';
            card.onclick = null;
            card.innerHTML = '<div class="feed__card-placeholder">Новых достижений за неделю нет</div>';
            return;
        }

        feedAuthors = await fetchAuthors(feedItems.map((a) => a.userId));

        card.style.cursor = 'pointer';
        card.innerHTML = `
      <div class="feed-preview__head">
        <span class="feed-preview__counter">${feedItems.length} ${plural(feedItems.length, 'новое достижение', 'новых достижения', 'новых достижений')}</span>
        <span class="feed-preview__open">Смотреть →</span>
      </div>
      <h3 class="feed-preview__title">${escapeHtml(feedItems[0].title)}</h3>
      <p class="feed-preview__meta">${authorLine(feedItems[0].userId)}</p>
    `;

        card.onclick = () => openPreview(card);
    } catch (e) {
        console.error('Ошибка загрузки ленты:', e);
        card.innerHTML = '<div class="feed__card-placeholder">Не удалось загрузить ленту</div>';
    }
}

// ============================================================
//  ПРЕДПРОСМОТР СО СТРЕЛКАМИ
// ============================================================

let previewIndex = 0;

async function openPreview(card) {
    if (!feedItems.length) return;

    card.onclick = null;
    card.classList.add('feed__card--open');
    card.style.cursor = 'default';

    if (previewIndex >= feedItems.length) previewIndex = 0;
    await drawPreview(card);
}

async function drawPreview(card) {
    const a = feedItems[previewIndex];
    if (!a) return;

    // просмотр сразу при показе предпросмотра
    if (!viewedIds.has(a.id)) {
        viewedIds.add(a.id);
        markAsViewed(a.id).catch(() => { });
    }

    const liked = state.userLikesSet.has(a.id);

    card.innerHTML = `
    <div class="feed-preview">
      <div class="feed-preview__head">
        <span class="feed-preview__counter">${previewIndex + 1} из ${feedItems.length}</span>
        <button type="button" class="feed-preview__open" id="feedOpenFull">Читать полностью</button>
      </div>
      <h3 class="feed-preview__title" id="feedTitle">${escapeHtml(a.title)}</h3>
      <p class="feed-preview__author">${authorLine(a.userId)}</p>
      <p class="feed-preview__meta">${escapeHtml(formatCategoryPath(a.category))}</p>
      <p class="feed-preview__date">${formatDateTime(a.createdAt)}</p>
      <div class="feed-preview__actions">
        <button type="button" class="js-like ${liked ? 'is-liked' : 'is-not-liked'}" data-id="${escapeHtml(a.id)}">
          <span class="js-like__icon">${liked ? '♥' : '♡'}</span>
          <span class="js-like__count">${a.likesCount || 0}</span>
        </button>
        <div class="feed-preview__nav">
          <button type="button" class="feed-preview__arrow" id="feedPrevBtn" ${previewIndex === 0 ? 'disabled' : ''}>←</button>
          <button type="button" class="feed-preview__arrow" id="feedNextBtn" ${previewIndex === feedItems.length - 1 ? 'disabled' : ''}>→</button>
        </div>
      </div>
    </div>
  `;

    $id('feedPrevBtn')?.addEventListener('click', async () => {
        if (previewIndex > 0) {
            previewIndex--;
            await drawPreview(card);
        }
    });

    $id('feedNextBtn')?.addEventListener('click', async () => {
        if (previewIndex < feedItems.length - 1) {
            previewIndex++;
            await drawPreview(card);
        }
    });

    const openFull = () => showAchievement(a.id, () => loadNewAchievement());
    $id('feedOpenFull')?.addEventListener('click', openFull);
    $id('feedTitle')?.addEventListener('click', openFull);

    card.querySelector('.js-like')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!state.currentUser) return;
        try {
            const wasLiked = state.userLikesSet.has(a.id);
            const likeDocId = state.userLikesDoc ? state.userLikesDoc[a.id] : null;
            const nowLiked = await toggleLike(a.id, wasLiked, likeDocId);

            if (nowLiked) state.userLikesSet.add(a.id);
            else state.userLikesSet.delete(a.id);

            a.likesCount = Math.max(0, (a.likesCount || 0) + (nowLiked ? 1 : -1));
            await drawPreview(card);
        } catch (err) {
            console.error('Ошибка лайка:', err);
        }
    });
}

// ============================================================
//  ВСПОМОГАТЕЛЬНОЕ
// ============================================================

function toDate(ts) {
    if (!ts) return null;
    const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
    return isNaN(d) ? null : d;
}

function plural(n, one, few, many) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
}

function authorLine(userId) {
    const author = feedAuthors[userId];
    if (!author) return 'Неизвестно';
    const name = escapeHtml(author.name || 'Неизвестно');
    return author.classDisplay
        ? `${name} (${escapeHtml(author.classDisplay)})`
        : name;
}

// ============================================================
//  ССЫЛКИ И ЛАЙКИ
// ============================================================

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