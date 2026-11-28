// ============================================================
//  AUTH — вход, регистрация, выход
// ============================================================

import { auth, db } from '../firebase-config.js';
import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js';
import {
    collection, addDoc, query, where, getDocs, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';

import {
    $id, escapeHtml, validateRussianLetter,
    getClassDisplayWithQuotes, calcAge, ROLE_STUDENT
} from '../lib/utils.js';
import { state, resetState } from '../lib/state.js';
import { fetchUserDoc, fetchUserLikes } from '../lib/api.js';
import { showAuthScreen, showAppScreen, showMainContent } from '../ui/layout.js';

// ============================================================
//  ПЕРЕКЛЮЧЕНИЕ ФОРМ
// ============================================================

export function initAuthForms() {
    const showRegister = $id('showRegister');
    const showLogin = $id('showLogin');
    const loginForm = $id('loginForm');
    const registerForm = $id('registerForm');

    if (showRegister) {
        showRegister.addEventListener('click', (e) => {
            e.preventDefault();
            if (loginForm) loginForm.style.display = 'none';
            if (registerForm) registerForm.style.display = 'block';
        });
    }

    if (showLogin) {
        showLogin.addEventListener('click', (e) => {
            e.preventDefault();
            if (registerForm) registerForm.style.display = 'none';
            if (loginForm) loginForm.style.display = 'block';
        });
    }

    // Enter в поле пароля = нажать «Войти»
    $id('loginPassword')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') $id('loginBtn')?.click();
    });
    $id('regPassword')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') $id('registerBtn')?.click();
    });

    $id('loginBtn')?.addEventListener('click', handleLogin);
    $id('registerBtn')?.addEventListener('click', handleRegister);
    $id('logoutBtn')?.addEventListener('click', handleLogout);
}

// ============================================================
//  ВХОД
// ============================================================

async function handleLogin() {
    const btn = $id('loginBtn');
    const email = $id('loginEmail').value.trim();
    const password = $id('loginPassword').value;

    if (!email || !password) {
        alert('Введите email и пароль');
        return;
    }

    setBusy(btn, true, 'Вход...');
    try {
        await signInWithEmailAndPassword(auth, email, password);
        $id('loginPassword').value = '';
    } catch (e) {
        alert(explainAuthError(e));
    } finally {
        setBusy(btn, false, 'Войти');
    }
}

// ============================================================
//  РЕГИСТРАЦИЯ
// ============================================================

async function handleRegister() {
    const btn = $id('registerBtn');
    const firstName = $id('regFirstName').value.trim();
    const lastName = $id('regLastName').value.trim();
    const email = $id('regEmail').value.trim();
    const password = $id('regPassword').value;
    const classNumber = $id('regClassNumber').value.trim();
    const classLetter = $id('regClassLetter').value.trim();
    const birthDate = $id('regBirthDate').value;

    if (!firstName || !lastName || !email || !password) {
        alert('Заполните имя, фамилию, email и пароль');
        return;
    }
    if (password.length < 6) {
        alert('Пароль должен быть от 6 символов');
        return;
    }
    if (!classNumber || !classLetter) {
        alert('Укажите класс и букву');
        return;
    }
    if (!validateRussianLetter(classLetter)) {
        alert('Буква класса должна быть русской (А, Б, В...)');
        return;
    }

    setBusy(btn, true, 'Регистрация...');
    try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);

        const userData = {
            uid: cred.user.uid,
            firstName,
            lastName,
            fullName: `${lastName} ${firstName}`.trim(),
            email,
            classNumber: parseInt(classNumber, 10),
            classLetter: classLetter.toUpperCase(),
            classDisplay: getClassDisplayWithQuotes({
                classNumber: parseInt(classNumber, 10),
                classLetter: classLetter.toUpperCase()
            }),
            roles: [ROLE_STUDENT],
            isDeleted: false,
            createdAt: serverTimestamp()
        };

        const age = calcAge(birthDate);
        if (birthDate) userData.birthDate = birthDate;
        if (age !== null) userData.age = age;

        await addDoc(collection(db, 'users'), userData);
        alert('Регистрация прошла успешно!');
    } catch (e) {
        alert(explainAuthError(e));
    } finally {
        setBusy(btn, false, 'Зарегистрироваться');
    }
}

// ============================================================
//  ВЫХОД
// ============================================================

async function handleLogout() {
    try {
        await signOut(auth);
    } catch (e) {
        alert('Ошибка выхода: ' + e.message);
    }
}

// ============================================================
//  СОСТОЯНИЕ ВХОДА
// ============================================================

/**
 * @param {Function} onLoggedIn  вызывается после входа (загрузить ленту)
 */
export function initAuthState(onLoggedIn) {
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            resetState();
            showAuthScreen();
            return;
        }

        state.currentUser = user;
        showAppScreen();

        try {
            const userDoc = await fetchUserDoc(user.uid);
            state.currentUserDoc = userDoc;

            // Загружаем лайки один раз при входе
            const likes = await fetchUserLikes(user.uid);
            state.userLikesSet = new Set(likes.ids);

            showMainContent();
            if (typeof onLoggedIn === 'function') {
                await onLoggedIn(userDoc);
            }
        } catch (e) {
            console.error('Ошибка загрузки профиля:', e);
            alert('Не удалось загрузить профиль: ' + e.message);
            showMainContent();
        }
    });
}

// ============================================================
//  ВСПОМОГАТЕЛЬНЫЕ
// ============================================================

function setBusy(btn, busy, label) {
    if (!btn) return;
    btn.disabled = busy;
    btn.textContent = label;
}

// Понятные ошибки Firebase вместо технических
function explainAuthError(e) {
    const code = e && e.code ? e.code : '';
    if (code.includes('email-already-in-use')) return 'На этот email уже зарегистрирован аккаунт';
    if (code.includes('invalid-email')) return 'Некорректный email';
    if (code.includes('weak-password')) return 'Слишком простой пароль (минимум 6 символов)';
    if (code.includes('user-not-found')) return 'Пользователь с таким email не найден';
    if (code.includes('wrong-password') || code.includes('invalid-credential')) return 'Неверный пароль';
    if (code.includes('too-many-requests')) return 'Слишком много попыток. Попробуйте позже';
    if (code.includes('network')) return 'Нет соединения с интернетом';
    return 'Ошибка: ' + (e.message || 'неизвестная');
}

// Показать/скрыть ссылку статистики в зависимости от роли
export function applyRoleUi() {
    const statsLink = $id('showStatisticsLink');
    if (!statsLink || !state.currentUserDoc) return;
    const roles = state.currentUserDoc.roles || [];
    const canStat = roles.includes('teacher') || roles.includes('manager') || roles.includes('admin');
    statsLink.style.display = canStat ? '' : 'none';
}