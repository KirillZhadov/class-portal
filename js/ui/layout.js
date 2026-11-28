// ============================================================
//  LAYOUT — что показать на экране
//  Лента, страницы, загрузка, возврат на главную
// ============================================================

import { $id } from '../lib/utils.js';
import { state } from '../lib/state.js';

// ============================================================
//  АВТОРИЗАЦИЯ НА ЭКРАНЕ
// ============================================================

export function showAuthScreen() {
    const authContainer = $id('authContainer');
    const appContent = $id('appContent');
    if (authContainer) authContainer.style.display = 'block';
    if (appContent) appContent.style.display = 'none';
}

export function showAppScreen() {
    const authContainer = $id('authContainer');
    const appContent = $id('appContent');
    if (authContainer) authContainer.style.display = 'none';
    if (appContent) appContent.style.display = 'block';
}

// ============================================================
//  ЛЕНТА И СТРАНИЦЫ
// ============================================================

export function showMainContent() {
    const mainFeed = $id('mainFeed');
    const pageContainer = $id('pageContainer');
    if (mainFeed) mainFeed.style.display = 'block';
    if (pageContainer) {
        pageContainer.style.display = 'none';
        pageContainer.innerHTML = '';
    }
    state.currentViewType = null;
    state.currentViewUid = null;
}

export function hideMainContent() {
    const mainFeed = $id('mainFeed');
    if (mainFeed) mainFeed.style.display = 'none';
}

export function showPage(html) {
    const pageContainer = $id('pageContainer');
    hideMainContent();
    if (!pageContainer) return;
    pageContainer.innerHTML = html;
    pageContainer.style.display = 'block';
}

// ============================================================
//  СОСТОЯНИЯ
// ============================================================

export function showLoadingState(text = 'Загрузка...') {
    showPage(`
    <div class="state-block">
      <p class="state-block__text">${text}</p>
    </div>
  `);
}

export function showEmptyState(title, note = '') {
    showPage(`
    <div class="state-block">
      <h3 class="state-block__title">${title}</h3>
      ${note ? `<p class="state-block__text">${note}</p>` : ''}
    </div>
  `);
}

export function showErrorState(text = 'Не удалось загрузить данные') {
    showPage(`
    <div class="state-block">
      <p class="state-block__text state-block__text--error">${text}</p>
      <button class="btn-primary" onclick="location.reload()">Обновить</button>
    </div>
  `);
}

// ============================================================
//  КНОПКА «НА ГЛАВНУЮ»
// ============================================================

export function backToMainButtonHtml() {
    return `<div class="page-back">
    <button id="backToMainBtn" class="btn-primary">На главную</button>
  </div>`;
}

export function bindBackToMain(onBack) {
    const btn = $id('backToMainBtn');
    if (!btn) return;
    btn.addEventListener('click', () => {
        if (typeof onBack === 'function') onBack();
    });
}

// ============================================================
//  ЗАГОЛОВОК СТРАНИЦЫ
// ============================================================

export function pageHeaderHtml(title, subtitle = '') {
    return `
    <h2 class="page-title">${title}</h2>
    ${subtitle ? `<p class="page-subtitle">${subtitle}</p>` : ''}
  `;
}