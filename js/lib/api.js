// ============================================================
//  API — все обращения к Firestore
//  Никакого DOM здесь нет: только данные
// ============================================================

import { db } from '../firebase-config.js';
import {
    collection, addDoc, getDocs, query, where,
    updateDoc, doc, getDoc, serverTimestamp,
    increment, documentId
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';

import { state, authorCache, clearCache } from './state.js';
import { getClassDisplayWithQuotes, getClassKey, calcAge } from './utils.js';

// ============================================================
// 1. ПОЛЬЗОВАТЕЛИ
// ============================================================

// Документ пользователя: сначала прямой getDoc по uid, потом поиск по полю
export async function fetchUserDoc(uid) {
    if (!uid) return null;

    // быстрый путь: документ лежит с id === uid
    try {
        const direct = await getDoc(doc(db, 'users', uid));
        if (direct.exists()) return { id: direct.id, ...direct.data() };
    } catch (e) {
        /* пробуем дальше */
    }

    // второй путь: id документа не совпадает с uid
    const q = query(collection(db, 'users'), where('uid', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return { id: snap.docs[0].id, ...snap.docs[0].data() };
}

export async function fetchAllUsers(useCache = true) {
    if (useCache && state.cache.users) return state.cache.users;
    const snap = await getDocs(collection(db, 'users'));
    const users = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.cache.users = users;
    return users;
}

export async function fetchUsersByClass(classKey) {
    const users = await fetchAllUsers();
    if (!classKey || classKey === 'all') return users;
    return users.filter((u) => getClassKey(u) === classKey);
}

export async function fetchClassList() {
    const users = await fetchAllUsers();
    const map = new Map();
    users.forEach((u) => {
        const key = getClassKey(u);
        if (!key) return;
        const entry = map.get(key) || { key, count: 0 };
        entry.count++;
        map.set(key, entry);
    });
    return Array.from(map.values()).sort((a, b) => {
        const na = parseInt(a.key, 10) || 0;
        const nb = parseInt(b.key, 10) || 0;
        if (na !== nb) return na - nb;
        return a.key.localeCompare(b.key);
    });
}

export async function updateUserProfile(uid, data) {
    const userDoc = await fetchUserDoc(uid);
    if (!userDoc) throw new Error('Пользователь не найден');

    const payload = {
        firstName: data.firstName,
        lastName: data.lastName,
        fullName: `${data.lastName} ${data.firstName}`.trim(),
        classNumber: data.classNumber,
        classLetter: data.classLetter,
        classDisplay: getClassDisplayWithQuotes(data),
        birthDate: data.birthDate || null,
        updatedAt: serverTimestamp()
    };

    const age = calcAge(data.birthDate);
    if (age !== null) payload.age = age;

    await updateDoc(doc(db, 'users', userDoc.id), payload);
    clearCache();
    return payload;
}

export async function deleteUserAccount(uid) {
    const userDoc = await fetchUserDoc(uid);
    if (!userDoc) throw new Error('Пользователь не найден');
    await updateDoc(doc(db, 'users', userDoc.id), {
        isDeleted: true,
        deletedAt: serverTimestamp()
    });
    clearCache();
}

// ============================================================
// 2. ДОСТИЖЕНИЯ
// ============================================================

export async function fetchAchievements(useCache = true) {
    if (useCache && state.cache.achievements) return state.cache.achievements;
    const q = query(collection(db, 'achievements'), where('isDeleted', '==', false));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.cache.achievements = list;
    return list;
}

// Достижения одного пользователя: свой запрос вместо фильтра по всей школе
export async function fetchUserAchievements(uid) {
    if (!uid) return [];

    const cached = state.cache.achievements;
    if (cached) {
        const mine = cached.filter((a) => a.userId === uid);
        if (mine.length) return mine;
    }

    const q = query(
        collection(db, 'achievements'),
        where('userId', '==', uid),
        where('isDeleted', '==', false)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function fetchAchievement(id) {
    const snap = await getDoc(doc(db, 'achievements', id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
}

export async function addAchievement(title, category, description) {
    if (!state.currentUser) throw new Error('Нет авторизации');
    const data = {
        title: title.trim(),
        category: category.trim(),
        description: (description || '').trim(),
        userId: state.currentUser.uid,
        likesCount: 0,
        isDeleted: false,
        createdAt: serverTimestamp()
    };
    const ref = await addDoc(collection(db, 'achievements'), data);
    clearCache();
    return ref.id;
}

export async function editAchievement(id, title, category, description) {
    await updateDoc(doc(db, 'achievements', id), {
        title: title.trim(),
        category: category.trim(),
        description: (description || '').trim(),
        updatedAt: serverTimestamp()
    });
    clearCache();
}

export async function deleteAchievement(id) {
    await updateDoc(doc(db, 'achievements', id), {
        isDeleted: true,
        deletedAt: serverTimestamp()
    });
    clearCache();
}

// ============================================================
// 3. ЛАЙКИ
// ============================================================

export async function fetchUserLikes(uid) {
    const q = query(collection(db, 'likes'), where('userId', '==', uid));
    const snap = await getDocs(q);
    const result = { ids: [], docByAchievement: {} };
    snap.docs.forEach((d) => {
        const data = d.data();
        if (data.isDeleted) return;
        result.ids.push(data.achievementId);
        result.docByAchievement[data.achievementId] = d.id;
    });
    return result;
}

export async function toggleLike(achievementId, liked, likeDocId) {
    if (!state.currentUser) throw new Error('Нет авторизации');

    if (liked && likeDocId) {
        await updateDoc(doc(db, 'likes', likeDocId), {
            isDeleted: true,
            deletedAt: serverTimestamp()
        });
        await updateDoc(doc(db, 'achievements', achievementId), {
            likesCount: increment(-1)
        });
        return false;
    }

    await addDoc(collection(db, 'likes'), {
        achievementId,
        userId: state.currentUser.uid,
        createdAt: serverTimestamp()
    });
    await updateDoc(doc(db, 'achievements', achievementId), {
        likesCount: increment(1)
    });
    return true;
}

// ============================================================
// 4. АВТОРЫ (кеш имён)
//  Один запрос на всех авторов вместо N запросов подряд
// ============================================================

const EMPTY_AUTHOR = { name: 'Неизвестно', classDisplay: '', classKey: '' };

export async function fetchAuthors(userIds) {
    const ids = Array.from(new Set(userIds.filter(Boolean)));
    if (!ids.length) return {};

    const result = {};
    const missing = [];

    ids.forEach((id) => {
        if (authorCache[id]) result[id] = authorCache[id];
        else missing.push(id);
    });

    if (!missing.length) return result;

    // документы с id === uid — читаем пачкой по documentId
    try {
        const q = query(collection(db, 'users'), where(documentId(), 'in', missing.slice(0, 30)));
        const snap = await getDocs(q);
        snap.docs.forEach((d) => {
            const user = d.data();
            const info = {
                name: user.fullName || user.firstName || 'Неизвестно',
                classDisplay: user.classLetter ? getClassDisplayWithQuotes(user) : (user.classDisplay || ''),
                classKey: getClassKey(user)
            };
            authorCache[idFromDoc(d, user)] = info;
            if (user.uid) authorCache[user.uid] = info;
            result[d.id] = info;
            if (user.uid) result[user.uid] = info;
        });
    } catch (e) {
        console.warn('Пакетная загрузка авторов не удалась:', e.message);
    }

    // остальные — по одному, с кешем
    const stillMissing = ids.filter((id) => !result[id] && !authorCache[id]);
    await Promise.all(stillMissing.map(async (id) => {
        const info = await fetchAuthor(id);
        result[id] = info;
    }));

    ids.forEach((id) => {
        if (!result[id]) result[id] = authorCache[id] || EMPTY_AUTHOR;
    });

    return result;
}

function idFromDoc(d, data) {
    return data.uid || d.id;
}

export async function fetchAuthor(userId) {
    if (!userId) return EMPTY_AUTHOR;
    if (authorCache[userId]) return authorCache[userId];

    try {
        const user = await fetchUserDoc(userId);
        if (!user) {
            authorCache[userId] = EMPTY_AUTHOR;
            return EMPTY_AUTHOR;
        }
        authorCache[userId] = {
            name: user.fullName || user.firstName || 'Неизвестно',
            classDisplay: user.classLetter ? getClassDisplayWithQuotes(user) : (user.classDisplay || ''),
            classKey: getClassKey(user)
        };
        return authorCache[userId];
    } catch (e) {
        console.error('Ошибка загрузки автора:', e);
        authorCache[userId] = EMPTY_AUTHOR;
        return EMPTY_AUTHOR;
    }
}

export async function fetchAuthorName(userId) {
    const author = await fetchAuthor(userId);
    return author.classDisplay ? `${author.name} (${author.classDisplay})` : author.name;
}

// ============================================================
// 5. ПРОСМОТРЫ
// ============================================================

export async function markAsViewed(achievementId) {
    if (!state.currentUser) return;
    try {
        const q = query(
            collection(db, 'views'),
            where('userId', '==', state.currentUser.uid),
            where('achievementId', '==', achievementId)
        );
        const snap = await getDocs(q);
        if (snap.empty) {
            await addDoc(collection(db, 'views'), {
                userId: state.currentUser.uid,
                achievementId,
                viewedAt: serverTimestamp()
            });
        }
    } catch (e) {
        console.warn('Просмотр не записан:', e.message);
    }
}