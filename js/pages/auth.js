// ============================================================
//  AUTH — вход, регистрация, выход, гостевой режим
// ============================================================

import { auth, db } from '../firebase-config.js';
import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    onAuthStateChanged,
    signOut,
    signInAnonymously
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js';
import {
    collection, addDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';

import {
    $id, validateRussianLetter,
    getClassDisplayWithQuotes, calcAge, ROLE_STUDENT
} from '../lib/utils.js';
import { state, resetState, setUserLikesFull } from '../lib/state.js';
import { fetchUserDoc, fetchUserLikes } from '../lib/api.js';
import { showAuthScreen, showAppScreen, showMainContent } from '../ui/layout.js';

// ============================================================
//  ГОСТЕВОЙ РЕЖИМ
//  ?guest=1 в адресе, либо #guest в хэше
// ============================================================

export function isGuestLink() {
    const params = new URLSearchParams(location.search);
    return params.get('guest') === '1' || location.hash === '#guest';
}

function markGuestSession(on) {
    try {
        if (on) sessionStorage.setItem('guestSession', '1');
        else sessionStorage.removeItem('guestSession');
    } catch (e) { /* приватный режим браузера */ }
}

async function ensureGuestDoc(user) {
    const existing = await fetchUserDoc(user.uid);
    if (existing) return existing;

    const shortId = user.uid.slice(-4).toUpperCase();
    const data = {
        uid: user.uid,
        firstName: 'Гость',
        lastName: `№${shortId}`,
        fullName: `Гость №${shortId}`,
        email: '',
        classNumber: null,
        classLetter: '',
        classDisplay: '',
        roles: ['guest'],
        isGuest: true,
        isDeleted: false,
        createdAt: serverTimestamp()
    };
    const ref = await addDoc(collection(db, 'users'), data);
    return { id: ref.id, ...data };
}

// ============================================================
//  ПОКАЗ / СКРЫТИЕ ПАРОЛЯ
// ============================================================

function initPasswordToggles() {
    document.querySelectorAll('.password-toggle').forEach((btn) => {
        if (btn.dataset.bound === '1') return;
        btn.dataset.bound = '1';

        btn.addEventListener('click', () => {
            const input = $id(btn.dataset.target);
            if (!input) return;

            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            btn.classList.toggle('is-visible', show);
            btn.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
            btn.setAttribute('title', show ? 'Скрыть пароль' : 'Показать пароль');

            // курсор остаётся в конце — удобно проверять набранное
            try {
                const end = input.value.length;
                input.setSelectionRange(end, end);
            } catch (e) { /* некоторые браузеры не дают */ }

            input.focus();
        });
    });
}

// ============================================================
//  ПЕРЕКЛЮЧЕНИЕ ФОРМ
// ============================================================

export function initAuthForms() {
    const showRegister = $id('showRegister');
    const showLogin = $id('showLogin');
    const loginForm = $id('loginForm');
    const registerForm = $id('registerForm');

    initPasswordToggles();

    if (showRegister) {
        showRegister.addEventListener('click', (e) => {
            e.preventDefault();
            if (loginForm) loginForm.style.display = 'none';
            if (registerForm) registerForm.style.display = 'block';
            resetPasswordToggles();
        });
    }

    if (showLogin) {
        showLogin.addEventListener('click', (e) => {
            e.preventDefault();
            if (registerForm) registerForm.style.display = 'none';
            if (loginForm) loginForm.style.display = 'block';
            resetPasswordToggles();
        });
    }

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

function resetPasswordToggles() {
    document.querySelectorAll('.password-toggle').forEach((btn) => {
        const input = $id(btn.dataset.target);
        if (input) input.type = 'password';
        btn.classList.remove('is-visible');
        btn.setAttribute('aria-label', 'Показать пароль');
        btn.setAttribute('title', 'Показать пароль');
    });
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
        markGuestSession(false);
        await signInWithEmailAndPassword(auth, email, password);
        const passField = $id('loginPassword');
        if (passField) passField.value = '';
        resetPasswordToggles();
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
        markGuestSession(false);
        resetPasswordToggles();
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
        markGuestSession(false);
        resetPasswordToggles();
        await signOut(auth);
    } catch (e) {
        alert('Ошибка выхода: ' + e.message);
    }
}

// ============================================================
//  СОСТОЯНИЕ ВХОДА
// ============================================================

let guestBusy = false;

export function initAuthState(onLoggedIn) {
    onAuthStateChanged(auth, async (user) => {

        if (user && user.isAnonymous && !isGuestLink()) {
            if (guestBusy) return;
            guestBusy = true;
            try {
                markGuestSession(false);
                await signOut(auth);
            } catch (e) {
                console.error('Не удалось выйти из гостевого режима:', e);
            } finally {
                guestBusy = false;
            }
            return;
        }

        if (!user) {
            if (isGuestLink()) {
                if (guestBusy) return;
                guestBusy = true;
                try {
                    await signInAnonymously(auth);
                    markGuestSession(true);
                } catch (e) {
                    console.error('Гостевой вход не удался:', e);
                    alert('Гостевой вход: ' + (e.code || e.message));
                    resetState();
                    showAuthScreen();
                } finally {
                    guestBusy = false;
                }
                return;
            }

            markGuestSession(false);
            resetState();
            showAuthScreen();
            initPasswordToggles();
            return;
        }

        state.currentUser = user;
        showAppScreen();

        try {
            const isAnon = user.isAnonymous
                || !!user.providerData.find((p) => p.providerId === 'anonymous');

            let userDoc = await fetchUserDoc(user.uid);

            if (isAnon) {
                userDoc = await ensureGuestDoc(user);
                markGuestSession(true);
                if (!userDoc.isGuest) userDoc.isGuest = true;
                if (!Array.isArray(userDoc.roles) || !userDoc.roles.length) {
                    userDoc.roles = ['guest'];
                }
            }

            state.currentUserDoc = userDoc;

            const likes = await fetchUserLikes(user.uid);
            setUserLikesFull(likes);

            applyRoleUi(userDoc);
            showMainContent();

            if (typeof onLoggedIn === 'function') {
                await onLoggedIn(userDoc);
            }
        } catch (e) {
            console.error('Ошибка загрузки профиля:', e);
            applyRoleUi({ isGuest: true, roles: ['guest'] });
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

function explainAuthError(e) {
    const code = e && e.code ? e.code : '';
    if (code.includes('email-already-in-use')) return 'На этот email уже зарегистрирован аккаунт';
    if (code.includes('invalid-email')) return 'Некорректный email';
    if (code.includes('weak-password')) return 'Слишком простой пароль (минимум 6 символов)';
    if (code.includes('user-not-found')) return 'Пользователь с таким email не найден';
    if (code.includes('wrong-password') || code.includes('invalid-credential')) return 'Неверный пароль';
    if (code.includes('too-many-requests')) return 'Слишком多 попыток. Попробуйте позже';
    if (code.includes('network')) return 'Нет соединения с интернетом';
    if (code.includes('admin-restricted-operation')) return 'Гостевой вход выключен в настройках Firebase';
    return 'Ошибка: ' + (e.message || 'неизвестная');
}

// ============================================================
//  ВИДИМОСТЬ ПО РОЛИ
// ============================================================

export function applyRoleUi(userDoc = state.currentUserDoc) {
    if (!userDoc) return;

    const roles = Array.isArray(userDoc.roles) ? userDoc.roles : [];
    const isGuest = userDoc.isGuest === true
        || roles.includes('guest')
        || state.currentUser?.isAnonymous === true;

    const profileLink = $id('showProfileLink');
    if (profileLink) profileLink.style.display = isGuest ? 'none' : '';

    const logoutBtn = $id('logoutBtn');
    if (logoutBtn) logoutBtn.style.display = isGuest ? 'none' : '';

    const statsLink = $id('showStatisticsLink');
    if (statsLink) {
        const canStat = isGuest
            || roles.includes('teacher')
            || roles.includes('manager')
            || roles.includes('admin');
        statsLink.style.display = canStat ? '' : 'none';
    }

    const footer = document.querySelector('.footer-actions');
    if (footer) {
        let note = $id('guestNote');
        if (isGuest) {
            if (!note) {
                note = document.createElement('p');
                note.id = 'guestNote';
                note.className = 'page-sub';
                footer.appendChild(note);
            }
            note.textContent = 'Гостевой режим: можно смотреть достижения и ставить лайки.';
        } else if (note) {
            note.remove();
        }
    }
}