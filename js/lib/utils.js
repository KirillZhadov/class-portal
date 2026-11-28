// ============================================================
//  УТИЛИТЫ: роли, классы, даты, учебный год
//  Ни от чего не зависят — можно импортировать везде
// ============================================================

// ============================================================
// 1. РОЛИ
// ============================================================
export const ROLE_STUDENT = 'student';
export const ROLE_TEACHER = 'teacher';
export const ROLE_MANAGER = 'manager';   // администрация: завуч, директор
export const ROLE_ADMIN = 'admin';       // технический суперпользователь

export const STAT_ROLES = [ROLE_TEACHER, ROLE_MANAGER, ROLE_ADMIN];
export const ALL_ROLES = [ROLE_STUDENT, ROLE_TEACHER, ROLE_MANAGER, ROLE_ADMIN];

export const ROLE_LABELS = {
    student: 'Ученик',
    teacher: 'Учитель',
    manager: 'Администрация',
    admin: 'Администратор'
};

export function hasRole(userDoc, roleName) {
    if (!userDoc || !Array.isArray(userDoc.roles)) return false;
    return userDoc.roles.includes(roleName);
}

export function canSeeStatistics(userDoc) {
    return STAT_ROLES.some((r) => hasRole(userDoc, r));
}

// Учитель по умолчанию смотрит свой класс,
// администрация — всю школу
export function getDefaultStatsClass(userDoc) {
    if (!userDoc) return 'all';
    if (hasRole(userDoc, ROLE_MANAGER) || hasRole(userDoc, ROLE_ADMIN)) return 'all';
    return getClassKey(userDoc) || 'all';
}

// ============================================================
// 2. КЛАСС
// ============================================================

// 7 + В  →  7"В"
export function getClassDisplayWithQuotes(user) {
    const num = user.classNumber || '';
    const letter = user.classLetter || '';
    return letter ? `${num}"${letter}"` : `${num}${letter}`;
}

// 7 + В  →  7В   (ключ для группировки и фильтров)
export function getClassKey(user) {
    if (!user) return '';
    if (user.classNumber && user.classLetter) {
        return `${user.classNumber}${user.classLetter}`;
    }
    return user.classDisplay || '';
}

// «7В»  →  { number: 7, letter: 'В' }
export function parseClassKey(classKey) {
    const match = String(classKey || '').match(/^(\d{1,2})\s*([А-ЯЁ])?$/i);
    if (!match) return { number: null, letter: '' };
    return {
        number: parseInt(match[1], 10),
        letter: match[2] ? match[2].toUpperCase() : ''
    };
}

export function validateRussianLetter(letter) {
    return /^[А-ЯЁ]$/i.test(String(letter || ''));
}

// «7В» → «7 «В» класс» для заголовков статистики
export function formatClassName(classKey) {
    const { number, letter } = parseClassKey(classKey);
    if (!number) return 'все классы';
    return letter ? `${number} «${letter}» класс` : `${number} класс`;
}

// ============================================================
// 3. HTML И СТРОКИ
// ============================================================
export function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
}

export function $$(selector) {
    return document.querySelector(selector);
}

export function $id(id) {
    return document.getElementById(id);
}

// Склонение: 1 достижение / 2 достижения / 5 достижений
export function plural(count, one, few, many) {
    const n = Math.abs(count) % 100;
    const n1 = n % 10;
    if (n > 10 && n < 20) return many;
    if (n1 > 1 && n1 < 5) return few;
    if (n1 === 1) return one;
    return many;
}

// ============================================================
// 4. ДАТЫ
// ============================================================

// Firestore Timestamp → Date (или null)
export function toDate(value) {
    if (!value) return null;
    if (typeof value.toDate === 'function') return value.toDate();
    if (typeof value === 'object' && typeof value.seconds === 'number') {
        return new Date(value.seconds * 1000);
    }
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
}

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн',
    'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

const MONTHS_NOM = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
    'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

