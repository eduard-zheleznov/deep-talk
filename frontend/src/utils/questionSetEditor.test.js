import {
  canDeleteCategory,
  canDeleteQuestion,
  deleteQuestionSetItem,
  editCopies,
  getStableQuestionIds,
  questionDestination,
  updateQuestionSetItem,
} from './questionSetEditor';

const makeSets = () => ([{
  id: 'custom',
  type: 'question_set',
  name: 'Мой набор',
  enabled: true,
  subcategories: [
    {
      id: 'cat-one',
      name: 'Категория один',
      enabled: true,
      questions: ['Первый?', 'Второй?', 'Третий?'],
      disabledQuestions: [1],
    },
    {
      id: 'cat-two',
      name: 'Категория два',
      enabled: true,
      questions: ['Четвёртый?'],
      disabledQuestions: [],
    },
  ],
}]);

describe('question set editor operations', () => {
  test('uncategorized questions share one section without changing existing question IDs', () => {
    const [set] = makeSets();
    const add = (item, question) => {
      const target = questionDestination(item, 'general', '');
      return editCopies({ question_set: item }, target, { name: target.name, question })[0].updated;
    };
    const first = add(set, 'Первый общий?');
    const second = add(first, 'Второй общий?');
    expect(second.subcategories).toHaveLength(3);
    expect(second.subcategories[2].name).toBe('Общие вопросы');
    expect(second.subcategories[2].questions).toEqual(['Первый общий?', 'Второй общий?']);
    expect(second.subcategories[2].questionIds[0]).toEqual(first.subcategories[2].questionIds[0]);
    expect(second.subcategories[0]).toEqual(set.subcategories[0]);
  });

  test('the set plus can target an existing or a new category, but not duplicate its name', () => {
    const [set] = makeSets();
    const existing = questionDestination(set, 'category:cat-two', '');
    expect(editCopies({ question_set: set }, existing, { question: 'Ещё?' })[0].updated.subcategories[1].questions)
      .toEqual(['Четвёртый?', 'Ещё?']);
    const created = questionDestination(set, 'new', '  Планы  ');
    expect(editCopies({ question_set: set }, created, { question: 'Когда?', name: created.name })[0].updated.subcategories[2])
      .toMatchObject({ name: 'Планы', questions: ['Когда?'] });
    expect(() => questionDestination(set, 'new', ' КАТЕГОРИЯ один ')).toThrow('Такая категория уже есть');
    expect(() => questionDestination(set, 'category:missing', '')).toThrow('Категория изменилась');
  });
  test('edits duplicate copies by position while retaining original identifiers', () => {
    const [primary] = makeSets();
    const duplicate = {
      ...primary,
      id: 'other',
      subcategories: primary.subcategories.map((category) => ({ ...category, id: 'other-' + category.id })),
    };
    const record = { question_set: primary, copies: [{ question_set: duplicate }] };
    const edits = editCopies(record, { type: 'question-edit', subcategoryId: 'cat-one', questionIndex: 1 }, { question: 'Редакция?' });
    expect(edits.map(({ updated }) => updated.subcategories[0].questions[1])).toEqual(['Редакция?', 'Редакция?']);
    expect(edits.map(({ updated }) => updated.subcategories[0].id)).toEqual(['cat-one', 'other-cat-one']);
    const removed = editCopies(record, { type: 'question', subcategoryId: 'cat-one', questionIndex: 0 });
    expect(removed[1].updated.subcategories[0].questionIds).toEqual(['other-cat-one_1', 'other-cat-one_2']);
  });

  test('renames a category without changing its stable question identities', () => {
    const [before] = makeSets();
    const beforeIds = getStableQuestionIds(before.subcategories[0]);
    const [updated] = updateQuestionSetItem(makeSets(), {
      type: 'category-edit', setId: 'custom', subcategoryId: 'cat-one',
    }, { name: 'Новое название' });

    expect(updated.subcategories[0].name).toBe('Новое название');
    expect(getStableQuestionIds(updated.subcategories[0])).toEqual(beforeIds);
  });

  test('appends a question with a stable id', () => {
    const [updated] = updateQuestionSetItem(makeSets(), {
      type: 'question-add', setId: 'custom', subcategoryId: 'cat-one',
    }, { question: 'Новый вопрос?' });

    expect(updated.subcategories[0].questions).toHaveLength(4);
    expect(getStableQuestionIds(updated.subcategories[0])).toHaveLength(4);
    expect(updated.subcategories[0].disabledQuestions).toEqual([1]);
  });

  test('preserves other question ids and shifts disabled indexes after deletion', () => {
    const [before] = makeSets();
    const originalIds = getStableQuestionIds(before.subcategories[0]);
    const [updated] = deleteQuestionSetItem(makeSets(), {
      type: 'question', setId: 'custom', subcategoryId: 'cat-one', questionIndex: 0,
    });

    expect(updated.subcategories[0].questions).toEqual(['Второй?', 'Третий?']);
    expect(updated.subcategories[0].questionIds).toEqual(originalIds.slice(1));
    expect(updated.subcategories[0].disabledQuestions).toEqual([0]);
  });

  test('removing the only question removes its category but keeps other categories', () => {
    const [updated] = deleteQuestionSetItem(makeSets(), {
      type: 'question', setId: 'custom', subcategoryId: 'cat-two', questionIndex: 0,
    });

    expect(updated.subcategories.map((item) => item.id)).toEqual(['cat-one']);
  });

  test('guards the final category and question in a set', () => {
    const oneCategory = [{ ...makeSets()[0], subcategories: [makeSets()[0].subcategories[0]] }];
    const oneQuestion = [{ ...oneCategory[0], subcategories: [{
      ...oneCategory[0].subcategories[0], questions: ['Единственный вопрос?'],
    }] }];

    expect(canDeleteCategory(oneCategory[0])).toBe(false);
    expect(canDeleteQuestion(oneQuestion[0])).toBe(false);
    expect(deleteQuestionSetItem(oneCategory, {
      type: 'category', setId: 'custom', subcategoryId: 'cat-one',
    })[0].subcategories).toHaveLength(1);
  });
});
