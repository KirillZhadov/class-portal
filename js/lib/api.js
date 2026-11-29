// ============================================================
//  API — все обращения к Firestore
//  Никакого DOM здесь нет: только данные
// ============================================================

import { db } from '../firebase-config.js';
import {
    collection, addDoc, getDocs, query, where,
    updateDoc, doc, getDoc, serverTimestamp,
    increment, documentId, orderBy, limit
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';

import { state, authorCache, clearCache } from './state.js';
import { getClassDisplayWithQuotes, getClassKey, calcAge } from './utils.js';

// ============================================================
// 1. ПОЛЬЗОВАТЕЛИ
// ============================================================

export async function fetchUserDoc(uid) {
    if (!uid) return null;

    // быстрый путь: документ лежит с id === uid
    try {
        const direct = await getDoc(doc(db, 'users', uid));
        if (direct.exists()) return { id: direct.id, ...direct.data() };
    } catch (e) {
        /* пробуем дальше */
    }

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

// Пользователь по email — для статистики, один запрос вместо сканирования
export async function fetchUserByEmail(email) {
    if (!email) return null;
    const q = query(collection(db, 'users'), where('email', '==', email.trim()));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return { id: snap.docs[0].id, ...snap.docs[0].data() };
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

// Топ достижений: сортировка на сервере, а не в памяти
export async function fetchTopAchievements(count = 10) {
    try {
        const q = query(
            collection(db, 'achievements'),
            where('isDeleted', '==', false),
            orderBy('likesCount', 'desc'),
            limit(count)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (e) {
        // если нет индекса — берём из общего кэша и сортируем локально
        console.warn('Топ без серверной сортировки:', e.message);
        const all = await fetchAchievements();
        return [...all]
            .sort((a, b) => (b.likesCount || 0) - (a.likesCount || 0))
            .slice(0, count);
    }
}

// Последние достижения за период — для ленты
export async function fetchRecentAchievements(count = 20) {
    try {
        const q = query(
            collection(db, 'achievements'),
            where('isDeleted', '==', false),
            orderBy('createdAt', 'desc'),
            limit(count)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (e) {
        console.warn('Лента без серверной сортировки:', e.message);
        const all = await fetchAchievements();
        return [...all]
            .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
            .slice(0, count);
    }
}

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
// 4. АВТОРЫ — пачкой, а не по одному
// ============================================================

const EMPTY_AUTHOR = { name: 'Неизвестно', classDisplay: '', classKey: '' };

function makeAuthor(user) {
    return {
        name: user.fullName || user.firstName || 'Неизвестно',
        classDisplay: user.classLetter ? getClassDisplayWithQuotes(user) : (user.classDisplay || ''),
        classKey: getClassKey(user)
    };
}

export async function fetchAuthors(userIds) {
    const ids = Array.from(new Set((userIds || []).filter(Boolean)));
    if (!ids.length) return {};

    const result = {};
    ids.forEach((id) => {
        if (authorCache[id]) result[id] = authorCache[id];
    });

    const missing = ids.filter((id) => !result[id]);
    if (!missing.length) return result;

    // один запрос на всех: и по documentId (id === uid), и по полю uid
    const chunks = [];
    for (let i = 0; i < missing.length; i += 30) {
        chunks.push(missing.slice(i, i + 30));
    }

    await Promise.all(chunks.map(async (chunk) => {
        try {
            const snap = await getDocs(query(
                collection(db, 'users'),
                where('uid', 'in', chunk)
            ));
            snap.docs.forEach((d) => {
                const user = d.data();
                const info = makeAuthor(user);
                if (user.uid) authorCache[user.uid] = info;
                authorCache[d.id] = info;
            });
        } catch (e) {
            console.warn('Пакетная загрузка авторов не удалась:', e.message);
        }
    }));

    // что осталось — добираем по одному, но параллельно
    const stillMissing = missing.filter((id) => !authorCache[id]);
    await Promise.all(stillMissing.map((id) => fetchAuthor(id)));

    ids.forEach((id) => {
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
        authorCache[userId] = makeAuthor(user);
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

// Имена сразу для списка достижений — одной операцией
export async function attachAuthorNames(achievements) {
    const authors = await fetchAuthors(achievements.map((a) => a.userId));
    return achievements.map((a) => {
        const info = authors[a.userId] || EMPTY_AUTHOR;
        return {
            ...a,
            authorName: info.classDisplay ? `${info.name} (${info.classDisplay})` : info.name
        };
    });
}

// ============================================================
// 5. ПРОСМОТРЫ
// ============================================================

export async function fetchViewedIds(uid) {
    if (!uid) return [];
    try {
        const q = query(collection(db, 'views'), where('userId', '==', uid));
        const snap = await getDocs(q);
        return snap.docs.map((d) => d.data().achievementId);
    } catch (e) {
        console.warn('Просмотры не загружены:', e.message);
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