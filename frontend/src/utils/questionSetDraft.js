import { cleanQuestionText, createQuestionEntityId, DEFAULT_SUBCATEGORY_NAME } from './questionSets';

const linesOf = (text) => text.split(/\r\n?|\n/);
export const readQuestionLines = (text) => linesOf(text).map(cleanQuestionText).filter(Boolean);

export const createCategoryDraft = (name = '', questionText = '') => ({
  id: createQuestionEntityId('subcategory', name),
  name,
  questionText,
});

export const emptyQuestionDraft = () => ({ questionText: '', categories: [] });

const listMarker = /^(?:[-*•]\s+|\d+[.)]\s+)/;
const rangeHeading = /^\d+\s*[-–—]\s*\d+\s*[:.)]\s*(.+)$/;
const looksLikeQuestion = (line) => listMarker.test(line) || /[?？]$/.test(line);

export const parseQuestionImport = (text) => {
  const draft = { ...emptyQuestionDraft(), name: '' };
  const lines = linesOf(text).map((line) => line.trim());
  const firstLine = lines.findIndex(Boolean);
  let current = draft;

  lines.forEach((line, index) => {
    if (!line) return;
    const title = index === firstLine && line.match(/^#\s+(.+)$/);
    if (title) {
      draft.name = title[1];
      return;
    }

    const explicit = line.match(/^#{2,}\s+(.+)$/) || line.match(rangeHeading);
    const shortLabel = line.length <= 90 && !listMarker.test(line) && !/[?!？]/.test(line);
    const inferred = shortLabel && (
      line.endsWith(':') ||
      (!lines[index - 1] && !/[.;。]$/.test(line) && looksLikeQuestion(lines[index + 1] || ''))
    );
    if (explicit || inferred) {
      current = createCategoryDraft((explicit ? explicit[1] : line.replace(/:$/, '')).trim());
      draft.categories.push(current);
      return;
    }

    current.questionText = [current.questionText, line].filter(Boolean).join('\n');
  });

  return draft;
};

export const mergeQuestionDrafts = (draft, imported) => ({
  questionText: [draft.questionText.trim(), imported.questionText.trim()].filter(Boolean).join('\n'),
  categories: [...draft.categories, ...imported.categories],
});

export const inspectQuestionDraft = (draft) => {
  const general = readQuestionLines(draft.questionText);
  const parsed = draft.categories.map(({ id, name, questionText }) => ({
    id,
    name: name.trim(),
    questions: readQuestionLines(questionText),
  }));
  const invalidCategories = parsed.filter(({ name, questions }) => !name || name.length > 120 || !questions.length);

  return {
    general,
    parsed,
    invalidCategories,
    total: general.length + parsed.reduce((sum, { questions }) => sum + questions.length, 0),
  };
};

export const buildQuestionSetFromDraft = (id, name, generalId, draft) => {
  const { general, parsed, invalidCategories, total } = inspectQuestionDraft(draft);
  if (!name.trim() || !total || invalidCategories.length) return null;
  const subcategories = general.length
    ? [{ id: generalId, name: DEFAULT_SUBCATEGORY_NAME, questions: general }, ...parsed]
    : parsed;

  return {
    id,
    type: 'question_set',
    name: name.trim(),
    enabled: true,
    subcategories: subcategories.map((category) => ({ ...category, enabled: true, disabledQuestions: [] })),
  };
};
