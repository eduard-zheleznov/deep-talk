import React, { useMemo, useRef, useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './ui/accordion';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import QuestionSetCreateDialog from './QuestionSetCreateDialog';
import { Layers3, Link2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { DEFAULT_SUBCATEGORY_NAME, formatRuCount, getSetStats, normalizeQuestionSets } from '../utils/questionSets';
import { canDeleteCategory, canDeleteQuestion, editCopies, questionDestination } from '../utils/questionSetEditor';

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
  entries,
  onUpdate,
  onDeleteSet,
  onCreateSet,
  onAttachSet,
  groups,
  onOpenChange,
}) => {
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const [attachedTo, setAttachedTo] = useState([]);
  const [attachError, setAttachError] = useState('');
  const [itemEditor, setItemEditor] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [itemName, setItemName] = useState('');
  const [itemQuestion, setItemQuestion] = useState('');
  const [destination, setDestination] = useState('general');
  const [saving, setSaving] = useState(false);
  const createButton = useRef(null);
  const records = useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  const questionSets = useMemo(() => normalizeQuestionSets(
    entries.map(({ key, question_set: item }) => ({ ...item, id: key }))
  ), [entries]);

  const startAttachment = (key, created = false) => {
    setAttachedTo(records.get(key)?.group_ids || []);
    setAttachError('');
    setAttachment({ key, step: created ? 'created' : 'groups' });
  };
  const attach = async () => {
    setSaving(true);
    setAttachError('');
    try {
      await onAttachSet(attachment.key, added, removed);
      setAttachment(null);
    } catch (error) {
      setAttachError(error.message || 'Не удалось сохранить связи.');
    } finally {
      setSaving(false);
    }
  };
  const openItemEditor = (type, setId, subcategory = null, questionIndex = null) => {
    const general = !subcategory || subcategory.name.toLowerCase() === DEFAULT_SUBCATEGORY_NAME.toLowerCase();
    setDestination(general ? 'general' : `category:${subcategory.id}`);
    const questionSet = questionSets.find((item) => item.id === setId);
    const question = questionIndex === null ? '' : subcategory?.questions[questionIndex] || '';
    setItemEditor({ type, setId, subcategoryId: subcategory?.id, questionIndex, setLabel: questionSet?.name || '' });
    setItemName(type === 'set' ? questionSet?.name || '' : type === 'category-edit' ? subcategory.name : '');
    setItemQuestion(question);
  };

  const saveItem = async () => {
    const needsName = itemEditor?.type === 'set' || itemEditor?.type === 'category-edit' || (chooseDestination && destination === 'new');
    const needsQuestion = itemEditor?.type === 'question-add' || itemEditor?.type === 'question-edit';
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
      const target = chooseDestination ? questionDestination(editedSet, destination, itemName) : itemEditor;
      await onUpdate(editCopies(records.get(itemEditor.setId), target, {
        name: target.name ?? itemName,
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
      const record = records.get(deleteTarget.setId);
      if (record?.copies?.length) {
        return `Все одинаковые копии набора «${deleteTarget.setLabel}» будут удалены из библиотеки и связанных разговоров. История сохранится.`;
      }
      return record?.kind === 'legacy'
        ? `Эта версия набора «${deleteTarget.setLabel}» будет удалена из ${countLabel(record.group_ids.length, ['разговора', 'разговоров', 'разговоров'])}. История сохранится.`
        : `Набор «${deleteTarget.setLabel}» исчезнет из твоей библиотеки и всех разговоров, где подключён. История сохранится.`;
    }
    const scope = 'Изменение применится во всех разговорах, где подключён этот набор.';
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
      if (deleteTarget.type === 'set') {
        await onDeleteSet(records.get(deleteTarget.setId));
      } else {
        await onUpdate(editCopies(records.get(deleteTarget.setId), deleteTarget));
      }
      setDeleteTarget(null);
    } catch (error) {
      toast.error(error.message || 'Не удалось удалить элемент');
    } finally {
      setSaving(false);
    }
  };

  const titleForEditor = () => ({
    set: 'Переименовать набор',
    'category-edit': 'Изменить категорию',
    'question-add': 'Добавить вопрос',
    'question-edit': 'Изменить вопрос',
  }[itemEditor?.type] || 'Изменить');
  const attachmentRecord = records.get(attachment?.key);
  const editedSet = questionSets.find(({ id }) => id === itemEditor?.setId);
  const chooseDestination = itemEditor?.type === 'question-add';
  const original = attachmentRecord?.group_ids || [];
  const added = attachedTo.filter((id) => !original.includes(id));
  const removed = original.filter((id) => !attachedTo.includes(id));

  return (
    <>
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent aria-describedby={undefined} className="flex max-h-[92dvh] max-w-3xl flex-col overflow-hidden p-0">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="absolute right-3 top-3 z-50 rounded-full bg-muted p-2 opacity-80 transition-opacity hover:bg-accent hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            aria-label="Закрыть настройки вопросов"
            title="Закрыть"
          >
            <X className="h-4 w-4" />
          </button>

          <DialogHeader className="px-12 pb-3 pt-6 text-center sm:px-6">
            <DialogTitle className="text-center text-base leading-tight sm:text-lg">Настройки наборов и вопросов</DialogTitle>
            <p className="text-center text-sm text-muted-foreground">
              {countLabel(questionSets.length, ['набор', 'набора', 'наборов'])} · {countLabel(questionSets.reduce((sum, item) => sum + item.subcategories.length, 0), ['категория', 'категории', 'категорий'])}
            </p>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col px-4 pb-5 sm:px-6">
            <Button ref={createButton} onClick={() => setCreateDialogOpen(true)} className="mb-3 h-11 flex-shrink-0 gap-2">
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
                    const record = records.get(questionSet.id);
                    const groupNames = groups.filter(({ id }) => record.group_ids.includes(id)).map(({ name }) => name);

                    return (
                      <AccordionItem key={questionSet.id} value={questionSet.id} className="overflow-hidden rounded-lg border bg-card px-3 shadow-sm sm:px-4">
                        <div className="grid items-center sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-2">
                          <AccordionTrigger className="min-w-0 flex-1 gap-2 py-3 hover:no-underline">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                              <Layers3 className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1 text-left">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="break-words font-medium leading-snug">{questionSet.name}</span>
                              </span>
                              <span className="mt-1 block text-xs text-muted-foreground">
                                {countLabel(stats.subcategories, ['категория', 'категории', 'категорий'])} · {countLabel(stats.totalQuestions, ['вопрос', 'вопроса', 'вопросов'])}
                              </span>
                              {groupNames.length > 0 && (
                                <span className="mt-1 block break-words text-xs text-muted-foreground" title={groupNames.join(', ')}>
                                  {groupNames.slice(0, 2).join(', ')}{groupNames.length > 2 ? ` · +${groupNames.length - 2}` : ''}
                                </span>
                              )}
                            </span>
                          </AccordionTrigger>
                          <div className="flex items-center justify-end gap-1 border-t border-border/60 py-1 sm:border-0">
                            <IconAction label={`Переименовать набор «${questionSet.name}»`} icon={Pencil} onClick={() => openItemEditor('set', questionSet.id)} />
                            <IconAction label={`Добавить вопрос в набор «${questionSet.name}»`} icon={Plus} onClick={() => openItemEditor('question-add', questionSet.id)} />
                            {record.kind === 'personal' && groups.length > 0 && (
                              <IconAction label={`Изменить связи набора «${questionSet.name}» с разговорами`} icon={Link2} onClick={() => startAttachment(questionSet.id)} />
                            )}
                            <IconAction
                              label={`Удалить набор «${questionSet.name}»`}
                              icon={Trash2}
                              destructive
                              onClick={() => requestDelete({ type: 'set', setId: questionSet.id }, questionSet)}
                            />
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
                                    </div>

                                    <AccordionContent>
                                      <div className="space-y-1 border-t border-border/50 pt-2">
                                        {subcategory.questions.map((question, questionIndex) => {
                                          const canRemoveQuestion = canDeleteQuestion(questionSet);
                                          return (
                                            <div key={`${subcategory.id}_${questionIndex}`} className="flex items-start gap-1 rounded-md py-2 pl-2 pr-0 transition-colors hover:bg-muted/40">
                                              <p className="min-w-0 flex-1 break-words pt-1 text-sm leading-relaxed">{question}</p>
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
          onClose={() => setCreateDialogOpen(false)}
          onSave={async (questionSet) => {
            await onCreateSet(questionSet);
            startAttachment(questionSet.id, true);
          }}
          returnFocus={() => createButton.current?.focus()}
        />
      )}

      <Dialog open={Boolean(attachment)} onOpenChange={(value) => { if (!value && !saving) setAttachment(null); }}>
        <DialogContent className="flex max-h-[88dvh] max-w-lg flex-col">
          <DialogHeader>
            <DialogTitle>{attachment?.step === 'created' ? 'Набор создан' : 'Связи с разговорами'}</DialogTitle>
            <DialogDescription className="break-words">{attachmentRecord?.question_set.name}</DialogDescription>
          </DialogHeader>
          {attachment?.step === 'created' ? (
            <div className="flex flex-wrap justify-end gap-2">
              {groups.length > 0 && <Button variant="outline" onClick={() => setAttachment({ ...attachment, step: 'groups' })}>Добавить в разговоры</Button>}
              <Button onClick={() => setAttachment(null)}>Готово</Button>
            </div>
          ) : (
            <>
              <div className="min-h-0 space-y-1 overflow-y-auto">
                {groups.map((group) => {
                  const connected = attachedTo.includes(group.id);
                  return (
                    <label key={group.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted">
                      <Checkbox checked={connected} disabled={saving}
                        onCheckedChange={(checked) => setAttachedTo((ids) => checked === true ? [...ids, group.id] : ids.filter((id) => id !== group.id))} />
                      <span className="min-w-0 flex-1 break-words text-sm">{group.name}{group.is_archived ? ' (архив)' : ''}</span>
                    </label>
                  );
                })}
              </div>
              {attachError && <p role="alert" className="text-sm text-destructive">{attachError}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setAttachment(null)} disabled={saving}>Отмена</Button>
                <Button onClick={attach} disabled={saving || !(added.length || removed.length)}>{saving ? 'Сохраняем…' : 'Сохранить'}</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!itemEditor} onOpenChange={(isOpen) => { if (!isOpen) setItemEditor(null); }}>
        <DialogContent aria-describedby={undefined} className="max-h-[90dvh] max-w-lg overflow-y-auto">
          <button type="button" onClick={() => setItemEditor(null)} className="absolute right-3 top-3 z-50 rounded-full bg-muted p-2 opacity-80 hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2" aria-label="Закрыть редактирование" title="Закрыть">
            <X className="h-4 w-4" />
          </button>
          <DialogHeader>
            <DialogTitle>{titleForEditor()}</DialogTitle>
          </DialogHeader>

          {chooseDestination && (
            <div className="min-w-0 space-y-2">
              <Label htmlFor="questionDestination">Категория</Label>
              <select id="questionDestination" value={destination} onChange={(event) => setDestination(event.target.value)}
                className="h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <option value="general">Без категории</option>
                {editedSet?.subcategories.filter(({ name }) => name.toLowerCase() !== DEFAULT_SUBCATEGORY_NAME.toLowerCase()).map((category) => (
                  <option key={category.id} value={`category:${category.id}`}>{category.name}</option>
                ))}
                <option value="new">Новая категория</option>
              </select>
            </div>
          )}

          {(itemEditor?.type === 'set' || itemEditor?.type === 'category-edit' || (chooseDestination && destination === 'new')) && (
            <div className="space-y-2">
              <Label htmlFor="itemName">{itemEditor?.type === 'set' ? 'Название набора' : 'Название категории'}</Label>
              <Input id="itemName" value={itemName} onChange={(event) => setItemName(event.target.value)} autoFocus maxLength={120} />
            </div>
          )}

          {(itemEditor?.type === 'question-add' || itemEditor?.type === 'question-edit') && (
            <div className="space-y-2">
              <Label htmlFor="itemQuestion">Текст вопроса</Label>
              <Textarea id="itemQuestion" value={itemQuestion} onChange={(event) => setItemQuestion(event.target.value)} rows={4} maxLength={2000} className="resize-y" autoFocus={!chooseDestination} />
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
