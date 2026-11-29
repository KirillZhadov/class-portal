// ============================================================
//  LAYOUT — что показать на экране
// ============================================================

import { $id } from '../lib/utils.js';
import { state } from '../lib/state.js';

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

export function pageHeaderHtml(title, subtitle = '') {
  return `
    <h2 class="page-title">${title}</h2>
    ${subtitle ? `<p class="page-subtitle">${subtitle}</p>` : ''}
  `;
}

// Страница профиля: гостю показываем отказ в доступе
export function showGuestDenied() {
  showPage(`
    <div class="state-block">
      <h3 class="state-block__title">Профиль недоступен</h3>
      <p class="state-block__text">В гостевом режиме нельзя открывать «Мой профиль». Доступны лента, список учеников, лучшие достижения и статистика.</p>
    </div>
    ${backToMainButtonHtml()}
  `);
}