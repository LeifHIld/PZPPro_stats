// «Программы» и правка программы (макет M-003, R-25).

import type { Db } from '../data/db';
import type { Program } from '../data/types';
import { groupName, type Exercise } from '../data/exercises';
import { allExercises, createProgram, exerciseById, nextProgram } from '../data/workouts';
import { mountExercisePicker } from './exercisePicker';
import { esc, updatedAt } from '../ui/format';

export const PROGRAM_COLORS = [
  { color: '#5847E0', tint: '#ECEAFD' },
  { color: '#0F7B55', tint: '#E3F4EC' },
  { color: '#A85308', tint: '#FCEFE2' },
  { color: '#3B6FD4', tint: '#E6EEFB' },
  { color: '#B02E6E', tint: '#FBE8F1' },
];

/** Буква программы: «День B — спина» → «B», иначе первая буква названия. */
export function programLetter(name: string): string {
  const m = name.match(/^день\s+(\S)/i);
  return (m ? m[1] : name.trim()[0] ?? '•').toUpperCase();
}

const plural = (n: number, one: string, few: string, many: string) =>
  n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;

export function mountPrograms(root: HTMLElement, { db, now = () => Math.floor(Date.now() / 1000) }: { db: Db; now?: () => number }): () => void {
  let active = true;
  void (async () => {
    const [programs, workouts, exercises] = await Promise.all([db.programs(), db.allWorkouts(), allExercises(db)]);
    if (!active) return;
    const next = nextProgram(programs, workouts);
    const lastDone = new Map<string, number>();
    for (const w of workouts) if (w.finishedAt && w.programId && !lastDone.has(w.programId)) lastDone.set(w.programId, w.startedAt);
    const t = now();
    const card = (p: Program, i: number) => {
      const c = PROGRAM_COLORS[i % PROGRAM_COLORS.length];
      const names = p.exerciseIds.map((id) => exerciseById(exercises, id)?.name).filter(Boolean).join(' · ');
      const last = lastDone.get(p.id);
      const n = p.exerciseIds.length;
      return `<a class="card prog${p.id === next?.id ? ' is-next' : ''}" href="#/w/program/${esc(p.id)}">
        <div class="prog-top"><span class="prog-letter" style="--t:${c.tint};--c:${c.color}">${esc(programLetter(p.name))}</span>
          <span class="prog-name">${esc(p.name)}</span>
          ${p.id === next?.id ? '<span class="prog-next">следующая</span>' : ''}<span class="acc-muted" aria-hidden="true">›</span></div>
        <div class="prog-list">${esc(names || 'Упражнений пока нет')}</div>
        <div class="op-meta">${n} ${plural(n, 'упражнение', 'упражнения', 'упражнений')}${last ? ' · последний раз ' + esc(updatedAt(last, t).replace(/ в \d\d:\d\d$/, '')) : ' · ещё не делали'}</div>
      </a>`;
    };
    root.innerHTML = `
      <h1 class="screen-title">Программы</h1>
      ${programs.length > 1 ? `<p class="screen-note">Идут по очереди: ${programs.map((p) => esc(programLetter(p.name))).join(' → ')} → ${esc(programLetter(programs[0].name))}…</p>` : ''}
      <div class="progs">${programs.map(card).join('')}</div>
      ${programs.length ? '' : '<p class="empty">Программ пока нет. Составьте первую — например, «День A — грудь».</p>'}
      <a class="dashed-btn" href="#/w/program/new">+ Новая программа</a>`;
  })();
  return () => {
    active = false;
  };
}

interface EditOptions {
  db: Db;
  id: string; // 'new' — новая
  now?: () => number;
  confirmFn?: (text: string) => boolean;
  go?: (hash: string) => void;
}

