import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardPaste, Plus, X } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { createQuestionEntityId, formatRuCount } from '../utils/questionSets';
import {
  buildQuestionSetFromDraft,
  createCategoryDraft,
  emptyQuestionDraft,
  inspectQuestionDraft,
  mergeQuestionDrafts,
  parseQuestionImport,
} from '../utils/questionSetDraft';

const countQuestions = (count) => formatRuCount(count, ['вопрос', 'вопроса', 'вопросов']);
const countCategories = (count) => formatRuCount(count, ['категория', 'категории', 'категорий']);
const FieldError = ({ id, children }) => <p id={id} className="text-sm text-destructive">{children}</p>;

const DraftFields = ({ draft, onChange, id, generalLabel, invalidCategories, generalHint, generalInvalid }) => {
  const [focusId, setFocusId] = useState(null);
  const addedInput = useRef(null);
  useEffect(() => {
    if (focusId) addedInput.current?.focus();
  }, [focusId]);

  const changeCategory = (categoryId, field, value) => {
    onChange({
      ...draft,
      categories: draft.categories.map((category) => (
        category.id === categoryId ? { ...category, [field]: value } : category
      )),
    });
  };
  const addCategory = () => {
    const category = createCategoryDraft();
    onChange({ ...draft, categories: [...draft.categories, category] });
    setFocusId(category.id);
  };

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-general`}>{generalLabel}</Label>
        <Textarea
          id={`${id}-general`}
          aria-invalid={generalInvalid || undefined}
          aria-describedby={generalInvalid ? `${id}-general-error` : generalHint ? `${id}-general-hint` : undefined}
          rows={3}
          className="resize-y"
          placeholder={generalHint ? 'О чём тебе нравится вспоминать?' : undefined}
          value={draft.questionText}
          onChange={(event) => onChange({ ...draft, questionText: event.target.value })}
        />
        {generalHint && <p id={`${id}-general-hint`} className="text-xs text-muted-foreground">По одному вопросу на строке</p>}
        {generalInvalid && <FieldError id={`${id}-general-error`}>Добавьте хотя бы один вопрос.</FieldError>}
      </div>

      {draft.categories.map((category, index) => {
        const label = `Категория ${index + 1}`;
        const invalid = invalidCategories.get(category.id);
        const nameInvalid = invalid && (!invalid.name || invalid.name.length > 120);
        const questionsInvalid = invalid && !invalid.questions.length;
        const fieldId = `${id}-${category.id}`;

        return (
          <fieldset key={category.id} className="min-w-0 space-y-2 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={`${fieldId}-name`}>{label}</Label>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0"
                aria-label={`Убрать категорию ${index + 1}`}
                title="Убрать категорию"
                onClick={() => onChange({ ...draft, categories: draft.categories.filter(({ id: itemId }) => itemId !== category.id) })}
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
            <Input
              ref={category.id === focusId ? addedInput : undefined}
              id={`${fieldId}-name`}
              aria-label={`Название категории ${index + 1}`}
              aria-invalid={nameInvalid || undefined}
              aria-describedby={nameInvalid ? `${fieldId}-name-error` : undefined}
              maxLength={120}
              placeholder="Название категории"
              value={category.name}
              onChange={(event) => changeCategory(category.id, 'name', event.target.value)}
            />
            {nameInvalid && <FieldError id={`${fieldId}-name-error`}>{invalid.name ? 'Сократите название до 120 символов.' : 'Введите название категории.'}</FieldError>}
            <Textarea
              aria-label={`Вопросы категории ${index + 1}`}
              aria-invalid={questionsInvalid || undefined}
              aria-describedby={questionsInvalid ? `${fieldId}-questions-error` : generalHint ? `${id}-general-hint` : undefined}
              rows={3}
              className="resize-y"
              placeholder="Вопросы категории"
              value={category.questionText}
              onChange={(event) => changeCategory(category.id, 'questionText', event.target.value)}
            />
            {questionsInvalid && <FieldError id={`${fieldId}-questions-error`}>Добавьте вопрос в эту категорию или уберите её.</FieldError>}
          </fieldset>
        );
      })}

      <Button type="button" variant="outline" onClick={addCategory} className="w-fit gap-2">
        <Plus aria-hidden="true" className="h-4 w-4" /> Категория
      </Button>
    </>
  );
};

const QuestionSetCreateDialog = ({ onClose, onSave, groups, initialDestination, returnFocus }) => {
  const [name, setName] = useState('');
  const [destination, setDestination] = useState(initialDestination);
  const [draft, setDraft] = useState(emptyQuestionDraft);
  const [view, setView] = useState('form');
  const [importText, setImportText] = useState('');
  const [importDraft, setImportDraft] = useState(null);
  const [checkedText, setCheckedText] = useState(null);
  const [validation, setValidation] = useState(false);
  const [invalidAttempt, setInvalidAttempt] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [setId] = useState(() => createQuestionEntityId('set'));
  const [generalId] = useState(() => createQuestionEntityId('subcategory'));
  const heading = useRef(null);
  const scrollArea = useRef(null);

  const titles = { form: 'Создать набор вопросов', paste: 'Вставить список', preview: 'Предпросмотр списка' };
  const stats = useMemo(() => inspectQuestionDraft(view === 'preview' ? importDraft : draft), [draft, importDraft, view]);
  const invalidCategories = new Map(validation ? stats.invalidCategories.map((category) => [category.id, category]) : []);
  const generalInvalid = validation && !stats.total && invalidCategories.size === 0;
  const nameInvalid = validation && !name.trim();
  const destinationValid = groups.length > 0 && (destination === 'all' || groups.some(({ id }) => id === destination));
  const destinationInvalid = validation && !destinationValid;
  const summary = view === 'preview' || (view === 'form' && stats.total)
    ? `${countCategories(stats.parsed.length - stats.invalidCategories.length)} · ${countQuestions(stats.total)}`
    : '';

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (scrollArea.current) scrollArea.current.scrollTop = 0;
  }, [view]);

  useEffect(() => {
    if (invalidAttempt) {
      const field = scrollArea.current?.querySelector('[aria-invalid="true"]');
      field?.scrollIntoView({ block: 'center' });
      field?.focus({ preventScroll: true });
    }
  }, [invalidAttempt]);

  const changeView = (next) => {
    setValidation(false);
    setError('');
    setView(next);
  };

  const preview = () => {
    if (checkedText !== importText) {
      setImportDraft(parseQuestionImport(importText));
      setCheckedText(importText);
    }
    changeView('preview');
  };
  const finishImport = () => {
    setValidation(true);
    if (stats.invalidCategories.length || !stats.total) {
      setInvalidAttempt((attempt) => attempt + 1);
      return;
    }
    setDraft(mergeQuestionDrafts(draft, importDraft));
    if (!name.trim() && importDraft.name.length <= 120) setName(importDraft.name);
    setImportText('');
    setCheckedText(null);
    setImportDraft(null);
    changeView('form');
  };

  const save = async () => {
    if (saving) return;
    setValidation(true);
    setError('');
    const payload = buildQuestionSetFromDraft(setId, name, generalId, draft);
    if (!payload || !destinationValid) {
      setInvalidAttempt((attempt) => attempt + 1);
      return;
    }

    setSaving(true);
    try {
      await onSave(payload, destination);
      onClose();
    } catch (failure) {
      setError(failure.message || 'Не удалось создать набор. Попробуйте ещё раз.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus?.(); }}
        className="flex max-h-[92dvh] max-w-xl flex-col gap-0 overflow-hidden p-0"
      >
        <DialogHeader className="relative shrink-0 px-12 pb-4 pt-5 text-center">
          <DialogTitle ref={heading} tabIndex={-1} className="text-center leading-tight focus:outline-none">{titles[view]}</DialogTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute right-2 top-1.5 h-10 w-10"
            aria-label="Закрыть создание набора"
            disabled={saving}
            onClick={onClose}
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </Button>
        </DialogHeader>

        <div ref={scrollArea} inert={saving} className="min-h-0 min-w-0 flex-auto space-y-4 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-6">
          {view === 'form' && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="new-set-name">Название набора</Label>
                <Input id="new-set-name" maxLength={120} value={name} aria-invalid={nameInvalid || undefined} aria-describedby={nameInvalid ? 'new-set-name-error' : undefined} placeholder="Например, Для друзей" onChange={(event) => setName(event.target.value)} />
                {nameInvalid && <FieldError id="new-set-name-error">Введите название набора.</FieldError>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-set-scope">Где доступен набор</Label>
                <select
                  id="new-set-scope"
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  aria-invalid={destinationInvalid || undefined}
                  aria-describedby={destinationInvalid ? 'new-set-scope-error' : destination === 'all' ? 'new-set-scope-hint' : undefined}
                  className="h-10 w-full truncate rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:text-sm"
                >
                  <option value="">Выберите разговор</option>
                  {groups.map((group) => <option key={group.id} value={group.id}>{group.name}{group.is_archived ? ' (архив)' : ''}</option>)}
                  <option value="all">Для всех моих разговоров</option>
                </select>
                {destinationInvalid && <FieldError id="new-set-scope-error">Выберите один разговор или все.</FieldError>}
                {destination === 'all' && <p id="new-set-scope-hint" className="text-xs text-muted-foreground">
                  {formatRuCount(groups.length, ['разговор', 'разговора', 'разговоров'])}, которыми вы управляете{groups.some(({ is_archived }) => is_archived) ? ', включая архив' : ''}.
                </p>}
              </div>
              <DraftFields key="form" draft={draft} onChange={setDraft} id="new-set" generalLabel={draft.categories.length ? 'Вопросы без категории' : 'Вопросы'} invalidCategories={invalidCategories} generalHint generalInvalid={generalInvalid} />
            </>
          )}
          {view === 'paste' && (
            <div className="space-y-2">
              <Label htmlFor="new-set-import">Текст списка</Label>
              <Textarea
                id="new-set-import"
                value={importText}
                onChange={(event) => setImportText(event.target.value)}
                aria-describedby="new-set-import-hint"
                rows={8}
                className="resize-y"
                placeholder={'Детство:\n1. Каким ты был в школе?\n2. Что тебе нравилось дома?'}
              />
              <p id="new-set-import-hint" className="text-xs text-muted-foreground">
                Если в списке есть категории, укажите заголовки отдельными строками. Например: «Детство:».
              </p>
            </div>
          )}
          {view === 'preview' && (
            <DraftFields key="preview" draft={importDraft} onChange={setImportDraft} id="import-preview" generalLabel="Вопросы без категории" invalidCategories={invalidCategories} generalHint={false} generalInvalid={generalInvalid} />
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-border bg-background px-4 pb-4 pt-3 sm:px-6">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {summary && <p role="status" className="text-xs text-muted-foreground">{summary}</p>}
          <div className="flex flex-wrap justify-end gap-2 [&>button]:min-h-11">
            {view === 'form' && (
              <>
                <Button type="button" variant="outline" onClick={() => changeView('paste')} className="mr-auto gap-2" disabled={saving}>
                  <ClipboardPaste aria-hidden="true" className="h-4 w-4" /> Вставить список
                </Button>
                <Button type="button" onClick={save} disabled={saving}>{saving ? 'Сохраняем…' : 'Создать'}</Button>
              </>
            )}
            {view === 'paste' && (
              <>
                <Button type="button" variant="outline" onClick={() => changeView('form')}>Назад</Button>
                <Button type="button" onClick={preview} disabled={!importText.trim()}>Предпросмотр</Button>
              </>
            )}
            {view === 'preview' && (
              <>
                <Button type="button" variant="outline" onClick={() => changeView('paste')}>К тексту</Button>
                <Button type="button" onClick={finishImport}>Добавить в набор</Button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default QuestionSetCreateDialog;
