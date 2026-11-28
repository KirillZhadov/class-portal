// ============================================================
//  LIKES — постановка и снятие лайка
//  Оптимистичный UI: кнопка меняется в тот же кадр,
//  сеть догоняет в фоне. При ошибке — откат.
// ============================================================

import { db } from '../firebase-config.js';
import {
    collection, addDoc, getDocs, query, where, deleteDoc,
    doc, getDoc, updateDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';
import { state } from '../lib/state.js';

// ============================================================
//  ПЕРЕКЛЮЧЕНИЕ ЛАЙКА
//  Возвращает { liked: boolean, count: number } или null
// ============================================================

export async function toggleLike(achievementId) {
    const user = state.currentUser;
    if (!user) {
        alert('Войдите, чтобы ставить лайки');
        return null;
    }

    const achRef = doc(db, 'achievements', achievementId);

    // точный текущий счётчик нужен для возврата корректного числа
    const achSnap = await getDoc(achRef);
    if (!achSnap.exists()) return null;

    const data = achSnap.data();
    if (data.isDeleted) return null;

    if (data.userId === user.uid) {
        alert('Нельзя ставить лайк на своё достижение');
        return null;
    }

    const current = Number(data.likesCount) || 0;

    // ищем свой лайк
    const q = query(
        collection(db, 'likes'),
        where('userId', '==', user.uid),
        where('achievementId', '==', achievementId)
    );
    const snap = await getDocs(q);
    const wasLiked = !snap.empty;

    // записи параллельно: лайк + счётчик
    const writes = [];
    if (wasLiked) {
        snap.docs.forEach((d) => writes.push(deleteDoc(doc(db, 'likes', d.id))));
    } else {
        writes.push(addDoc(collection(db, 'likes'), {
            userId: user.uid,
            achievementId,
            createdAt: serverTimestamp()
        }));
    }

    const nextCount = Math.max(0, current + (wasLiked ? -1 : 1));
    writes.push(updateDoc(achRef, { likesCount: nextCount }));
    await Promise.all(writes);

    // локальные копии
    if (wasLiked) state.userLikesSet.delete(achievementId);
    else state.userLikesSet.add(achievementId);

    if (state.cache && state.cache.achievements) {
        const item = state.cache.achievements.find((x) => x.id === achievementId);
        if (item) item.likesCount = nextCount;
    }

    return { liked: !wasLiked, count: nextCount };
}

// ============================================================
//  ПЕРЕРИСОВКА КНОПКИ
// ============================================================

function paint(btn, liked, count) {
    if (!btn) return;

    btn.classList.toggle('is-liked', liked);
    btn.classList.toggle('is-not-liked', !liked);

    const icon = btn.querySelector('.js-like__icon');
    if (icon) icon.textContent = liked ? '♥' : '♡';

    const cnt = btn.querySelector('.js-like__count');
    if (cnt) {
        const n = Number(count);
        cnt.textContent = String(Number.isFinite(n) ? n : 0);
    }

    btn.setAttribute('aria-label', liked ? 'Убрать лайк' : 'Поставить лайк');
}

// ============================================================
//  ПРИВЯЗКА КНОПОК
//  root — контейнер (по умолчанию весь документ)
//  onChange(liked, count) — необязательный колбэк
// ============================================================

export function bindLikeButtons(root = document, onChange = null) {
    const scope = root || document;

    scope.querySelectorAll('.js-like').forEach((btn) => {
        if (btn.dataset.likeBound === '1') return; // не вешаем дважды
        btn.dataset.likeBound = '1';

        btn.addEventListener('click', async (e) => {
            e.stopPropagation(); // не открываем карточку
            e.preventDefault();

            const id = btn.getAttribute('data-id');
            if (!id) return;
            if (btn.dataset.busy === '1') return; // защита от двойного клика
            btn.dataset.busy = '1';

            // --- 1. снимок текущего состояния ---
            const wasLiked = btn.classList.contains('is-liked');
            const countEl = btn.querySelector('.js-like__count');
            const oldCount = parseInt(countEl ? countEl.textContent : '0', 10) || 0;
            const optimistic = Math.max(0, oldCount + (wasLiked ? -1 : 1));

            // --- 2. мгновенная перекраска (число тоже) ---
            document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                paint(b, !wasLiked, optimistic);
            });

            try {
                const res = await toggleLike(id);

                if (!res) {
                    // сервер отказал (своё достижение, нет прав) — откат
                    document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                        paint(b, wasLiked, oldCount);
                    });
                    return;
                }

                // приводим к тому, что реально записалось
                document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                    paint(b, res.liked, res.count);
                });

                if (typeof onChange === 'function') onChange(res.liked, res.count);
            } catch (err) {
                console.error('Ошибка лайка:', err);
                document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                    paint(b, wasLiked, oldCount);
                });
                alert('Не удалось поставить лайк: ' + (err.code || err.message));
            } finally {
                btn.dataset.busy = '';
            }
        });
    });
}