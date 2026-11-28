// ============================================================
//  TOP — лучшие достижения по лайкам
// ============================================================

import { escapeHtml, plural } from '../lib/utils.js';
import { formatCategoryPath } from '../config/categories.js';
import { state } from '../lib/state.js';
import { fetchAchievements, fetchAuthor } from '../lib/api.js';
import { showPage, backToMainButtonHtml, bindBackToMain, showLoadingState } from '../ui/layout.js';
import { showAchievement } from '../ui/modal.js';
import { likeButtonHtml } from '../ui/card.js';

const TOP_LIMIT = 10;

// ============================================================
//  ПОКАЗ ТОПА
// ============================================================

export async function showTop(onBack) {
    showLoadingState('Загрузка топа...');

    try {
        const all = await fetchAchievements();

        const top = [...all]
            .filter((a) => (a.likesCount || 0) > 0)
            .sort((a, b) => {
                const diff = (b.likesCount || 0) - (a.likesCount || 0);
                if (diff !== 0) return diff;
                const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
                const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
                return db - da;
            })
            .slice(0, TOP_LIMIT);

        if (!top.length) {
            showPage(`
        <h2 class="page-title">Топ достижений</h2>
        <p class="page-subtitle">Здесь появятся достижения, которые набрали лайки</p>
        <div class="state-block"><p class="state-block__text">Пока никто не оценил ни одного достижения</p></div>
        ${backToMainButtonHtml()}
      `);
            bindBackToMain(onBack || (() => window.__showMain && window.__showMain()));
            return;
        }

        // авторы одним проходом
        const authors = {};
        await Promise.all(top.map(async (a) => {
            if (!authors[a.userId]) authors[a.userId] = await fetchAuthor(a.userId);
        }));

        showPage(`
      <h2 class="page-title">Топ достижений</h2>
      <p class="page-subtitle">${plural(top.length, 'лучшее достижение', 'лучших достижения', 'лучших достижений')} по лайкам</p>
      <div id="topList">
        ${top.map((a, i) => renderTopItem(a, i + 1, authors[a.userId])).join('')}
      </div>
      ${backToMainButtonHtml()}
    `);

        bindBackToMain(onBack || (() => window.__showMain && window.__showMain()));

        document.querySelectorAll('.top-item').forEach((el) => {
            el.addEventListener('click', () => {
                showAchievement(el.getAttribute('data-id'), () => showTop(onBack));
            });
        });

        document.querySelectorAll('.js-like').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation(); // не открываем карточку
                const id = btn.getAttribute('data-id');
                if (id) showAchievement(id, () => showTop(onBack));
            });
        });
    } catch (e) {
        console.error('Ошибка топа:', e);
        showPage(`<p class="state-block__text state-block__text--error">Ошибка: ${escapeHtml(e.message)}</p>`);
    }
}

// ============================================================
//  ЭЛЕМЕНТ ТОПА
// ============================================================

function renderTopItem(a, rank, author) {
    const liked = state.userLikesSet.has(a.id);
    const authorName = author && author.name ? author.name : 'Неизвестно';
    const authorClass = author && author.classDisplay ? ` (${author.classDisplay})` : '';
    const rankClass = rank <= 3 ? ` top-item__rank--${rank}` : '';

    return `
    <article class="top-item" data-id="${escapeHtml(a.id)}">
      <div class="top-item__rank${rankClass}">${rank}</div>
      <div class="top-item__body">
        <h3 class="top-item__title">${escapeHtml(a.title)}</h3>
        <p class="top-item__meta">${escapeHtml(formatCategoryPath(a.category))}</p>
        <p class="top-item__author">${escapeHtml(authorName)}${escapeHtml(authorClass)}</p>
      </div>
      <div class="top-item__likes">
        ${likeButtonHtml(a.id, liked, a.likesCount)}
      </div>
    </article>
  `;
}