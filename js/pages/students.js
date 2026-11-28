// ============================================================
//  STUDENTS — список учеников
// ============================================================

import { $id, escapeHtml, getClassDisplayWithQuotes, getClassKey, hasRole, ROLE_ADMIN } from '../lib/utils.js';
import { state } from '../lib/state.js';
import { fetchAllUsers, fetchAchievements } from '../lib/api.js';
import { showPage, backToMainButtonHtml, bindBackToMain, showLoadingState } from '../ui/layout.js';
import { showProfile } from './profile.js';

let studentsSort = 'class'; // 'class' | 'name' | 'count'

// ============================================================
//  ПОКАЗ СПИСКА
// ============================================================

export async function showStudents(onBack) {
    showLoadingState('Загрузка списка...');

    try {
        const users = await fetchAllUsers();
        const achievements = await fetchAchievements();

        // сколько достижений у каждого
        const counts = {};
        achievements.forEach((a) => {
            counts[a.userId] = (counts[a.userId] || 0) + 1;
        });

        // активные ученики (не удалённые)
        const active = users.filter((u) => !u.isDeleted);

        showPage(`
      <h2 class="page-title">Список учеников</h2>
      <p class="page-subtitle">Всего: ${active.length}</p>

      <div class="profile__sorts">
        <button class="sort-btn ${studentsSort === 'class' ? 'is-active' : ''}" data-sort="class">По классу</button>
        <button class="sort-btn ${studentsSort === 'name' ? 'is-active' : ''}" data-sort="name">По алфавиту</button>
        <button class="sort-btn ${studentsSort === 'count' ? 'is-active' : ''}" data-sort="count">По достижениям</button>
      </div>

      <div id="studentsList">
        ${renderList(sortUsers(active, counts))}
      </div>
      ${backToMainButtonHtml()}
    `);

        bindBackToMain(onBack || (() => window.__showMain && window.__showMain()));

        document.querySelectorAll('.sort-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                studentsSort = btn.getAttribute('data-sort');
                showStudents(onBack);
            });
        });

        document.querySelectorAll('.js-open-profile').forEach((el) => {
            el.addEventListener('click', () => {
                const uid = el.getAttribute('data-uid');
                if (uid) showProfile(uid, () => showStudents(onBack));
            });
        });
    } catch (e) {
        console.error('Ошибка списка учеников:', e);
        showPage(`<p class="state-block__text state-block__text--error">Ошибка: ${escapeHtml(e.message)}</p>`);
    }
}

// ============================================================
//  РЕНДЕР
// ============================================================

function renderList(users) {
    if (!users.length) {
        return '<div class="state-block"><p class="state-block__text">Учеников пока нет</p></div>';
    }

    return users.map((u) => {
        const classStr = u.classLetter ? getClassDisplayWithQuotes(u) : (u.classDisplay || '—');
        const isTeacher = (u.roles || []).includes('teacher');
        return `
      <div class="user-card js-open-profile" data-uid="${escapeHtml(u.uid || u.id)}">
        <div>
          <h3 class="user-card__name">${escapeHtml(u.fullName || u.firstName || 'Без имени')}</h3>
          <p class="user-card__meta">
            ${escapeHtml(classStr)}${isTeacher ? ' · учитель' : ''}
          </p>
        </div>
        <span class="user-card__count">достижений: ${u._count || 0}</span>
      </div>
    `;
    }).join('');
}

// ============================================================
//  СОРТИРОВКА
// ============================================================

function sortUsers(users, counts) {
    // считаем достижения
    const withCount = users.map((u) => ({
        ...u,
        _count: counts[u.uid || u.id] || 0
    }));

    if (studentsSort === 'name') {
        return withCount.sort((a, b) => {
            const an = (a.fullName || a.firstName || '').toLowerCase();
            const bn = (b.fullName || b.firstName || '').toLowerCase();
            return an.localeCompare(bn, 'ru');
        });
    }

    if (studentsSort === 'count') {
        return withCount.sort((a, b) => b._count - a._count);
    }

    // по классу, затем по фамилии
    return withCount.sort((a, b) => {
        const ka = getClassKey(a);
        const kb = getClassKey(b);
        if (ka !== kb) {
            const na = parseInt(ka, 10) || 0;
            const nb = parseInt(kb, 10) || 0;
            if (na !== nb) return na - nb;
            return ka.localeCompare(kb);
        }
        const an = (a.fullName || a.firstName || '').toLowerCase();
        const bn = (b.fullName || b.firstName || '').toLowerCase();
        return an.localeCompare(bn, 'ru');
    });
}
