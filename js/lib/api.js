// ============================================================
//  API — все обращения к Firestore
//  Никакого DOM здесь нет: только данные
// ============================================================

import { db } from '../firebase-config.js';
import {
    collection, addDoc, getDocs, query, where,
    updateDoc, doc, getDoc, serverTimestamp,
    increment, deleteField, documentId
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';

import { state, authorCache, clearCache } from './state.js';
import { getClassDisplayWithQuotes, getClassKey, calcAge } from './utils.js';

// ============================================================
// 1. ПОЛЬЗОВАТЕЛИ
// ============================================================

export async function fetchUserDoc(uid) {
    if (!uid) return null;

    const direct = await getDoc(doc(db, 'users', uid));
    if (direct.exists()) return { id: direct.id, ...direct.data() };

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
        map.set(key, (map.get(key) || 0) + 1);
    });
    return Array.from(map, ([key, count]) => ({ key, count })).sort((a, b) => {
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

export async function fetchUserAchievements(uid) {
    const all = await fetchAchievements();
    return all.filter((a) => a.userId === uid);
}

export async function fetchAchievement(id) {
    const snap = await getDoc(doc(db, 'achievements', id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
}

/**
 * Создаёт достижение.
 * targetUid — кому принадлежит достижение:
 *   null  → текущему пользователю (своё достижение);
 *   uid   → ученику (используется админом на чужом профиле).
 */
export async function addAchievement(title, category, description, targetUid = null) {
    if (!state.currentUser) throw new Error('Нет авторизации');

    const ownerUid = targetUid || state.currentUser.uid;

    const data = {
        title: title.trim(),
        category: category.trim(),
        description: (description || '').trim(),
        userId: ownerUid,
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
// 4. АВТОРЫ (пакетная загрузка с кешем имён)
// ============================================================

const EMPTY_AUTHOR = { name: 'Неизвестно', classDisplay: '', classKey: '' };

function toAuthor(user) {
    if (!user) return EMPTY_AUTHOR;
    return {
        name: user.fullName || user.firstName || 'Неизвестно',
        classDisplay: user.classLetter ? getClassDisplayWithQuotes(user) : (user.classDisplay || ''),
        classKey: getClassKey(user)
    };
}

function cacheAuthor(data) {
    const author = toAuthor(data);
    if (data.id) authorCache[data.id] = author;
    if (data.uid) authorCache[data.uid] = author;
    return author;
}

const CHUNK = 30; // лимит оператора in в Firestore

async function loadChunkByField(field, chunk) {
    const q = query(collection(db, 'users'), where(field, 'in', chunk));
    const snap = await getDocs(q);
    snap.docs.forEach((d) => cacheAuthor({ id: d.id, ...d.data() }));
    return snap.size;
}

export async function fetchAuthors(ids) {
    const uniq = [...new Set((ids || []).filter(Boolean))];
    const result = {};

    const missing = [];
    uniq.forEach((id) => {
        if (authorCache[id]) result[id] = authorCache[id];
        else missing.push(id);
    });

    if (!missing.length) return result;

    for (let i = 0; i < missing.length; i += CHUNK) {
        const chunk = missing.slice(i, i + CHUNK);
        try {
            await loadChunkByField('uid', chunk);
        } catch (e) {
            console.warn('fetchAuthors: поиск по uid не удался', e.message);
        }
    }

    const byDocId = missing.filter((id) => !authorCache[id]);
    for (let i = 0; i < byDocId.length; i += CHUNK) {
        const chunk = byDocId.slice(i, i + CHUNK);
        try {
            await loadChunkByField(documentId(), chunk);
        } catch (e) {
            console.warn('fetchAuthors: поиск по id документа не удался', e.message);
        }
    }

    await Promise.all(
        missing.map(async (id) => {
            if (!authorCache[id]) await fetchAuthor(id);
        })
    );

    uniq.forEach((id) => {
        result[id] = authorCache[id] || EMPTY_AUTHOR;
    });

    return result;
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
        return cacheAuthor(user);
    } catch (e) {
        console.error('Ошибка загрузки автора:', e);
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

// Список id достижений, которые текущий пользователь уже видел
export async function fetchViewedIds() {
    if (!state.currentUser) return [];
    try {
        const q = query(
            collection(db, 'views'),
            where('userId', '==', state.currentUser.uid)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => d.data().achievementId).filter(Boolean);
    } catch (e) {
        console.warn('Не удалось загрузить просмотры:', e.message);
        return [];
    }
}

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