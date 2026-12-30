import { appendCategory, cardTemplate, changeSection, moveCategory, personCard } from './personCard';

const template = [{ id: 'state', label: 'Состояние' }, { id: 'summary', label: 'Итоговое резюме' }];
const old = { id: 'day-1', created_at: '2026-12-01T09:00:00Z', sections: [
  { ...template[0], points: [{ id: 'old', text: 'Старый тезис' }] },
  { id: 'custom', label: 'Хобби', points: [{ id: 'hobby', text: 'Рисование' }] },
] };

test('one card keeps legacy dates and custom notes, with Other just before the summary', () => {
  const card = personCard({ template_sections: template, entries: [old, {
    ...old, id: 'day-2', created_at: '2026-12-02T09:00:00Z',
    sections: [{ ...template[0], points: [{ id: 'new', text: 'Новый тезис' }] }],
  }] });
  expect(card.map((item) => item.label)).toEqual(['Состояние', 'Хобби', 'Другое', 'Итоговое резюме']);
  expect(card[0].points.map((point) => point.id)).toEqual(['new', 'old']);
  expect(card[0].points[1]).toMatchObject({ created_at: old.created_at, entryId: old.id });
  expect(card[1].updated_at).toBe(old.created_at);
  expect(card[2].updated_at).toBeNull();
  expect(cardTemplate(cardTemplate(template))).toHaveLength(3);
});

test('edits and deletions only advance the affected sphere, never the original date', () => {
  const time = '2026-12-27T09:00:00Z';
  const edited = changeSection(old, template[0], (points) => points.map((point) => ({ ...point, text: 'Правка' })), time);
  const read = (entry) => personCard({ template_sections: template, entries: [entry] });
  expect(read(edited)[0].points[0].created_at).toBe(old.created_at);
  expect(read(edited)[0].updated_at).toBe(time);
  const cleared = changeSection(edited, template[0], () => [], '2026-12-28T09:00:00Z');
  expect(read(cleared)[0].points).toHaveLength(0);
  expect(read(cleared)[0].updated_at).toBe('2026-12-28T09:00:00Z');
  expect(read(cleared)[1].updated_at).toBe(old.created_at);
});

test('a new category is private by default and moving it does not detach notes', () => {
  const initial = cardTemplate(template);
  const extended = appendCategory(initial, 'new');
  expect(extended[1]).toMatchObject({ id: 'new', scope: 'person' });
  const reordered = moveCategory(extended, 0, 1);
  expect(moveCategory(reordered, 0, -1)).toBe(reordered);
  expect(initial[0].id).toBe('state');
  const card = personCard({ template_sections: reordered, entries: [old], categories_ordered: true });
  expect(card[1].points[0].text).toBe('Старый тезис');
  expect(card[0].id).toBe('new');
  expect(card[3].id).toBe('summary');
});
