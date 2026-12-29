import React, { useState } from 'react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';

export function PersonDeleteDialog({ person, onClose, onDelete }) {
  const [saving, setSaving] = useState(false);
  const confirm = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onDelete();
      onClose();
      toast.success('Человек и его заметки удалены');
    } catch (error) {
      toast.error(error.message || 'Не удалось удалить человека');
      setSaving(false);
    }
  };
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">Удалить {person.name}?</AlertDialogTitle>
          <AlertDialogDescription>Все темы и записи этого человека будут удалены без возможности восстановления.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>Отмена</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={confirm} disabled={saving}>
            {saving ? 'Удаляем…' : 'Удалить человека'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
