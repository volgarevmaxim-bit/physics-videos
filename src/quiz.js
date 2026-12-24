// src/quiz.js — вопросы «Обсудить» (опциональный свёрнутый блок, ничего не блокирует).
// Кнопка «Ответил» — самопроверка: просто фиксирует quizDone и даёт очки (см. main.js).

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function renderQuestions(container, video, { quizDone = false, onAnswer } = {}) {
  const qs = (video && video.questions) || [];
  if (!qs.length) {
    container.hidden = true;
    container.innerHTML = '';
    return;
  }
  container.hidden = false;
  const items = qs.map((q, i) => (
    `<li><span class="q-text">${esc(q)}</span>`
    + `<button class="q-btn" data-i="${i}"${quizDone ? ' disabled' : ''}>${quizDone ? '✓ Отмечено' : 'Ответил'}</button></li>`
  )).join('');
  container.innerHTML = `<summary>Обсудить (${qs.length})</summary><ol class="q-list">${items}</ol>`;

  if (quizDone || !onAnswer) return;
  container.querySelectorAll('.q-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.q-btn').forEach((b) => {
        b.disabled = true;
        b.textContent = '✓ Отмечено';
      });
      onAnswer(Number(btn.dataset.i));
    });
  });
}
