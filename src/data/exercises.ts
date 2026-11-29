// Упражнения для тренировок (план 002, R-24): готовый список + свои.
// Готовые живут в коде (у них постоянные id), свои — в хранилище на телефоне.

export type MuscleGroup = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core' | 'cardio';
/** weight — вес × повторы; body — свой вес (+ доп. вес) × повторы; cardio — минуты и километры. */
export type ExerciseKind = 'weight' | 'body' | 'cardio';

export interface Exercise {
  id: string;
  name: string;
  group: MuscleGroup;
  kind: ExerciseKind;
  custom?: boolean;
}

export const GROUPS: { id: MuscleGroup; name: string }[] = [
  { id: 'chest', name: 'Грудь' },
  { id: 'back', name: 'Спина' },
  { id: 'legs', name: 'Ноги' },
  { id: 'shoulders', name: 'Плечи' },
  { id: 'arms', name: 'Руки' },
  { id: 'core', name: 'Пресс' },
  { id: 'cardio', name: 'Кардио' },
];

const e = (id: string, name: string, group: MuscleGroup, kind: ExerciseKind = 'weight'): Exercise => ({ id, name, group, kind });

/** Готовый список — самые частые упражнения зала. id не меняются: на них ссылаются программы и тренировки. */
export const BUILTIN_EXERCISES: Exercise[] = [
  e('bench-press', 'Жим лёжа', 'chest'),
  e('incline-db-press', 'Жим гантелей на наклонной', 'chest'),
  e('db-flyes', 'Разводка гантелей', 'chest'),
  e('dips', 'Отжимания на брусьях', 'chest', 'body'),
  e('push-ups', 'Отжимания от пола', 'chest', 'body'),
  e('cable-crossover', 'Сведение в кроссовере', 'chest'),
  e('lat-pulldown', 'Тяга верхнего блока', 'back'),
  e('barbell-row', 'Тяга штанги в наклоне', 'back'),
  e('pull-ups', 'Подтягивания', 'back', 'body'),
  e('db-row', 'Тяга гантели одной рукой', 'back'),
  e('seated-row', 'Тяга горизонтального блока', 'back'),
  e('hyperextension', 'Гиперэкстензия', 'back', 'body'),
  e('deadlift', 'Становая тяга', 'back'),
  e('squat', 'Присед со штангой', 'legs'),
  e('leg-press', 'Жим ногами', 'legs'),
  e('romanian-deadlift', 'Румынская тяга', 'legs'),
  e('lunges', 'Выпады', 'legs'),
  e('leg-extension', 'Разгибание ног', 'legs'),
  e('leg-curl', 'Сгибание ног', 'legs'),
  e('calf-raise', 'Икры стоя', 'legs'),
  e('ohp', 'Жим штанги стоя', 'shoulders'),
  e('db-shoulder-press', 'Жим гантелей сидя', 'shoulders'),
  e('lateral-raise', 'Махи в стороны', 'shoulders'),
  e('face-pull', 'Тяга к лицу', 'shoulders'),
  e('biceps-curl', 'Подъём на бицепс', 'arms'),
  e('hammer-curl', 'Молотки', 'arms'),
  e('french-press', 'Французский жим', 'arms'),
  e('triceps-pushdown', 'Разгибание на блоке', 'arms'),
  e('crunches', 'Скручивания', 'core', 'body'),
  e('hanging-leg-raise', 'Подъём ног в висе', 'core', 'body'),
  e('run', 'Бег', 'cardio', 'cardio'),
  e('bike', 'Велотренажёр', 'cardio', 'cardio'),
  e('rowing', 'Гребной тренажёр', 'cardio', 'cardio'),
];

/** Подписи колонок подхода для вида упражнения. */
export function setColumns(kind: ExerciseKind): [string, string] {
  if (kind === 'cardio') return ['мин', 'км'];
  if (kind === 'body') return ['доп. вес, кг', 'повторы'];
  return ['кг', 'повторы'];
}

export function groupName(g: MuscleGroup): string {
  return GROUPS.find((x) => x.id === g)?.name ?? '';
}
