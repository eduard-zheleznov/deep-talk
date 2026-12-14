import {
  buildQuestionSetFromDraft,
  createCategoryDraft,
  inspectQuestionDraft,
  mergeQuestionDrafts,
  parseQuestionImport,
} from './questionSetDraft';

test('creates a set from ordinary lines without interpreting them as headings', () => {
  const set = buildQuestionSetFromDraft('set-1', '  Первая встреча  ', 'general', {
    questionText: 'Вспомни:\r\n1. Что запомнилось?\r\n\r\n• Куда поедем?',
    categories: [],
  });
  expect(set.name).toBe('Первая встреча');
  expect(set.subcategories).toEqual([{
    id: 'general',
    name: 'Общие вопросы',
    questions: ['Вспомни:', 'Что запомнилось?', 'Куда поедем?'],
    enabled: true,
    disabledQuestions: [],
  }]);
});

test('previews a legacy Markdown set, including questions without a category', () => {
  const draft = parseQuestionImport('# Для родителей\nЧто тебя радует?\n## Детство\n- О чём ты мечтал?');
  expect(draft.name).toBe('Для родителей');
  expect(inspectQuestionDraft(draft)).toMatchObject({
    general: ['Что тебя радует?'],
    parsed: [{ name: 'Детство', questions: ['О чём ты мечтал?'] }],
    total: 2,
  });
});

test('imports ten categories and a hundred numbered questions from ordinary headings', () => {
  const input = Array.from({ length: 10 }, (_, i) => [
    ['Категория ' + (i + 1) + ':', 'Категория ' + (i + 1), (i * 10 + 1) + '–' + (i * 10 + 10) + ': Категория ' + (i + 1)][i % 3],
    ...Array.from({ length: 10 }, (_, j) => (i * 10 + j + 1) + '. Вопрос ' + (i * 10 + j + 1) + '?'),
  ].join('\n')).join('\n\n');
  const result = inspectQuestionDraft(parseQuestionImport(input));
  expect(result.parsed).toHaveLength(10);
  expect(result.total).toBe(100);
  expect(result.parsed[2].name).toBe('Категория 3');
  expect(result.parsed[9].questions[9]).toBe('Вопрос 100?');
});

test('prevents saving an empty category rather than silently dropping it', () => {
  const draft = parseQuestionImport('Вопрос?\n## Детство');
  expect(inspectQuestionDraft(draft).invalidCategories).toHaveLength(1);
  expect(buildQuestionSetFromDraft('set-1', 'Набор', 'general', draft)).toBeNull();
});

test('appends the edited preview without replacing the existing draft', () => {
  const draft = { questionText: 'Первый вопрос?', categories: [createCategoryDraft('Моя категория', 'Мой вопрос?')] };
  const imported = parseQuestionImport('Второй вопрос?\nДетство:\nСписок после правки?');
  imported.categories[0].name = 'Юность';
  const result = buildQuestionSetFromDraft('set-1', 'Набор', 'general', mergeQuestionDrafts(draft, imported));
  expect(result.subcategories.map(({ name, questions }) => [name, questions])).toEqual([
    ['Общие вопросы', ['Первый вопрос?', 'Второй вопрос?']],
    ['Моя категория', ['Мой вопрос?']],
    ['Юность', ['Список после правки?']],
  ]);
});
