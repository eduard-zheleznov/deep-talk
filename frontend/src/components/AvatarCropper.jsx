import React, { useEffect, useRef, useState } from 'react';
import Cropper from 'react-easy-crop';
import { Camera, Trash2, UserRound, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from './ui/button';
import { DialogFooter } from './ui/dialog';
import { avatarThumbnail, loadAvatarPhoto } from '../utils/personContact';

export function useAvatarPicker() {
  const [photo, setPhoto] = useState(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => {
    if (photo) return () => URL.revokeObjectURL(photo.src);
  }, [photo]);
  const choosePhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setReading(true);
    setError('');
    try {
      const loaded = await loadAvatarPhoto(file);
      if (active.current) setPhoto(loaded);
      else URL.revokeObjectURL(loaded.src);
    } catch (err) {
      setError(err.message);
    } finally {
      setReading(false);
    }
  };
  return { photo, setPhoto, reading, error, choosePhoto };
}

export function AvatarPicker({ avatar, onRemove, disabled, picker }) {
  const input = useRef(null);
  const busy = disabled || picker.reading;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 sm:gap-3">
        <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 text-primary sm:h-16 sm:w-16">
          {avatar ? <img src={avatar} alt="Аватар" className="h-full w-full object-cover" /> : <UserRound className="h-7 w-7" />}
        </span>
        <input type="file" hidden ref={input} accept="image/*" aria-label="Фотография" onChange={picker.choosePhoto} />
        <Button type="button" variant="outline" className="px-2 sm:px-4" disabled={busy} onClick={() => input.current.click()}>
          <Camera className="mr-2 h-4 w-4" />{picker.reading ? 'Загрузка…' : avatar ? 'Сменить фото' : 'Добавить фото'}
        </Button>
        {avatar && <Button type="button" variant="ghost" size="icon" disabled={busy} aria-label="Удалить фото" title="Удалить фото" onClick={onRemove}><Trash2 className="h-4 w-4" /></Button>}
      </div>
      {picker.error && <p role="alert" className="text-sm text-destructive">{picker.error}</p>}
    </div>
  );
}

export function AvatarCropper({ photo, onCancel, onApply }) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const [error, setError] = useState('');
  const apply = () => {
    try {
      onApply(avatarThumbnail(photo, area));
    } catch (err) {
      setError(err.message || 'Не удалось обработать фото');
    }
  };
  return (
    <div className="min-w-0 space-y-4">
      <div className="relative mx-auto aspect-square w-full max-w-[min(100%,52dvh,340px)] overflow-hidden rounded-lg bg-muted">
        <Cropper image={photo.src} aspect={1} objectFit="cover" crop={crop} zoom={zoom}
          minZoom={1} maxZoom={8} onCropChange={setCrop} onZoomChange={setZoom}
          onCropComplete={(_, pixels) => setArea(pixels)} />
      </div>
      <div className="flex items-center gap-3 text-muted-foreground">
        <ZoomOut className="h-5 w-5 shrink-0" aria-hidden="true" />
        <input type="range" className="h-10 min-w-0 flex-1 accent-primary" aria-label="Масштаб фото"
          min={1} max={8} step={0.01} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} />
        <ZoomIn className="h-5 w-5 shrink-0" aria-hidden="true" />
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <DialogFooter className="gap-2">
        <Button variant="ghost" type="button" onClick={onCancel}>Отмена</Button>
        <Button type="button" disabled={!area} onClick={apply}>Выбрать фрагмент</Button>
      </DialogFooter>
    </div>
  );
}
