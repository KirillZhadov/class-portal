// ============================================================
//  API — все обращения к Firestore
//  Никакого DOM здесь нет: только данные
// ============================================================

import { db } from '../firebase-config.js';
import {
    collection, addDoc, getDocs, query, where,
    updateDoc, doc, getDoc, serverTimestamp,
    increment, deleteField
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';

import { state, authorCache, clearCache } from './state.js';
import { getClassDisplayWithQuotes, getClassKey, calcAge } from './utils.js';

// ============================================================
// 1. ПОЛЬЗОВАТЕЛИ
// ============================================================

// Документ текущего пользователя по uid
export async function fetchUserDoc(uid) {
    const q = query(collection(db, 'users'), where('uid', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return { id: snap.docs[0].id, ...snap.docs[0].data() };
}

// Все пользователи (для списка учеников и статистики)
export async function fetchAllUsers(useCache = true) {
    if (useCache && state.cache.users) return state.cache.users;
    const snap = await getDocs(collection(db, 'users'));
    const users = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.cache.users = users;
    return users;
}

// Пользователи одного класса: fetchUsersByClass('7В')
export async function fetchUsersByClass(classKey) {
    const users = await fetchAllUsers();
    if (!classKey || classKey === 'all') return users;
    return users.filter((u) => getClassKey(u) === classKey);
}

// Список классов школы: [{ key: '7В', count: 12 }, ...]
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

// Обновление профиля (имя, фамилия, класс, дата рождения)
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

// Удаление аккаунта из Firestore (запись помечается удалённой)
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

// Все неудалённые достижения
export async function fetchAchievements(useCache = true) {
    if (useCache && state.cache.achievements) return state.cache.achievements;
    const q = query(collection(db, 'achievements'), where('isDeleted', '==', false));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.cache.achievements = list;
    return list;
}

// Достижения одного пользователя
export async function fetchUserAchievements(uid) {
    const all = await fetchAchievements();
    return all.filter((a) => a.userId === uid);
}

// Одно достижение по id
export async function fetchAchievement(id) {
    const snap = await getDoc(doc(db, 'achievements', id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
}

// Добавление достижения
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

// Редактирование
export async function editAchievement(id, title, category, description) {
    await updateDoc(doc(db, 'achievements', id), {
        title: title.trim(),
        category: category.trim(),
        description: (description || '').trim(),
        updatedAt: serverTimestamp()
    });
    clearCache();
}

// Мягкое удаление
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

// Какие достижения лайкнул пользователь
export async function fetchUserLikes(uid) {
    const q = query(collection(db, 'likes'), where('userId', '==', uid));
    const snap = await getDocs(q);
    const result = { ids: [], docByAchievement: {} };
    snap.docs.forEach((d) => {
        const data = d.data();
        result.ids.push(data.achievementId);
        result.docByAchievement[data.achievementId] = d.id;
    });
    return result;
}

// Поставить или снять лайк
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
// ============================================================

export async function fetchAuthor(userId) {
    if (!userId) return { name: 'Неизвестно', classDisplay: '', classKey: '' };
    if (authorCache[userId]) return authorCache[userId];

    const empty = { name: 'Неизвестно', classDisplay: '', classKey: '' };
    try {
        const user = await fetchUserDoc(userId);
        if (!user) {
            authorCache[userId] = empty;
            return empty;
        }
        authorCache[userId] = {
            name: user.fullName || user.firstName || 'Неизвестно',
            classDisplay: user.classLetter ? getClassDisplayWithQuotes(user) : (user.classDisplay || ''),
            classKey: getClassKey(user)
        };
        return authorCache[userId];
    } catch (e) {
        console.error('Ошибка загрузки автора:', e);
        authorCache[userId] = empty;
        return empty;
    }
}

export async function fetchAuthorName(userId) {
    const author = await fetchAuthor(userId);
    return author.classDisplay ? `${author.name} (${author.classDisplay})` : author.name;
}

// ============================================================
// 5. ПРОСМОТРЫ
// ============================================================

// Пометить достижение просмотренным текущим пользователем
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