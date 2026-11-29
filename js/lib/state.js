// ============================================================
//  СОСТОЯНИЕ ПРИЛОЖЕНИЯ
//  Единственное место, где хранятся «живые» данные пользователя
// ============================================================

export const state = {
    // Firebase Auth
    currentUser: null,        // объект user из auth
    currentUserDoc: null,     // документ из коллекции users (с roles)

    // Навигация
    currentViewType: null,    // 'profile' | 'students' | 'top' | 'statistics' | null
    currentViewUid: null,

    // Лайки текущего пользователя: Set из id достижений
    userLikesSet: new Set(),

    // id документа лайка по achievementId — нужен для снятия лайка
    userLikesDoc: {},

    // Кеш загруженных данных
    cache: {
        achievements: null,     // массив достижений
        users: null,            // массив пользователей
        loadedAt: 0
    }
};

// Автор достижения по id: { name, classDisplay, classKey }
export const authorCache = {};

// ============================================================
//  СБРОС
// ============================================================

export function clearCache() {
    state.cache.achievements = null;
    state.cache.users = null;
    state.cache.loadedAt = 0;
}

export function clearAuthorCache() {
    Object.keys(authorCache).forEach((key) => delete authorCache[key]);
}

// Полный сброс при выходе из аккаунта
export function resetState() {
    state.currentUser = null;
    state.currentUserDoc = null;
    state.currentViewType = null;
    state.currentViewUid = null;
    state.userLikesSet = new Set();
    state.userLikesDoc = {};
    clearCache();
    clearAuthorCache();
}

// ============================================================
//  ХЕЛПЕРЫ
// ============================================================

export function isLoggedIn() {
    return !!state.currentUser;
}

export function isOwnProfile(uid) {
    return !!state.currentUser && state.currentUser.uid === uid;
}

export function markLiked(achievementId) {
    state.userLikesSet.add(achievementId);
}

export function markUnliked(achievementId) {
    state.userLikesSet.delete(achievementId);
}

export function hasLiked(achievementId) {
    return state.userLikesSet.has(achievementId);
}

export function setUserLikes(ids) {
    state.userLikesSet = new Set(ids || []);
}

// Лайки вместе с id документов — вызывать после fetchUserLikes
export function setUserLikesFull(result) {
    state.userLikesSet = new Set(result?.ids || []);
    state.userLikesDoc = result?.docByAchievement || {};
}

// Гость: роль guest или флаг isGuest
export function isGuest() {
    const doc = state.currentUserDoc;
    if (!doc) return false;
    if (doc.isGuest === true) return true;
    return Array.isArray(doc.roles) && doc.roles.includes('guest');
}