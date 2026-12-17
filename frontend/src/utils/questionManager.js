import {
  normalizeQuestionSets,
  parseQuestionSetText,
} from './questionSets';
import { buildHistoryIndex, historyContains, historyMatchesQuestion, questionIdentity, questionMarkKeys, questionTextKey } from './questionHistory';

// Question management logic

export const questionManager = {
  // Get available questions based on selected sets, subcategories and history
  getAvailableQuestions(questionSets, history) {
    const matches = new Map();
    const known = buildHistoryIndex(history);

    normalizeQuestionSets(questionSets).forEach((questionSet) => {
      if (questionSet.enabled === false) return;

      questionSet.subcategories.forEach((subcategory) => {
        if (subcategory.enabled === false || !subcategory.questions) return;

        const disabledQuestions = subcategory.disabledQuestions || [];

        subcategory.questions.forEach((question, index) => {
          const textKey = questionTextKey(question);
          if (!matches.has(textKey)) matches.set(textKey, []);
          matches.get(textKey).push({
              ...questionIdentity(subcategory, index),
              active: !disabledQuestions.includes(index),
              setId: questionSet.id,
              questionSetId: questionSet.id,
              questionSetName: questionSet.name,
              categoryId: subcategory.id,
              subcategoryId: subcategory.id,
              categoryName: subcategory.name,
              subcategoryName: subcategory.name,
              serverQuestionId: subcategory.questionIds?.[index],
              index,
          });
        });
      });
    });
    
    return [...matches.values()].flatMap((duplicates) => {
      const first = duplicates.find(({ active }) => active);
      return !first || duplicates.some((record) => historyContains(known.used, record))
        ? [] : [{ ...first, duplicates }];
    });
  },

  // Prefer questions seen by the fewest current members. A completion has
  // stronger weight than any number of skips; equal-priority questions stay random.
  getRandomQuestion(questionSets, history, questionPriority = {}) {
    const available = this.getAvailableQuestions(questionSets, history);
    
    if (available.length === 0) {
      return null;
    }
    
    const known = buildHistoryIndex(history);
    const getPriority = ({ duplicates }) => duplicates.reduce((result, record) => {
      const saved = questionPriority[record.serverQuestionId || record.id] || {};
      return {
        completed: Math.max(result.completed, Number(saved.completed_count) || 0),
        skipped: Math.max(result.skipped, Number(saved.skipped_count) || 0, historyContains(known.skipped, record) ? 1 : 0),
      };
    }, { completed: 0, skipped: 0 });
    const ranked = available.map((question) => ({ question, ...getPriority(question) }));
    const best = ranked.reduce((current, candidate) => {
      if (!current) return candidate;
      if (candidate.completed !== current.completed) {
        return candidate.completed < current.completed ? candidate : current;
      }
      return candidate.skipped < current.skipped ? candidate : current;
    }, null);
    const bestQuestions = ranked.filter((candidate) => (
      candidate.completed === best.completed && candidate.skipped === best.skipped
    ));
    const randomIndex = Math.floor(Math.random() * bestQuestions.length);
    return bestQuestions[randomIndex].question;
  },

  // Mark question as used
  markAsUsed(questionId, history) {
    return {
      ...history,
      used: [...new Set([...history.used, ...questionMarkKeys(questionId)])],
      skipped: history.skipped.filter((key) => !historyMatchesQuestion(key, questionId)),
    };
  },

  // Mark question as skipped
  markAsSkipped(questionId, history) {
    if (!history.used.some((key) => historyMatchesQuestion(key, questionId))) {
      return {
        ...history,
        skipped: [...new Set([...history.skipped, ...questionMarkKeys(questionId)])],
      };
    }
    return history;
  },

  // Unmark question (remove from used/skipped)
  unmarkQuestion(questionId, history) {
    return {
      used: history.used.filter((key) => !historyMatchesQuestion(key, questionId)),
      skipped: history.skipped.filter((key) => !historyMatchesQuestion(key, questionId)),
    };
  },

  // Get question status
  getQuestionStatus(questionId, history) {
    if (history.used.includes(questionId)) return 'used';
    if (history.skipped.includes(questionId)) return 'skipped';
    return 'new';
  },

  // Parse Excel data (simple CSV format)
  parseExcelData(text) {
    const lines = text.split('\n').filter(line => line.trim());
    const categories = {};
    
    lines.forEach(line => {
      const [category, question] = line.split('\t').map(s => s.trim());
      if (category && question) {
        if (!categories[category]) {
          categories[category] = [];
        }
        categories[category].push(question);
      }
    });
    
    const subcategories = Object.keys(categories).map((name, index) => ({
      id: `custom_${index}_${Date.now()}`,
      name,
      enabled: true,
      questions: categories[name],
      disabledQuestions: [],
    }));

    return [{
      id: `set_custom_${Date.now()}`,
      type: 'question_set',
      name: 'Импортированный набор',
      enabled: true,
      subcategories,
    }];
  },

  parseQuestionSetData(text, fallbackName, previousSet) {
    return parseQuestionSetText(text, fallbackName, previousSet);
  },
};

export default questionManager;
