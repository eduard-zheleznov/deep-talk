import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ManageCategories } from './ManageCategories';

jest.mock('@/lib/utils', () => jest.requireActual('../lib/utils'), { virtual: true });
jest.mock('@/components/ui/button', () => jest.requireActual('./ui/button'), { virtual: true });

const record = {
  key: 'set', kind: 'personal', group_ids: ['first'],
  question_set: { id: 'set', name: 'Набор', subcategories: [{ id: 'topic', name: 'Планы', questions: ['Когда?'] }] },
};
const groups = [{ id: 'first', name: 'Первый' }, { id: 'next', name: 'Второй' }];
let root;
let host;
let onAttachSet;

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  onAttachSet = jest.fn();
  act(() => root.render(<ManageCategories entries={[record]} groups={groups} onAttachSet={onAttachSet} />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

const click = (element) => act(() => element.click());
const action = (label) => document.querySelector(`button[aria-label="${label}"]`);

test('connections use only checkboxes, and save only the changes', async () => {
  click(action('Изменить связи набора «Набор» с разговорами'));
  const [first, next] = document.querySelectorAll('[role="checkbox"]');
  const save = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Сохранить');
  expect(first.getAttribute('aria-checked')).toBe('true');
  click(first);
  expect(first.getAttribute('aria-checked')).toBe('false');
  expect(first.closest('label').textContent).toBe('Первый');
  click(first);
  expect(save.disabled).toBe(true);
  click(first);
  click(next);
  expect(next.closest('label').textContent).toBe('Второй');
  expect(onAttachSet).not.toHaveBeenCalled();
  await act(async () => save.click());
  expect(onAttachSet).toHaveBeenCalledWith('set', ['next'], ['first']);
});

test('set plus offers all destinations, and shows a name only for a new category', () => {
  click(action('Добавить вопрос в набор «Набор»'));
  const select = document.querySelector('#questionDestination');
  expect([...select.options].map((option) => option.textContent)).toEqual(['Без категории', 'Планы', 'Новая категория']);
  expect(select.value).toBe('general');
  expect(document.querySelector('#itemName')).toBeNull();
  act(() => {
    select.value = 'new';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(document.querySelector('#itemName')).not.toBeNull();
  expect(document.querySelector('#itemQuestion')).not.toBeNull();
});

test('a category plus starts in that category and can switch to uncategorized', () => {
  click(document.querySelector('button[aria-expanded="false"]'));
  click(action('Добавить вопрос в категорию «Планы»'));
  const select = document.querySelector('#questionDestination');
  expect(select.value).toBe('category:topic');
  act(() => {
    select.value = 'general';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(document.querySelector('#itemName')).toBeNull();
  expect(document.querySelector('#itemQuestion')).not.toBeNull();
});
