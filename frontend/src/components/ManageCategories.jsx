import React, { useMemo, useRef, useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './ui/accordion';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import QuestionSetCreateDialog from './QuestionSetCreateDialog';
import { Layers3, LockKeyhole, Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { formatRuCount, getSetStats, normalizeQuestionSet, normalizeQuestionSets } from '../utils/questionSets';
import { canDeleteCategory, canDeleteQuestion, deleteQuestionSetItem, GLOBAL_QUESTION_SET_IDS, updateQuestionSetItem } from '../utils/questionSetEditor';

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
  onCreateSet,
  groups,
  selectedGroup,
  onSelectGroup,
  loadingSets,
  loadSetsFailed,
  onReloadSets,
  canManageGlobalSet = false,
  open: controlledOpen,
  onOpenChange,
  trigger,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [itemEditor, setItemEditor] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [itemName, setItemName] = useState('');
  const [itemQuestion, setItemQuestion] = useState('');
  const [saving, setSaving] = useState(false);
  const createButton = useRef(null);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange || setInternalOpen;

  const questionSets = useMemo(() => normalizeQuestionSets(categories), [categories]);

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

  const requestDelete = (target, questionSet, subcategory = null, questionIndex = null) => {
    const shared = { ...target, setLabel: questionSet.name, categoryLabel: subcategory?.name || '', groupName: selectedGroup?.name };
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
      return `Набор «${deleteTarget.setLabel}» будет удалён только из разговора «${deleteTarget.groupName}». В остальных разговорах ничего не изменится.`;
    }
    const scope = GLOBAL_QUESTION_SET_IDS.has(deleteTarget?.setId)
      ? 'Изменение затронет общий набор во всех разговорах.'
      : `Изменение затронет только разговор «${deleteTarget?.groupName}».`;
    if (deleteTarget?.type === 'category') {
      return `Категория «${deleteTarget.categoryLabel}» и её вопросы будут удалены из набора «${deleteTarget.setLabel}». ${scope}`;
    }
    const questionSet = questionSets.find((item) => item.id === deleteTarget?.setId);
    const subcategory = questionSet?.subcategories.find((item) => item.id === deleteTarget?.subcategoryId);
    const removesCategory = subcategory?.questions.length === 1;
    return removesCategory
      ? `Вопрос будет удалён вместе с категорией «${deleteTarget?.categoryLabel}»: это её последний вопрос. ${scope}`
      : `Вопрос будет удалён из категории «${deleteTarget?.categoryLabel}». ${scope}`;
  };

  const confirmDelete = async (event) => {
    event.preventDefault();
    if (!deleteTarget || saving) return;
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
            {selectedGroup && !loadingSets && !loadSetsFailed && <p className="text-center text-sm text-muted-foreground">
              {countLabel(questionSets.length, ['набор', 'набора', 'наборов'])} · {countLabel(questionSets.reduce((sum, item) => sum + item.subcategories.length, 0), ['категория', 'категории', 'категорий'])}
            </p>}
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col px-4 pb-5 sm:px-6">
            <div className="mb-3 shrink-0 space-y-1.5">
              <Label htmlFor="question-settings-group">Разговор</Label>
              <select id="question-settings-group" value={selectedGroup?.id || ''} onChange={(event) => onSelectGroup(event.target.value)} className="h-10 w-full truncate rounded-md border border-input bg-background px-3 text-base focus-visible:ring-1 focus-visible:ring-ring md:text-sm">
                <option value="">Выберите разговор</option>
                {groups.map((group) => <option key={group.id} value={group.id}>{group.name}{group.is_archived ? ' (архив)' : ''}</option>)}
              </select>
            </div>
            <Button ref={createButton} onClick={() => setCreateDialogOpen(true)} className="mb-3 h-11 flex-shrink-0 gap-2">
              <Plus className="h-4 w-4" />
              Создать набор вопросов
            </Button>

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {!selectedGroup ? (
                <p className="p-3 text-center text-sm text-muted-foreground">Выберите разговор, чтобы увидеть его наборы.</p>
              ) : loadingSets ? (
                <p role="status" className="p-3 text-center text-sm text-muted-foreground">Загрузка наборов…</p>
              ) : loadSetsFailed ? (
                <div className="space-y-2 p-3 text-center">
                  <p role="alert" className="text-sm text-muted-foreground">Не удалось загрузить наборы.</p>
                  <Button type="button" variant="outline" onClick={onReloadSets}>Повторить</Button>
                </div>
              ) : questionSets.length === 0 ? (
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

      {createDialogOpen && (
        <QuestionSetCreateDialog
          groups={groups}
          initialDestination={selectedGroup?.id || ''}
          onClose={() => setCreateDialogOpen(false)}
          onSave={onCreateSet}
          returnFocus={() => createButton.current?.focus()}
        />
      )}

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

      <AlertDialog open={!!deleteTarget} onOpenChange={(isOpen) => { if (!isOpen && !saving) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteTarget?.type === 'set' ? 'Удалить набор?' : deleteTarget?.type === 'category' ? 'Удалить категорию?' : 'Удалить вопрос?'}
            </AlertDialogTitle>
            <AlertDialogDescription className="break-words">{deleteDescription()}</AlertDialogDescription>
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
