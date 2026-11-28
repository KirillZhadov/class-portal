// ============================================================
//  FEED — лента новых достижений на главной
// ============================================================

import { $id, escapeHtml } from '../lib/utils.js';
import { state } from '../lib/state.js';
import { fetchAchievements, fetchAuthor, fetchUserLikes } from '../lib/api.js';
import { showAchievement } from '../ui/modal.js';

// ============================================================
//  ЗАГРУЗКА
// ============================================================

export async function loadNewAchievement() {
    const card = $id('newAchievementCard');
    if (!card) return;

    card.innerHTML = '<div class="feed__card-placeholder">Загрузка...</div>';

    try {
        const all = await fetchAchievements();
        const now = new Date();
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

        // берём достижения за последнюю неделю, свежие сверху
        const fresh = all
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

        if (!fresh.length) {
            card.innerHTML = '<div class="feed__card-placeholder">Новых достижений за неделю нет</div>';
            return;
        }

        // подтягиваем авторов
        const authorMap = {};
        await Promise.all(fresh.map(async (a) => {
            if (!authorMap[a.userId]) {
                authorMap[a.userId] = await fetchAuthor(a.userId);
            }
        }));

        card.classList.add('feed__card--list');
        card.innerHTML = fresh.map((a) => {
            const author = authorMap[a.userId] || { name: 'Неизвестно', classDisplay: '' };
            const authorLine = author.classDisplay
                ? `${escapeHtml(author.name)} (${escapeHtml(author.classDisplay)})`
                : escapeHtml(author.name);
            return `
        <article class="feed-item js-open-achievement" data-id="${escapeHtml(a.id)}">
          <h3 class="feed-item__title">${escapeHtml(a.title)}</h3>
          <p class="feed-item__meta">${authorLine}</p>
        </article>
      `;
        }).join('');

        bindOpenHandlers(card);
    } catch (e) {
        console.error('Ошибка загрузки ленты:', e);
        card.innerHTML = `<div class="feed__card-placeholder">Не удалось загрузить ленту</div>`;
    }
}

// ============================================================
//  КЛИК ПО КАРТОЧКЕ
// ============================================================

function bindOpenHandlers(container) {
    container.querySelectorAll('.js-open-achievement').forEach((el) => {
        el.addEventListener('click', () => {
            const id = el.getAttribute('data-id');
            if (id) showAchievement(id, loadNewAchievement);
        });
    });
}

// ============================================================
//  ССЫЛКИ ПОД ЛЕНТОЙ
// ============================================================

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

// ============================================================
//  ОБНОВЛЕНИЕ ЛАЙКОВ ПОСЛЕ ВХОДА
// ============================================================

export async function refreshUserLikes() {
    if (!state.currentUser) return;
    try {
        const likes = await fetchUserLikes(state.currentUser.uid);
        state.userLikesSet = new Set(likes.ids);
    } catch (e) {
        console.warn('Не удалось обновить лайки:', e.message);
    }
}