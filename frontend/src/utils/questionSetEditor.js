import {
  createQuestionEntityId,
  DEFAULT_SUBCATEGORY_NAME,
  getQuestionId,
  normalizeQuestionSets,
} from './questionSets';

export const GLOBAL_QUESTION_SET_IDS = new Set(['set_for_parents']);

export const getStableQuestionIds = (subcategory) => (
  subcategory.questions.map((_, index) => (
    subcategory.questionIds?.[index] || getQuestionId(subcategory, index)
  ))
);

export const canDeleteCategory = (questionSet) => questionSet.subcategories.length > 1;

export const canDeleteQuestion = (questionSet) => (
  questionSet.subcategories.reduce((count, item) => count + item.questions.length, 0) > 1
);

const categoryName = (name) => name.trim().toLowerCase();

export const questionDestination = (set, selection, name) => {
  if (selection.startsWith('category:')) {
    const subcategoryId = selection.slice('category:'.length);
    if (!set.subcategories.some((category) => category.id === subcategoryId)) {
      throw new Error('Категория изменилась. Откройте набор заново.');
    }
    return { type: 'question-add', subcategoryId };
  }
  const title = selection === 'general' ? DEFAULT_SUBCATEGORY_NAME : name.trim();
  if (!title) throw new Error('Введите название категории');
  const existing = set.subcategories.find((category) => categoryName(category.name) === categoryName(title));
  if (existing && selection === 'general') return { type: 'question-add', subcategoryId: existing.id };
  if (existing) throw new Error('Такая категория уже есть. Выберите её в списке.');
  return { type: 'category-add', name: title };
};

// Equal cards can reference copies with different category and question IDs.
export const editCopies = (record, target, values) => {
  const categoryIndex = record.question_set.subcategories.findIndex(({ id }) => id === target.subcategoryId);
  return [record, ...(record.copies || [])].map((copy) => {
    const item = copy.question_set;
    const operation = { ...target, setId: item.id, subcategoryId: item.subcategories[categoryIndex]?.id };
    const [updated] = values
      ? updateQuestionSetItem([item], operation, values)
      : deleteQuestionSetItem([item], operation);
    return { copy, updated };
  });
};

export const updateQuestionSetItem = (questionSets, editor, values) => {
  const sets = normalizeQuestionSets(questionSets);

  return sets.map((questionSet) => {
    if (questionSet.id !== editor.setId) return questionSet;

    if (editor.type === 'set') {
      return { ...questionSet, name: values.name.trim() };
    }

    if (editor.type === 'category-add') {
      const name = values.name.trim();
      const question = values.question.trim();
      return {
        ...questionSet,
        subcategories: [
          ...questionSet.subcategories,
          {
            id: createQuestionEntityId('subcategory', name),
            name,
            enabled: true,
            questions: [question],
            questionIds: [createQuestionEntityId('question', question)],
            disabledQuestions: [],
          },
        ],
      };
    }

    return {
      ...questionSet,
      subcategories: questionSet.subcategories.map((subcategory) => {
        if (subcategory.id !== editor.subcategoryId) return subcategory;

        if (editor.type === 'category-edit') {
          return { ...subcategory, name: values.name.trim() };
        }

        if (editor.type === 'question-add') {
          const question = values.question.trim();
          return {
            ...subcategory,
            questions: [...subcategory.questions, question],
            questionIds: [
              ...getStableQuestionIds(subcategory),
              createQuestionEntityId('question', question),
            ],
          };
        }

        if (editor.type === 'question-edit') {
          return {
            ...subcategory,
            questions: subcategory.questions.map((question, index) => (
              index === editor.questionIndex ? values.question.trim() : question
            )),
          };
        }

        return subcategory;
      }),
    };
  });
};

export const deleteQuestionSetItem = (questionSets, target) => {
  const sets = normalizeQuestionSets(questionSets);

  if (target.type === 'set') {
    return sets.filter((questionSet) => questionSet.id !== target.setId);
  }

  return sets.map((questionSet) => {
    if (questionSet.id !== target.setId) return questionSet;

    if (target.type === 'category') {
      if (!canDeleteCategory(questionSet)) return questionSet;
      return {
        ...questionSet,
        subcategories: questionSet.subcategories.filter(
          (subcategory) => subcategory.id !== target.subcategoryId
        ),
      };
    }

    if (target.type === 'question' && canDeleteQuestion(questionSet)) {
      return {
        ...questionSet,
        subcategories: questionSet.subcategories.flatMap((subcategory) => {
          if (subcategory.id !== target.subcategoryId) return [subcategory];

          const index = target.questionIndex;
          if (subcategory.questions.length === 1) return [];

          const questionIds = getStableQuestionIds(subcategory);
          return [{
            ...subcategory,
            questions: subcategory.questions.filter((_, questionIndex) => questionIndex !== index),
            questionIds: questionIds.filter((_, questionIndex) => questionIndex !== index),
            disabledQuestions: (subcategory.disabledQuestions || [])
              .filter((questionIndex) => questionIndex !== index)
              .map((questionIndex) => (questionIndex > index ? questionIndex - 1 : questionIndex)),
          }];
        }),
      };
    }

    return questionSet;
  });
};
