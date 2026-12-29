import React, { useState } from 'react';
import Cropper from 'react-easy-crop';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from './ui/button';
import { DialogFooter } from './ui/dialog';
import { avatarThumbnail } from '../utils/personContact';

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
