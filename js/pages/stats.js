// ============================================================
//  STATS — статистика для учителя, администрации и гостя
//  По умолчанию: свой класс + текущий учебный год
// ============================================================

import {
  $id, escapeHtml, hasRole, ROLE_TEACHER, ROLE_MANAGER, ROLE_ADMIN,
  getClassKey, getClassDisplayWithQuotes, formatClassName, buildPeriod,
  studyYearLabel, isInRange, toDate, plural, monthLabel, placeWeight, extractPlace
} from '../lib/utils.js';
import { state } from '../lib/state.js';
import { fetchAchievements, fetchAllUsers, fetchClassList } from '../lib/api.js';
import { showPage, backToMainButtonHtml, bindBackToMain, showLoadingState } from '../ui/layout.js';

// Выбранные фильтры (живут между перерисовками)
let statsClass = null;      // null → взять класс по умолчанию
let statsStudent = '';      // '' → все ученики класса
let statsPeriod = 'year';   // year | month | quarter | all | custom
let statsFrom = '';
let statsTo = '';

// Данные загружаются один раз за сеанс
let statsData = null;

// ============================================================
//  ДОСТУП
// ============================================================

function isGuest() {
  const doc = state.currentUserDoc;
  if (!doc) return false;
  if (doc.isGuest === true) return true;
  return Array.isArray(doc.roles) && doc.roles.includes('guest');
}

function canUseStats() {
  const doc = state.currentUserDoc;
  if (!doc) return false;
  if (isGuest()) return true;
  return hasRole(doc, ROLE_TEACHER) || hasRole(doc, ROLE_MANAGER) || hasRole(doc, ROLE_ADMIN);
}

function isManager() {
  if (isGuest()) return false;
  return hasRole(state.currentUserDoc, ROLE_MANAGER) || hasRole(state.currentUserDoc, ROLE_ADMIN);
}

// ============================================================
//  ГЛАВНАЯ ФУНКЦИЯ
// ============================================================

export async function showStatistics(onBack) {
  if (!canUseStats()) {
    showPage(`
      <div class="state-block">
        <h3 class="state-block__title">Недостаточно прав</h3>
        <p class="state-block__text">Статистика доступна только учителям</p>
      </div>
      ${backToMainButtonHtml()}
    `);
    bindBackToMain(onBack || (() => window.__showMain && window.__showMain()));
    return;
  }

  try {
    if (!statsData) {
      showLoadingState('Подготовка статистики...');

      const [achievements, users] = await Promise.all([
        fetchAchievements(),
        fetchAllUsers()
      ]);

      const realUsers = users.filter((u) => !u.isDeleted && !u.isGuest);

      statsData = {
        achievements,
        users: realUsers,
        classList: buildClassList(realUsers),
        userById: new Map(realUsers.map((u) => [u.uid || u.id, u])),
        achievementById: new Map(achievements.map((a) => [a.id, a]))
      };
    }

    renderStatistics(onBack);
  } catch (e) {
    console.error('Ошибка статистики:', e);
    showPage(`<p class="state-block__text state-block__text--error">Ошибка: ${escapeHtml(e.message)}</p>`);
  }
}

// ============================================================
//  ОТРИСОВКА (без сетевых запросов)
// ============================================================