// 28 ноя 2026
export function formatDate(value) {
    const d = toDate(value);
    if (!d) return '';
    return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

// 28 ноября 2026
export function formatDateLong(value) {
    const d = toDate(value);
    if (!d) return '';
    return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;
}

// 28 ноя 2026, 14:05
export function formatDateTime(value) {
    const d = toDate(value);
    if (!d) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${formatDate(d)}, ${hh}:${mm}`;
}

// «сегодня», «вчера», «5 дней назад», иначе дата
export function formatRelative(value) {
    const d = toDate(value);
    if (!d) return '';
    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfThat = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diffDays = Math.round((startOfToday - startOfThat) / dayMs);

    if (diffDays === 0) return 'сегодня';
    if (diffDays === 1) return 'вчера';
    if (diffDays > 1 && diffDays < 7) return `${diffDays} ${plural(diffDays, 'день', 'дня', 'дней')} назад`;
    return formatDate(d);
}

// Возраст по дате рождения (строка '2013-04-20')
export function calcAge(birthDateStr) {
    if (!birthDateStr) return null;
    const birth = new Date(birthDateStr);
    if (isNaN(birth.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age < 0 || age > 120 ? null : age;
}

// «13 лет»
export function formatAge(birthDateStr) {
    const age = calcAge(birthDateStr);
    if (age === null) return '';
    return `${age} ${plural(age, 'год', 'года', 'лет')}`;
}

// ============================================================
// 5. УЧЕБНЫЙ ГОД
// ============================================================

// 1 сентября текущего учебного года
export function studyYearStart(now = new Date()) {
    const year = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    return new Date(year, 8, 1, 0, 0, 0, 0);
}

// 31 августа, следующего года
export function studyYearEnd(now = new Date()) {
    const start = studyYearStart(now);
    return new Date(start.getFullYear() + 1, 7, 31, 23, 59, 59, 999);
}

// «2026–2027»
export function studyYearLabel(now = new Date()) {
    const start = studyYearStart(now).getFullYear();
    return `${start}–${start + 1}`;
}

export function isInStudyYear(value, now = new Date()) {
    const d = toDate(value);
    if (!d) return false;
    return d >= studyYearStart(now) && d <= studyYearEnd(now);
}

export function isInRange(value, from, to) {
    const d = toDate(value);
    if (!d) return false;
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
}

// Готовые периоды для выпадающего списка статистики
export function buildPeriod(periodKey, customFrom, customTo) {
    const now = new Date();
    if (periodKey === 'year') {
        return { from: studyYearStart(now), to: studyYearEnd(now), label: 'учебный год' };
    }
    if (periodKey === 'month') {
        return {
            from: new Date(now.getFullYear(), now.getMonth(), 1),
            to: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
            label: MONTHS_NOM[now.getMonth()]
        };
    }
    if (periodKey === 'quarter') {
        const startMonth = Math.floor(now.getMonth() / 3) * 3;
        return {
            from: new Date(now.getFullYear(), startMonth, 1),
            to: new Date(now.getFullYear(), startMonth + 3, 0, 23, 59, 59, 999),
            label: 'квартал'
        };
    }
    if (periodKey === 'all') {
        return { from: null, to: null, label: 'всё время' };
    }
    if (periodKey === 'custom') {
        const from = customFrom ? new Date(customFrom) : null;
        const to = customTo ? new Date(customTo) : null;
        if (to) to.setHours(23, 59, 59, 999);
        return { from, to, label: 'выбранный период' };
    }
    // по умолчанию — учебный год
    return { from: studyYearStart(now), to: studyYearEnd(now), label: 'учебный год' };
}

// Подпись месяца для графика: «сен», «окт»...
export function monthLabel(date) {
    return MONTHS_SHORT[date.getMonth()];
}

// ============================================================
// 6. РЕЗУЛЬТАТЫ
// ============================================================
// «золото» → 3, «серебро» → 2, «бронза» → 1, «участник» → 0
export function placeWeight(place) {
    const p = String(place || '').toLowerCase();
    if (p.includes('золото') || p.includes('1 место')) return 3;
    if (p.includes('серебро') || p.includes('2 место')) return 2;
    if (p.includes('бронза') || p.includes('3 место')) return 1;
    return 0;
}

// Достаёт последний сегмент пути — это и есть результат
export function extractPlace(categoryStr) {
    if (!categoryStr) return '';
    const parts = String(categoryStr).split('/').filter(Boolean);
    return parts.length ? parts[parts.length - 1].trim() : '';
}