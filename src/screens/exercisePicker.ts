// Шторка «Упражнение» (макет M-003 «Выбор упражнения», R-25): поиск, группы, готовые и свои, «+ Своё упражнение».

import type { Db } from '../data/db';
import { GROUPS, groupName, type Exercise, type ExerciseKind, type MuscleGroup } from '../data/exercises';
import { addCustomExercise, allExercises } from '../data/workouts';
import { esc } from '../ui/format';

interface Options {
  db: Db;
  /** Уже есть в программе/тренировке — помечаются «уже есть». */
  exclude: string[];
  onPick: (ex: Exercise) => void;
  onClose?: () => void;
}

const KINDS: { id: ExerciseKind; name: string }[] = [
  { id: 'weight', name: 'Вес × повторы' },
  { id: 'body', name: 'Свой вес × повторы' },
  { id: 'cardio', name: 'Время и км' },
];

/** Поиск без регистра и без разницы «е/ё». */
export function matchExercise(ex: Exercise, q: string): boolean {
  const n = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
  return n(ex.name).includes(n(q.trim()));
}

export function mountExercisePicker(host: HTMLElement, { db, exclude, onPick, onClose = () => {} }: Options): () => void {
  let group: MuscleGroup | 'all' = 'all';
  let query = '';
  let adding = false;
  let list: Exercise[] = [];

  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `
    <div class="sheet pick" role="dialog" aria-modal="true" aria-labelledby="pick-title">
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="sheet-head"><button class="btn-link" id="pick-cancel" type="button">Отмена</button><h1 id="pick-title" class="sheet-title">Упражнение</h1><span></span></div>
      <label class="search pick-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
        <input id="pick-q" type="search" placeholder="Название упражнения" aria-label="Поиск упражнения" autocomplete="off"></label>
      <div class="pick-groups" role="radiogroup" aria-label="Группа мышц">
        ${[{ id: 'all', name: 'Все' }, ...GROUPS].map((g) => `<button type="button" class="chip" role="radio" data-group="${g.id}" aria-checked="${g.id === 'all'}">${g.name}</button>`).join('')}
      </div>
      <div id="pick-list" class="pick-list"></div>
      <div id="pick-new"></div>
    </div>`;
  host.appendChild(wrap);
  document.body.classList.add('sheet-open');

  const close = () => {
    wrap.remove();
    document.body.classList.remove('sheet-open');
    onClose();
  };
  const listBox = wrap.querySelector<HTMLDivElement>('#pick-list')!;
  const newBox = wrap.querySelector<HTMLDivElement>('#pick-new')!;

  const renderList = () => {
    const shown = list.filter((ex) => (group === 'all' || ex.group === group) && matchExercise(ex, query));
    listBox.innerHTML = shown.length
      ? shown
          .map((ex) => {
            const has = exclude.includes(ex.id);
            return `<button type="button" class="pick-item" data-ex="${esc(ex.id)}"${has ? ' disabled' : ''}>
              <span class="op-main"><span class="pick-name">${esc(ex.name)}</span><span class="op-meta">${esc(groupName(ex.group))}${ex.custom ? ' · своё' : ''}</span></span>
              <span class="pick-tag${has ? '' : ' is-add'}">${has ? 'уже есть' : 'добавить'}</span></button>`;
          })
          .join('')
      : `<p class="empty">Ничего не нашли — добавьте своё упражнение.</p>`;
    listBox.querySelectorAll<HTMLButtonElement>('[data-ex]').forEach((b) =>
      b.addEventListener('click', () => {
        const ex = list.find((x) => x.id === b.dataset.ex)!;
        close();
        onPick(ex);
      }),
    );
    const name = query.trim();
    newBox.innerHTML = adding
      ? `<div class="pick-form">
          <label class="add-field-col"><span class="add-label">Название</span><input id="pick-new-name" type="text" value="${esc(name)}" autocomplete="off"></label>
          <label class="add-field-col"><span class="add-label">Группа</span><select id="pick-new-group">${GROUPS.map((g) => `<option value="${g.id}"${g.id === (group === 'all' ? 'chest' : group) ? ' selected' : ''}>${g.name}</option>`).join('')}</select></label>
          <label class="add-field-col"><span class="add-label">Как записывать</span><select id="pick-new-kind">${KINDS.map((k) => `<option value="${k.id}">${k.name}</option>`).join('')}</select></label>
          <p class="ob-error" id="pick-error" role="alert" hidden></p>
          <button class="btn-primary" id="pick-new-save" type="button">Добавить</button>
        </div>`
      : `<button class="dashed-btn" id="pick-new-open" type="button">+ Своё упражнение${name ? ` «${esc(name)}»` : ''}</button>`;
    newBox.querySelector('#pick-new-open')?.addEventListener('click', () => {
      adding = true;
      renderList();
      newBox.querySelector<HTMLInputElement>('#pick-new-name')?.focus();
    });
    newBox.querySelector('#pick-new-save')?.addEventListener('click', async () => {
      try {
        const ex = await addCustomExercise(
          db,
          newBox.querySelector<HTMLInputElement>('#pick-new-name')!.value,
          newBox.querySelector<HTMLSelectElement>('#pick-new-group')!.value as MuscleGroup,
          newBox.querySelector<HTMLSelectElement>('#pick-new-kind')!.value as ExerciseKind,
        );
        close();
        onPick(ex);
      } catch (e) {
        const err = newBox.querySelector<HTMLParagraphElement>('#pick-error')!;
        err.textContent = (e as Error).message;
        err.hidden = false;
      }
    });
  };

  wrap.querySelector('#pick-cancel')!.addEventListener('click', close);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) close();
  });
  wrap.querySelector<HTMLInputElement>('#pick-q')!.addEventListener('input', (e) => {
    query = (e.target as HTMLInputElement).value;
    renderList();
  });
  wrap.querySelectorAll<HTMLButtonElement>('[data-group]').forEach((b) =>
    b.addEventListener('click', () => {
      group = b.dataset.group as MuscleGroup | 'all';
      wrap.querySelectorAll('[data-group]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      renderList();
    }),
  );

  void allExercises(db).then((l) => {
    list = l;
    renderList();
  });
  return close;
}
