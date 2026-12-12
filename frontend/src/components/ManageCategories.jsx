import React, { useMemo, useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './ui/accordion';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { RadioGroup, RadioGroupItem } from './ui/radio-group';
import { Textarea } from './ui/textarea';
import { Layers3, LockKeyhole, Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { formatRuCount, getSetStats, normalizeQuestionSet, normalizeQuestionSets, parseQuestionSetText } from '../utils/questionSets';
import { canDeleteCategory, canDeleteQuestion, deleteQuestionSetItem, GLOBAL_QUESTION_SET_IDS, updateQuestionSetItem } from '../utils/questionSetEditor';

const EXAMPLE_TEXT = `Что ты любил делать в детстве?
Какой семейный момент ты чаще всего вспоминаешь?

## Детство
Каким ты был в школе?
Что тебе особенно нравилось дома?

## Семейные традиции
Какая традиция была для тебя важной?`;

const IconAction = ({ label, icon: Icon, onClick, destructive = false, disabled = false }) => (
  <Button
    type="button"
    variant="ghost"
    size="icon"
    className={`h-9 w-9 shrink-0 ${destructive ? 'text-destructive hover:bg-destructive/10 hover:text-destructive' : 'text-muted-foreground hover:text-foreground'}`}
    aria-label={label}
    title={label}
    onClick={onClick}
    disabled={disabled}
  >
    <Icon className="h-4 w-4" aria-hidden="true" />
  </Button>
);

const countLabel = (count, forms) => formatRuCount(count, forms);

export const ManageCategories = ({
  categories,
  onUpdate,
  onUpdateForAllGroups,
  canManageGlobalSet = false,
  open: controlledOpen,
  onOpenChange,
  trigger,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [itemEditor, setItemEditor] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [setName, setSetName] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemQuestion, setItemQuestion] = useState('');
  const [setScope, setSetScope] = useState('current');
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange || setInternalOpen;

  const questionSets = useMemo(() => normalizeQuestionSets(categories), [categories]);
  const parsedPreview = useMemo(() => parseQuestionSetText(questionText, setName), [questionText, setName]);
  const previewStats = useMemo(() => getSetStats(parsedPreview), [parsedPreview]);

  const startCreate = () => {
    setSetName('');
    setQuestionText('');
    setSetScope('current');
    setStep(1);
    setCreateDialogOpen(true);
  };

  const openItemEditor = (type, setId, subcategory = null, questionIndex = null) => {
    const questionSet = questionSets.find((item) => item.id === setId);
    const question = questionIndex === null ? '' : subcategory?.questions[questionIndex] || '';
    setItemEditor({ type, setId, subcategoryId: subcategory?.id, questionIndex, setLabel: questionSet?.name || '' });
    setItemName(type === 'set' ? questionSet?.name || '' : subcategory?.name || '');
    setItemQuestion(question);
  };

  const saveItem = async () => {
    const needsName = itemEditor?.type === 'set' || itemEditor?.type === 'category-add' || itemEditor?.type === 'category-edit';
    const needsQuestion = itemEditor?.type === 'category-add' || itemEditor?.type === 'question-add' || itemEditor?.type === 'question-edit';
    if (needsName && !itemName.trim()) {
      toast.error('Введите название');
      return;
    }
    if (needsQuestion && !itemQuestion.trim()) {
      toast.error('Введите текст вопроса');
      return;
    }

    setSaving(true);
    try {
      await onUpdate(updateQuestionSetItem(questionSets, itemEditor, {
        name: itemName,
        question: itemQuestion,
      }));
      setItemEditor(null);
    } catch (error) {
      toast.error(error.message || 'Не удалось сохранить изменения');
    } finally {
      setSaving(false);
    }
  };

  const saveNewSet = async () => {
    if (!setName.trim()) {
      toast.error('Введите название набора');
      setStep(1);
      return;
    }

    const newSet = parseQuestionSetText(questionText, setName.trim());
    if (newSet.subcategories.length === 0) {
      toast.error('Добавьте хотя бы один вопрос');
      return;
    }

    setSaving(true);
    try {
      if (setScope === 'all') {
        await onUpdateForAllGroups(newSet);
      } else {
        await onUpdate([...questionSets, newSet]);
      }
      setCreateDialogOpen(false);
    } catch (error) {
      toast.error(error.message || 'Не удалось создать набор');
    } finally {
      setSaving(false);
    }
  };

  const requestDelete = (target, questionSet, subcategory = null, questionIndex = null) => {
    const shared = { ...target, setLabel: questionSet.name, categoryLabel: subcategory?.name || '' };
    if (target.type === 'category' && !canDeleteCategory(questionSet)) {
      toast.error('В наборе должна остаться хотя бы одна категория');
      return;
    }
    if (target.type === 'question' && !canDeleteQuestion(questionSet)) {
      toast.error('В наборе должен остаться хотя бы один вопрос. Удалите набор целиком или сначала добавьте ещё вопрос.');
      return;
    }
    setDeleteTarget({ ...shared, questionIndex });
  };

  const deleteDescription = () => {
    if (deleteTarget?.type === 'set') {
      return `Набор «${deleteTarget.setLabel}» и все его категории и вопросы будут удалены.`;
    }
    if (deleteTarget?.type === 'category') {
      return `Категория «${deleteTarget.categoryLabel}» и её вопросы будут удалены из набора «${deleteTarget.setLabel}».`;
    }
    const questionSet = questionSets.find((item) => item.id === deleteTarget?.setId);
    const subcategory = questionSet?.subcategories.find((item) => item.id === deleteTarget?.subcategoryId);
    const removesCategory = subcategory?.questions.length === 1;
    return removesCategory
      ? `Вопрос будет удалён. Это последний вопрос категории «${deleteTarget?.categoryLabel}», поэтому категория тоже будет удалена.`
      : `Вопрос будет удалён из категории «${deleteTarget?.categoryLabel}».`;
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await onUpdate(deleteQuestionSetItem(questionSets, deleteTarget));
      setDeleteTarget(null);
    } catch (error) {
      toast.error(error.message || 'Не удалось удалить элемент');
    } finally {
      setSaving(false);
    }
  };

  const titleForEditor = () => ({
    set: 'Переименовать набор',
    'category-add': 'Добавить категорию',
    'category-edit': 'Изменить категорию',
    'question-add': 'Добавить вопрос',
    'question-edit': 'Изменить вопрос',
  }[itemEditor?.type] || 'Изменить');

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        {trigger !== null && (
          <DialogTrigger asChild>
            {trigger || <Button variant="ghost" size="icon" className="rounded-full" aria-label="Настройки вопросов"><Layers3 className="h-5 w-5" /></Button>}
          </DialogTrigger>
        )}
        <DialogContent className="flex max-h-[92dvh] max-w-3xl flex-col overflow-hidden p-0">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="absolute right-3 top-3 z-50 rounded-full bg-muted p-2 opacity-80 transition-opacity hover:bg-accent hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            aria-label="Закрыть настройки вопросов"
            title="Закрыть"
          >
            <X className="h-4 w-4" />
          </button>

          <DialogHeader className="px-12 pb-3 pt-6 text-center sm:px-6">
            <DialogTitle className="text-center text-base leading-tight sm:text-lg">Настройки наборов и вопросов</DialogTitle>
            <p className="text-sm text-muted-foreground">
              {countLabel(questionSets.length, ['набор', 'набора', 'наборов'])} · {countLabel(questionSets.reduce((sum, item) => sum + item.subcategories.length, 0), ['категория', 'категории', 'категорий'])}
            </p>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col px-4 pb-5 sm:px-6">
            <Button onClick={startCreate} className="mb-3 h-11 flex-shrink-0 gap-2">
              <Plus className="h-4 w-4" />
              Создать набор вопросов
            </Button>

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {questionSets.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  Наборов вопросов пока нет. Создайте первый набор.
                </div>
              ) : (
                <Accordion type="multiple" className="space-y-2">
                  {questionSets.map((questionSet) => {
                    const stats = getSetStats(questionSet);
                    const isGlobalSet = GLOBAL_QUESTION_SET_IDS.has(questionSet.id);
                    const isReadOnly = isGlobalSet && !canManageGlobalSet;

                    return (
                      <AccordionItem key={questionSet.id} value={questionSet.id} className="overflow-hidden rounded-lg border bg-card px-3 shadow-sm sm:px-4">
                        <div className="flex items-center gap-1">
                          <AccordionTrigger className="min-w-0 flex-1 gap-2 py-3 hover:no-underline">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                              <Layers3 className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1 text-left">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="break-words font-medium leading-snug">{questionSet.name}</span>
                                {isGlobalSet && <span className="text-xs font-medium text-muted-foreground">Общий</span>}
                              </span>
                              <span className="mt-1 block text-xs text-muted-foreground">
                                {countLabel(stats.subcategories, ['категория', 'категории', 'категорий'])} · {countLabel(stats.totalQuestions, ['вопрос', 'вопроса', 'вопросов'])}
                              </span>
                            </span>
                          </AccordionTrigger>
                          <div className="flex shrink-0 items-center gap-0">
                            {isReadOnly ? (
                              <span className="grid h-9 w-9 place-items-center text-muted-foreground" title="Изменять общий набор может главный администратор" aria-label="Общий набор доступен только для просмотра">
                                <LockKeyhole className="h-4 w-4" />
                              </span>
                            ) : (
                              <>
                                <IconAction label={`Переименовать набор «${questionSet.name}»`} icon={Pencil} onClick={() => openItemEditor('set', questionSet.id)} />
                                <IconAction label={`Добавить категорию в набор «${questionSet.name}»`} icon={Plus} onClick={() => openItemEditor('category-add', questionSet.id)} />
                                {!isGlobalSet && (
                                  <IconAction
                                    label={`Удалить набор «${questionSet.name}»`}
                                    icon={Trash2}
                                    destructive
                                    onClick={() => requestDelete({ type: 'set', setId: questionSet.id }, questionSet)}
                                  />
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        <AccordionContent>
                          {questionSet.subcategories.length === 0 ? (
                            <p className="border-t border-border/60 py-3 text-sm text-muted-foreground">В наборе пока нет категорий.</p>
                          ) : (
                            <Accordion type="multiple" className="border-t border-border/60">
                              {questionSet.subcategories.map((subcategory) => {
                                const canRemove = canDeleteCategory(questionSet);
                                return (
                                  <AccordionItem key={subcategory.id} value={subcategory.id} className="border-b border-border/60 last:border-b-0">
                                    <div className="flex items-center gap-1">
                                      <AccordionTrigger className="min-w-0 flex-1 gap-2 py-3 hover:no-underline">
                                        <span className="min-w-0 flex-1 break-words text-left font-medium leading-snug">{subcategory.name}</span>
                                        <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                                          {countLabel(subcategory.questions.length, ['вопрос', 'вопроса', 'вопросов'])}
                                        </span>
                                      </AccordionTrigger>
                                      {!isReadOnly && (
                                        <div className="flex shrink-0 items-center gap-0">
                                          <IconAction label={`Добавить вопрос в категорию «${subcategory.name}»`} icon={Plus} onClick={() => openItemEditor('question-add', questionSet.id, subcategory)} />
                                          <IconAction label={`Изменить категорию «${subcategory.name}»`} icon={Pencil} onClick={() => openItemEditor('category-edit', questionSet.id, subcategory)} />
                                          <IconAction
                                            label={`Удалить категорию «${subcategory.name}»`}
                                            icon={Trash2}
                                            destructive
                                            disabled={!canRemove}
                                            onClick={() => requestDelete({ type: 'category', setId: questionSet.id, subcategoryId: subcategory.id }, questionSet, subcategory)}
                                          />
                                        </div>
                                      )}
                                    </div>

                                    <AccordionContent>
                                      <div className="space-y-1 border-t border-border/50 pt-2">
                                        {subcategory.questions.map((question, questionIndex) => {
                                          const canRemoveQuestion = canDeleteQuestion(questionSet);
                                          return (
                                            <div key={`${subcategory.id}_${questionIndex}`} className="flex items-start gap-1 rounded-md py-2 pl-2 pr-0 transition-colors hover:bg-muted/40">
                                              <p className="min-w-0 flex-1 break-words pt-1 text-sm leading-relaxed">{question}</p>
                                              {!isReadOnly && (
                                                <div className="flex shrink-0 items-center gap-0">
                                                  <IconAction label="Изменить вопрос" icon={Pencil} onClick={() => openItemEditor('question-edit', questionSet.id, subcategory, questionIndex)} />
                                                  <IconAction
                                                    label="Удалить вопрос"
                                                    icon={Trash2}
                                                    destructive
                                                    disabled={!canRemoveQuestion}
                                                    onClick={() => requestDelete({ type: 'question', setId: questionSet.id, subcategoryId: subcategory.id }, questionSet, subcategory, questionIndex)}
                                                  />
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </AccordionContent>
                                  </AccordionItem>
                                );
                              })}
                            </Accordion>
                          )}
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={createDialogOpen} onOpenChange={(isOpen) => { setCreateDialogOpen(isOpen); if (!isOpen) setStep(1); }}>
        <DialogContent className="flex max-h-[92dvh] max-w-xl flex-col overflow-hidden p-0">
          <button type="button" onClick={() => setCreateDialogOpen(false)} className="absolute right-3 top-3 z-50 rounded-full bg-muted p-2 opacity-80 hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2" aria-label="Закрыть создание набора" title="Закрыть">
            <X className="h-4 w-4" />
          </button>
          <DialogHeader className="px-6 pb-2 pt-6 text-center">
            <DialogTitle className="text-center">Создать набор вопросов</DialogTitle>
            <p className="text-sm text-muted-foreground">{step === 1 ? 'Название набора' : step === 2 ? 'Где будет доступен набор' : 'Добавьте вопросы и категории'}</p>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col p-6 pt-2">
            {step === 1 && (
              <div className="flex min-h-0 flex-1 flex-col gap-4">
                <div className="space-y-2">
                  <Label htmlFor="setName">Название набора</Label>
                  <Input id="setName" placeholder="Например: Разговор с родителями" value={setName} onChange={(event) => setSetName(event.target.value)} className="h-12 text-base" autoFocus />
                </div>
                <div className="flex-1" />
                <Button onClick={() => setStep(2)} className="h-12" disabled={!setName.trim()}>Далее</Button>
              </div>
            )}

            {step === 2 && (
              <div className="flex min-h-0 flex-1 flex-col gap-4">
                <RadioGroup value={setScope} onValueChange={setSetScope} className="space-y-3">
                  <div className="flex items-center gap-3 rounded-lg border p-3">
                    <RadioGroupItem value="current" id="current-set" />
                    <Label htmlFor="current-set" className="cursor-pointer font-normal">Для текущего разговора</Label>
                  </div>
                  <div className="flex items-center gap-3 rounded-lg border p-3">
                    <RadioGroupItem value="all" id="all-sets" />
                    <Label htmlFor="all-sets" className="cursor-pointer font-normal">Для всех разговоров</Label>
                  </div>
                </RadioGroup>
                <div className="flex-1" />
                <div className="flex gap-3">
                  <Button onClick={() => setStep(1)} variant="outline" className="h-12 flex-1">Назад</Button>
                  <Button onClick={() => setStep(3)} className="h-12 flex-1">Далее</Button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="rounded-lg bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                  Оставьте вопросы без заголовка, чтобы собрать их в «Общие вопросы», или добавьте названия категорий строками с ##.
                </div>
                <Textarea
                  id="questionText"
                  aria-label="Вопросы и категории набора"
                  placeholder={EXAMPLE_TEXT}
                  value={questionText}
                  onChange={(event) => setQuestionText(event.target.value)}
                  className="my-4 min-h-[220px] flex-1 resize-none text-base"
                  autoFocus
                />
                <div className="space-y-3">
                  <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                    {countLabel(previewStats.subcategories, ['категория', 'категории', 'категорий'])} · {countLabel(previewStats.totalQuestions, ['вопрос', 'вопроса', 'вопросов'])}
                  </div>
                  <div className="flex gap-3">
                    <Button onClick={() => setStep(2)} variant="outline" className="h-12 flex-1">Назад</Button>
                    <Button onClick={saveNewSet} className="h-12 flex-1" disabled={saving || previewStats.totalQuestions === 0}>{saving ? 'Сохранение…' : 'Создать'}</Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!itemEditor} onOpenChange={(isOpen) => { if (!isOpen) setItemEditor(null); }}>
        <DialogContent className="max-w-lg">
          <button type="button" onClick={() => setItemEditor(null)} className="absolute right-3 top-3 z-50 rounded-full bg-muted p-2 opacity-80 hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2" aria-label="Закрыть редактирование" title="Закрыть">
            <X className="h-4 w-4" />
          </button>
          <DialogHeader>
            <DialogTitle>{titleForEditor()}</DialogTitle>
          </DialogHeader>

          {(itemEditor?.type === 'set' || itemEditor?.type.startsWith('category-')) && (
            <div className="space-y-2">
              <Label htmlFor="itemName">{itemEditor?.type === 'set' ? 'Название набора' : 'Название категории'}</Label>
              <Input id="itemName" value={itemName} onChange={(event) => setItemName(event.target.value)} autoFocus maxLength={120} />
            </div>
          )}

          {itemEditor?.type === 'category-add' && (
            <div className="space-y-2">
              <Label htmlFor="firstQuestion">Первый вопрос в категории</Label>
              <Textarea id="firstQuestion" value={itemQuestion} onChange={(event) => setItemQuestion(event.target.value)} rows={3} className="resize-y" autoFocus />
            </div>
          )}

          {(itemEditor?.type === 'question-add' || itemEditor?.type === 'question-edit') && (
            <div className="space-y-2">
              <Label htmlFor="itemQuestion">Текст вопроса</Label>
              <Textarea id="itemQuestion" value={itemQuestion} onChange={(event) => setItemQuestion(event.target.value)} rows={4} className="resize-y" autoFocus />
            </div>
          )}

          <Button onClick={saveItem} disabled={saving} className="h-11 w-full">
            {saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(isOpen) => { if (!isOpen) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteTarget?.type === 'set' ? 'Удалить набор?' : deleteTarget?.type === 'category' ? 'Удалить категорию?' : 'Удалить вопрос?'}
            </AlertDialogTitle>
            <AlertDialogDescription>{deleteDescription()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={saving} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {saving ? 'Удаление…' : 'Удалить'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default ManageCategories;