export function mountProgramEdit(root: HTMLElement, { db, id, now = () => Math.floor(Date.now() / 1000), confirmFn = (t) => window.confirm(t), go = (h) => (location.hash = h) }: EditOptions): () => void {
  let active = true;
  let program: Program | null = null;
  let name = '';
  let ids: string[] = [];
  let exercises: Exercise[] = [];

  const render = () => {
    root.innerHTML = `
      <div class="pe-top">
        <a class="back-link" href="#/w/programs"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Программы</a>
        <button class="btn-link pe-done" id="pe-done" type="button">Готово</button>
      </div>
      <label class="add-field-col"><span class="add-label">Название</span>
        <input id="pe-name" class="pe-name" type="text" value="${esc(name)}" placeholder="Например, «День A — грудь»" autocomplete="off"></label>
      <p class="ob-error" id="pe-error" role="alert" hidden></p>
      <div class="add-label pe-label">Упражнения · по порядку</div>
      ${
        ids.length
          ? `<ol class="acc-list pe-list">${ids
              .map((exId, i) => {
                const ex = exerciseById(exercises, exId);
                const nm = ex?.name ?? 'Упражнение удалено';
                return `<li class="pe-row"><span class="pe-n">${i + 1}</span>
                  <span class="op-main"><span class="pe-ex">${esc(nm)}</span><span class="op-meta">${esc(ex ? groupName(ex.group) : '')}</span></span>
                  <button class="pe-btn" type="button" data-up="${i}" aria-label="Выше: ${esc(nm)}"${i === 0 ? ' disabled' : ''}>↑</button>
                  <button class="pe-btn" type="button" data-down="${i}" aria-label="Ниже: ${esc(nm)}"${i === ids.length - 1 ? ' disabled' : ''}>↓</button>
                  <button class="pe-btn pe-del" type="button" data-del="${i}" aria-label="Убрать: ${esc(nm)}">×</button></li>`;
              })
              .join('')}</ol>`
          : '<p class="empty">Добавьте упражнения — в том порядке, как делаете их в зале.</p>'
      }
      <button class="dashed-btn" id="pe-add" type="button">+ Добавить упражнение</button>
      <p class="goals-note">Подходы и веса задаются во время тренировки — Stats подставит то, что было в прошлый раз.</p>
      ${program ? '<button class="set-danger" id="pe-delete" type="button">Удалить программу</button>' : ''}`;

    const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s);
    $<HTMLInputElement>('#pe-name')!.addEventListener('input', (e) => (name = (e.target as HTMLInputElement).value));
    root.querySelectorAll<HTMLButtonElement>('[data-up]').forEach((b) =>
      b.addEventListener('click', () => {
        const i = +b.dataset.up!;
        [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
        render();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-down]').forEach((b) =>
      b.addEventListener('click', () => {
        const i = +b.dataset.down!;
        [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]];
        render();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((b) =>
      b.addEventListener('click', () => {
        ids.splice(+b.dataset.del!, 1);
        render();
      }),
    );
    $('#pe-add')!.addEventListener('click', () =>
      mountExercisePicker(document.body, {
        db,
        exclude: ids,
        onPick: (ex) => {
          ids.push(ex.id);
          if (!exercises.some((x) => x.id === ex.id)) exercises.push(ex);
          render();
        },
      }),
    );
    $('#pe-done')!.addEventListener('click', async () => {
      if (!name.trim()) {
        const err = $<HTMLParagraphElement>('#pe-error')!;
        err.textContent = 'Введите название программы';
        err.hidden = false;
        return;
      }
      if (program) await db.putProgram({ ...program, name: name.trim(), exerciseIds: ids });
      else await createProgram(db, name, ids, now());
      go('#/w/programs');
    });
    $('#pe-delete')?.addEventListener('click', async () => {
      if (!program || !confirmFn(`Удалить программу «${program.name}»? Прошлые тренировки по ней останутся в истории.`)) return;
      await db.deleteProgram(program.id);
      go('#/w/programs');
    });
  };

  void (async () => {
    const [list, exs] = await Promise.all([db.programs(), allExercises(db)]);
    if (!active) return;
    exercises = exs;
    program = id === 'new' ? null : (list.find((p) => p.id === id) ?? null);
    name = program?.name ?? '';
    ids = [...(program?.exerciseIds ?? [])];
    render();
    if (!program) root.querySelector<HTMLInputElement>('#pe-name')?.focus();
  })();
  return () => {
    active = false;
  };
}
