// ============================================================
//  LIKES — лайк ставится мгновенно, запись уходит в фон
// ============================================================

import { db } from '../firebase-config.js';
import {
    collection, addDoc, getDocs, query, where, deleteDoc,
    doc, updateDoc, serverTimestamp, increment
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';
import { state } from '../lib/state.js';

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

export function toggleLike(achievementId) {
    const user = state.currentUser;
    if (!user) {
        alert('Войдите, чтобы ставить лайки');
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

export function bindLikeButtons(root = document, onChange = null) {
    const scope = root || document;

    scope.querySelectorAll('.js-like').forEach((btn) => {
        if (btn.dataset.likeBound === '1') return;
        btn.dataset.likeBound = '1';

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();

            const id = btn.getAttribute('data-id');
            if (!id) return;

            const wasLiked = btn.classList.contains('is-liked');
            const countEl = btn.querySelector('.js-like__count');
            const oldCount = parseInt(countEl ? countEl.textContent : '0', 10) || 0;
            const nextCount = Math.max(0, oldCount + (wasLiked ? -1 : 1));

            document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                paint(b, !wasLiked, nextCount);
            });

            const res = toggleLike(id);

            if (!res) {
                document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                    paint(b, wasLiked, oldCount);
                });
                return;
            }

            document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                paint(b, res.liked, res.count || nextCount);
            });

            if (typeof onChange === 'function') onChange(res.liked, res.count || nextCount);
        });
    });
}