function renderStatistics(onBack) {
  const { achievements, users, classList, userById } = statsData;

  // Класс по умолчанию: свой, у администрации и гостя — вся школа
  const defaultClass = (isManager() || isGuest()) ? 'all' : (getClassKey(state.currentUserDoc) || 'all');
  const activeClass = statsClass === null ? defaultClass : statsClass;

  const period = buildPeriod(statsPeriod, statsFrom, statsTo);

  const classUsers = activeClass === 'all'
    ? users
    : users.filter((u) => getClassKey(u) === activeClass);

  // Ученики выбранного класса для селекта — только роль student
  const studentList = classUsers
    .filter((u) => !u.isGuest && (!u.role || u.role === 'student'))
    .slice()
    .sort((a, b) => studentName(a).localeCompare(studentName(b), 'ru'));

  const activeStudent = studentList.some((u) => (u.uid || u.id) === statsStudent)
    ? statsStudent
    : '';
  if (activeStudent !== statsStudent) statsStudent = activeStudent;

  const scopeUsers = activeStudent
    ? classUsers.filter((u) => (u.uid || u.id) === activeStudent)
    : classUsers;

  const uidSet = new Set(scopeUsers.map((u) => (u.uid || u.id)));

  const filtered = achievements.filter((a) => {
    if (!uidSet.has(a.userId)) return false;
    return isInRange(a.createdAt, period.from, period.to);
  });

  const classSizes = classList.reduce((acc, c) => acc.set(c.key, c.count), new Map());

  const byUser = countByUser(filtered, userById);
  const byCategory = countByCategory(filtered);
  const byMonth = countByMonth(filtered, period);

  const subtitleStudent = activeStudent
    ? ' · ' + escapeHtml(studentName(userById.get(activeStudent) || {}))
    : '';

  showPage(`
      <h2 class="page-title">Статистика</h2>
      <p class="page-subtitle">${formatClassName(activeClass)}${subtitleStudent} · ${period.label}${statsPeriod === 'year' ? ' ' + studyYearLabel() : ''}</p>

      <div class="stats-filters">
        <label class="stats-filter">
          <span>Класс</span>
          <select id="statsClassSelect" class="field">
            ${(isManager() || isGuest()) ? `<option value="all" ${activeClass === 'all' ? 'selected' : ''}>Вся школа</option>` : ''}
            ${classList.map((c) => `<option value="${escapeHtml(c.key)}" ${c.key === activeClass ? 'selected' : ''}>${escapeHtml(formatClassName(c.key))} (${classSizes.get(c.key) || 0})</option>`).join('')}
          </select>
        </label>

        <label class="stats-filter">
          <span>Ученик</span>
          <select id="statsStudentSelect" class="field">
            <option value="">Все ученики</option>
            ${studentList.map((u) => {
    const id = u.uid || u.id;
    return `<option value="${escapeHtml(id)}" ${id === activeStudent ? 'selected' : ''}>${escapeHtml(studentName(u))}</option>`;
  }).join('')}
          </select>
        </label>

        <label class="stats-filter">
          <span>Период</span>
          <select id="statsPeriodSelect" class="field">
            <option value="year" ${statsPeriod === 'year' ? 'selected' : ''}>Учебный год</option>
            <option value="month" ${statsPeriod === 'month' ? 'selected' : ''}>Этот месяц</option>
            <option value="quarter" ${statsPeriod === 'quarter' ? 'selected' : ''}>Квартал</option>
            <option value="all" ${statsPeriod === 'all' ? 'selected' : ''}>Всё время</option>
            <option value="custom" ${statsPeriod === 'custom' ? 'selected' : ''}>Свой период</option>
          </select>
        </label>
      </div>

      ${statsPeriod === 'custom' ? `
        <div class="stats-filters">
          <label class="stats-filter"><span>С</span>
            <input type="date" id="statsFrom" class="field" value="${escapeHtml(statsFrom)}" /></label>
          <label class="stats-filter"><span>По</span>
            <input type="date" id="statsTo" class="field" value="${escapeHtml(statsTo)}" /></label>
        </div>
      ` : ''}

      <div class="stat-cards">
        <div class="stat-card">
          <span class="stat-card__value">${filtered.length}</span>
          <span class="stat-card__label">${plural(filtered.length, 'достижение', 'достижения', 'достижений')}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__value">${scopeUsers.length}</span>
          <span class="stat-card__label">${plural(scopeUsers.length, 'ученик', 'ученика', 'учеников')}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__value">${scopeUsers.length ? (filtered.length / scopeUsers.length).toFixed(1) : 0}</span>
          <span class="stat-card__label">на ученика</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__value">${byUser.filter((u) => u.count > 0).length}</span>
          <span class="stat-card__label">активных</span>
        </div>
      </div>

      <section class="stats-section">
        <h3 class="stats-section__title">По месяцам</h3>
        ${byMonth.length
      ? `<div class="stats-bars">
              ${byMonth.map((m) => `
                <div class="stats-bar">
                  <div class="stats-bar__col" style="height:${m.height}%"></div>
                  <span class="stats-bar__value">${m.count}</span>
                  <span class="stats-bar__label">${m.label}</span>
                </div>`).join('')}
            </div>`
      : '<p class="state-block__text">Нет данных за период</p>'}
      </section>

      <section class="stats-section">
        <h3 class="stats-section__title">По направлениям</h3>
        ${byCategory.length
      ? byCategory.map((c) => `
              <div class="stats-row">
                <span class="stats-row__name">${escapeHtml(c.name)}</span>
                <span class="stats-row__bar"><span style="width:${c.percent}%"></span></span>
                <span class="stats-row__value">${c.count}</span>
              </div>`).join('')
      : '<p class="state-block__text">Нет данных за период</p>'}
      </section>

      <section class="stats-section">
        <h3 class="stats-section__title">Ученики</h3>
        ${byUser.length
      ? byUser.map((u) => `
              <div class="stats-row">
                <span class="stats-row__name">${escapeHtml(u.name)}</span>
                <span class="stats-row__bar"><span style="width:${u.percent}%"></span></span>
                <span class="stats-row__value">${u.count}</span>
              </div>`).join('')
      : '<p class="state-block__text">Нет данных за период</p>'}
      </section>

      ${backToMainButtonHtml()}
    `);

  bindBackToMain(onBack || (() => window.__showMain && window.__showMain()));

  $id('statsClassSelect')?.addEventListener('change', (e) => {
    statsClass = e.target.value;
    statsStudent = '';
    renderStatistics(onBack);
  });

  $id('statsStudentSelect')?.addEventListener('change', (e) => {
    statsStudent = e.target.value;
    renderStatistics(onBack);
  });

  $id('statsPeriodSelect')?.addEventListener('change', (e) => {
    statsPeriod = e.target.value;
    renderStatistics(onBack);
  });

  $id('statsFrom')?.addEventListener('change', (e) => {
    statsFrom = e.target.value;
    renderStatistics(onBack);
  });

  $id('statsTo')?.addEventListener('change', (e) => {
    statsTo = e.target.value;
    renderStatistics(onBack);
  });
}

