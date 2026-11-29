// ============================================================
//  LIKES — лайк ставится мгновенно, запись уходит в фон
// ============================================================

import { db } from '../firebase-config.js';
import {
    collection, addDoc, getDocs, query, where, deleteDoc,
    doc, getDoc, updateDoc, serverTimestamp, increment
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';
import { state } from '../lib/state.js';

// ============================================================
//  АВТОР ДОСТИЖЕНИЯ — из кэша, без ожидания сети
// ============================================================

function getAuthorFromCache(achievementId) {
    const cached = (state.cache && state.cache.achievements) || [];
    const item = cached.find((x) => x.id === achievementId);
    return item ? item.userId : null;
}

async function getAuthor(achievementId) {
    const fromCache = getAuthorFromCache(achievementId);
    if (fromCache) return fromCache;

    // локальная копия Firestore отвечает мгновенно, если кэш прогрет
    try {
        const snap = await getDoc(doc(db, 'achievements', achievementId));
        return snap.exists() ? snap.data().userId : null;
    } catch (e) {
        return null;
    }
}

// ============================================================
//  СИНХРОНИЗАЦИЯ С БАЗОЙ
// ============================================================

function syncLike(achievementId, liked, delta) {
    const user = state.currentUser;
    if (!user) return;

    const achRef = doc(db, 'achievements', achievementId);
    const tasks = [updateDoc(achRef, { likesCount: increment(delta) })];

    if (liked) {
        tasks.push(addDoc(collection(db, 'likes'), {
            userId: user.uid,
            achievementId,
            createdAt: serverTimestamp()
        }));
    } else {
        const q = query(
            collection(db, 'likes'),
            where('userId', '==', user.uid),
            where('achievementId', '==', achievementId)
        );
        tasks.push(
            getDocs(q).then((snap) => {
                snap.docs.forEach((d) => deleteDoc(doc(db, 'likes', d.id)));
            })
        );
    }

    Promise.all(tasks).catch((err) => {
        console.error('Ошибка синхронизации лайка:', err);
        if (liked) state.userLikesSet.delete(achievementId);
        else state.userLikesSet.add(achievementId);

        const cached = (state.cache.achievements || []).find((x) => x.id === achievementId);
        if (cached) cached.likesCount = Math.max(0, (cached.likesCount || 0) - delta);
    });
}

// ============================================================
//  ПЕРЕКЛЮЧЕНИЕ
// ============================================================

export async function toggleLike(achievementId) {
    const user = state.currentUser;
    if (!user) {
        alert('Войдите, чтобы ставить лайки');
        return null;
    }

    const authorId = await getAuthor(achievementId);
    if (authorId && authorId === user.uid) {
        alert('Нельзя ставить лайк на своё достижение');
        return null;
    }

    const wasLiked = state.userLikesSet.has(achievementId);
    const liked = !wasLiked;
    const delta = liked ? 1 : -1;

    if (liked) state.userLikesSet.add(achievementId);
    else state.userLikesSet.delete(achievementId);

    const cached = (state.cache.achievements || []).find((x) => x.id === achievementId);
    let count = 0;
    if (cached) {
        count = Math.max(0, (cached.likesCount || 0) + delta);
        cached.likesCount = count;
    }

    syncLike(achievementId, liked, delta);

    return { liked, count };
}

// ============================================================
//  ПЕРЕРИСОВКА
// ============================================================

function paint(btn, liked, count) {
    if (!btn) return;

    btn.classList.toggle('is-liked', liked);
    btn.classList.toggle('is-not-liked', !liked);

    const icon = btn.querySelector('.js-like__icon');
    if (icon) icon.textContent = liked ? '♥' : '♡';

    const cnt = btn.querySelector('.js-like__count');
    if (cnt && Number.isFinite(Number(count))) {
        cnt.textContent = String(Math.max(0, Number(count)));
    }

    btn.setAttribute('aria-label', liked ? 'Убрать лайк' : 'Поставить лайк');
}

// ============================================================
//  ПРИВЯЗКА КНОПОК
// ============================================================

export function bindLikeButtons(root = document, onChange = null) {
    const scope = root || document;

    scope.querySelectorAll('.js-like').forEach((btn) => {
        if (btn.dataset.likeBound === '1') return;
        btn.dataset.likeBound = '1';

        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            e.preventDefault();

            const id = btn.getAttribute('data-id');
            if (!id) return;
            if (btn.dataset.busy === '1') return;
            btn.dataset.busy = '1';

            const wasLiked = btn.classList.contains('is-liked');
            const countEl = btn.querySelector('.js-like__count');
            const oldCount = parseInt(countEl ? countEl.textContent : '0', 10) || 0;
            const nextCount = Math.max(0, oldCount + (wasLiked ? -1 : 1));

            // мгновенная перекраска
            document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                paint(b, !wasLiked, nextCount);
            });

            try {
                const res = await toggleLike(id);

                if (!res) {
                    // отказано — откат
                    document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                        paint(b, wasLiked, oldCount);
                    });
                    return;
                }

                document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                    paint(b, res.liked, res.count || nextCount);
                });

                if (typeof onChange === 'function') onChange(res.liked, res.count || nextCount);
            } finally {
                btn.dataset.busy = '';
            }
        });
    });
}