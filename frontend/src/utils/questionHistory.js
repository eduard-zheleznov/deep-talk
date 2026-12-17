import { getQuestionId } from './questionSets';

export const questionTextKey = (text) => text.normalize('NFC').trim().replace(/\s+/g, ' ');

export const questionIdentity = (subcategory, index) => {
  const id = getQuestionId(subcategory, index);
  return {
    id,
    stableId: `qid:${subcategory.questionIds?.[index] || id}`,
    text: subcategory.questions[index],
  };
};

export const parseHistoryText = (key) => {
  if (!key.startsWith('text:')) return null;
  try {
    const [id, text] = JSON.parse(key.slice(5));
    if (typeof id === 'string' && typeof text === 'string') return { id, text };
  } catch { /* Older history entries contain only an identifier. */ }
  return null;
};

export const buildHistoryIndex = (history) => {
  const index = (keys) => {
    const ids = new Set(keys);
    const texts = new Set();
    for (const key of keys) {
      const parsed = parseHistoryText(key);
      if (parsed) {
        ids.add(parsed.id);
        texts.add(parsed.text);
      }
    }
    return { ids, texts };
  };
  return { used: index(history.used || []), skipped: index(history.skipped || []) };
};

export const historyContains = ({ ids, texts }, record) => (
  ids.has(record.stableId) || ids.has(record.id) || texts.has(questionTextKey(record.text))
);

export const getHistoryStatus = (question, index) => (
  historyContains(index.used, question) ? 'used' :
    historyContains(index.skipped, question) ? 'skipped' : 'new'
);

export const questionMarkKeys = (question) => {
  if (typeof question === 'string') return [question];
  const ids = [...new Set((question.duplicates || [question]).map(({ stableId }) => stableId))];
  return ids.flatMap((id) => [id, `text:${JSON.stringify([id, questionTextKey(question.text)])}`]);
};

export const historyMatchesQuestion = (key, question) => {
  if (typeof question === 'string') return key === question;
  const duplicates = question.duplicates || [question];
  if (duplicates.some(({ id, stableId }) => key === id || key === stableId)) return true;
  const parsed = parseHistoryText(key);
  return parsed && (
    parsed.text === questionTextKey(question.text) || duplicates.some(({ stableId }) => stableId === parsed.id)
  );
};