// ============================================================
//  ВСПОМОГАТЕЛЬНОЕ
// ============================================================

function studentName(u) {
  return u.fullName || [u.lastName, u.firstName].filter(Boolean).join(' ') || u.firstName || 'Без имени';
}

function buildClassList(users) {
  const map = new Map();
  users.forEach((u) => {
    if (u.isGuest) return;
    const key = getClassKey(u);
    if (!key) return;
    map.set(key, (map.get(key) || 0) + 1);
  });
  return Array.from(map, ([key, count]) => ({ key, count })).sort((a, b) => {
    const na = parseInt(a.key, 10) || 0;
    const nb = parseInt(b.key, 10) || 0;
    if (na !== nb) return na - nb;
    return a.key.localeCompare(b.key);
  });
}

// ============================================================
//  ПОДСЧЁТЫ
// ============================================================

function countByUser(list, userById) {
  const map = new Map();
  list.forEach((a) => {
    const entry = map.get(a.userId) || { uid: a.userId, count: 0 };
    entry.count++;
    map.set(a.userId, entry);
  });

  const arr = Array.from(map.values());
  const max = Math.max(1, ...arr.map((x) => x.count));

  return arr
    .map((x) => {
      const user = userById.get(x.uid);
      const name = user
        ? `${user.fullName || user.firstName || 'Без имени'}`
        : 'Неизвестный ученик';
      return { ...x, name, percent: Math.round((x.count / max) * 100) };
    })
    .sort((a, b) => b.count - a.count);
}

function countByCategory(list) {
  const map = new Map();
  list.forEach((a) => {
    const dir = String(a.category || '').split('/')[0].trim() || 'без категории';
    map.set(dir, (map.get(dir) || 0) + 1);
  });

  const arr = Array.from(map, ([name, count]) => ({ name, count }));
  const max = Math.max(1, ...arr.map((x) => x.count));
  return arr
    .map((x) => ({ ...x, percent: Math.round((x.count / max) * 100) }))
    .sort((a, b) => b.count - a.count);
}

function countByMonth(list, period) {
  const now = new Date();
  const from = period.from || new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const to = period.to || now;

  const months = [];
  const cursor = new Date(from.getFullYear(), from.getMonth(), 1);
  const end = new Date(to.getFullYear(), to.getMonth(), 1);
  while (cursor <= end && months.length < 12) {
    months.push({ label: monthLabel(cursor), count: 0, date: new Date(cursor) });
    cursor.setMonth(cursor.getMonth() + 1);
  }

  const index = new Map(months.map((m) => [m.date.getFullYear() * 12 + m.date.getMonth(), m]));

  list.forEach((a) => {
    const d = toDate(a.createdAt);
    if (!d) return;
    const m = index.get(d.getFullYear() * 12 + d.getMonth());
    if (m) m.count++;
  });

  const max = Math.max(1, ...months.map((m) => m.count));
  return months.map((m) => ({
    label: m.label,
    count: m.count,
    height: m.count ? Math.max(8, Math.round((m.count / max) * 100)) : 2
  }));
}