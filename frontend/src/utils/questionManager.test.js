import { questionManager } from './questionManager';

const questionSets = [{
  id: 'set',
  name: 'Набор',
  enabled: true,
  subcategories: [{
    id: 'category',
    name: 'Категория',
    enabled: true,
    questions: ['Новый', 'Пропущенный', 'Обсуждённый'],
    questionIds: ['new', 'skipped', 'completed'],
    disabledQuestions: [],
  }],
}];

describe('question priority', () => {
  test('prefers a question no member has seen', () => {
    const selected = questionManager.getRandomQuestion(
      questionSets,
      { used: [], skipped: [] },
      {
        skipped: { completed_count: 0, skipped_count: 1 },
        completed: { completed_count: 1, skipped_count: 0 },
      },
    );

    expect(selected.serverQuestionId).toBe('new');
  });

  test('prefers zero completions even when it has more skips', () => {
    const selected = questionManager.getRandomQuestion(
      questionSets,
      { used: [], skipped: [] },
      {
        new: { completed_count: 2, skipped_count: 0 },
        skipped: { completed_count: 0, skipped_count: 5 },
        completed: { completed_count: 1, skipped_count: 0 },
      },
    );

    expect(selected.serverQuestionId).toBe('skipped');
  });

  test('uses fewer skips as the tie-breaker', () => {
    const selected = questionManager.getRandomQuestion(
      questionSets,
      { used: [], skipped: [] },
      {
        new: { completed_count: 1, skipped_count: 2 },
        skipped: { completed_count: 1, skipped_count: 1 },
        completed: { completed_count: 2, skipped_count: 0 },
      },
    );

    expect(selected.serverQuestionId).toBe('skipped');
  });

  test('keeps current-conversation completed questions excluded', () => {
    const selected = questionManager.getRandomQuestion(
      questionSets,
      { used: ['category_0'], skipped: [] },
      {},
    );

    expect(selected.id).not.toBe('category_0');
  });

  test('deprioritizes a skip made in the current offline session', () => {
    const selected = questionManager.getRandomQuestion(
      questionSets,
      { used: [], skipped: ['category_0'] },
      {},
    );

    expect(selected.id).not.toBe('category_0');
  });
});

describe('library history and duplicate questions', () => {
  const build = (setId, questionId, text) => ({
    id: setId, name: setId, enabled: true,
    subcategories: [{ id: setId + '-category', name: 'Тема', questions: [text], questionIds: [questionId] }],
  });
  const first = build('one', 'q1', 'Что тебе  запомнилось?');
  const copy = build('two', 'q2', 'Что тебе запомнилось?');
  const empty = { used: [], skipped: [] };

  test('offers duplicates once and keeps them used when one set is deleted', () => {
    const available = questionManager.getAvailableQuestions([first, copy], empty);
    expect(available).toHaveLength(1);
    const history = questionManager.markAsUsed(available[0], empty);
    expect(questionManager.getAvailableQuestions([copy], history)).toEqual([]);
  });

  test('editing or reordering a marked question does not turn it into a new question', () => {
    const history = questionManager.markAsUsed(questionManager.getAvailableQuestions([first], empty)[0], empty);
    const reordered = build('one', 'q1', 'Новая формулировка?');
    reordered.subcategories[0].questions.unshift('Действительно новый вопрос?');
    reordered.subcategories[0].questionIds.unshift('new');

    expect(questionManager.getAvailableQuestions([reordered], history).map(({ serverQuestionId }) => serverQuestionId)).toEqual(['new']);
  });

  test('a skip follows the same stable question after its text is edited', () => {
    const history = questionManager.markAsSkipped(questionManager.getAvailableQuestions([first], empty)[0], empty);
    const renamed = build('one', 'q1', 'Новая формулировка?');
    const newSet = build('other', 'q3', 'Вопрос без истории?');
    expect(questionManager.getRandomQuestion([renamed, newSet], history).serverQuestionId).toBe('q3');
  });
});
