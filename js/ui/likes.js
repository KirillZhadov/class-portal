// ============================================================
//  LIKES — постановка и снятие лайка
// ============================================================

import { db } from '../firebase-config.js';
import {
    collection, addDoc, getDocs, query, where, deleteDoc,
    doc, getDoc, updateDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';
import { state } from '../lib/state.js';

// ============================================================
//  ПЕРЕКЛЮЧЕНИЕ ЛАЙКА
//  Возвращает { liked, count }
// ============================================================

export async function toggleLike(achievementId) {
    const user = state.currentUser;
    if (!user) {
        alert('Войдите, чтобы ставить лайки');
        return null;
    }

    const achRef = doc(db, 'achievements', achievementId);
    const achSnap = await getDoc(achRef);
    if (!achSnap.exists()) return null;

    const data = achSnap.data();
    if (data.isDeleted) return null;

    if (data.userId === user.uid) {
        alert('Нельзя ставить лайк на своё достижение');
        return null;
    }

    const current = data.likesCount || 0;

    const q = query(
        collection(db, 'likes'),
        where('userId', '==', user.uid),
        where('achievementId', '==', achievementId)
    );
    const snap = await getDocs(q);

    // --- лайк уже есть: снимаем ---
    if (!snap.empty) {
        for (const d of snap.docs) {
            await deleteDoc(doc(db, 'likes', d.id));
        }
        const next = Math.max(0, current - 1);
        await updateDoc(achRef, { likesCount: next });
        state.userLikesSet.delete(achievementId);
        return { liked: false, count: next };
    }

    // --- лайка нет: ставим ---
    await addDoc(collection(db, 'likes'), {
        userId: user.uid,
        achievementId,
        createdAt: serverTimestamp()
    });
    const next = current + 1;
    await updateDoc(achRef, { likesCount: next });
    state.userLikesSet.add(achievementId);
    return { liked: true, count: next };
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
    if (cnt) cnt.textContent = count;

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

            btn.disabled = true;
            try {
                const res = await toggleLike(id);
                if (!res) return;

                // обновляем все кнопки этого достижения на странице
                document.querySelectorAll(`.js-like[data-id="${id}"]`).forEach((b) => {
                    paint(b, res.liked, res.count);
                });

                if (typeof onChange === 'function') onChange(res.liked, res.count);
            } catch (err) {
                console.error('Ошибка лайка:', err);
                alert('Не удалось поставить лайк: ' + err.message);
            } finally {
                btn.disabled = false;
            }
        });
    });
}