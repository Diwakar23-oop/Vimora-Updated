import React, { useState } from 'react';
import { ImagePlus } from 'lucide-react';

export default function AdminImageUpload({ onUploaded, label = 'Upload image', multiple = false }: {
  onUploaded: (url: string) => void; label?: string; multiple?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    setError('');
    if (files.length > 10) {
      setError('Choose up to 10 images at a time.');
      return;
    }
    setBusy(true);
    const failures: string[] = [];
    try {
      for (const file of files) {
        if (file.size > 2 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          failures.push(`${file.name}: choose a PNG, JPEG or WEBP image under 2 MB.`);
          continue;
        }
        try {
          const response = await fetch('/api/admin/media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.message || 'Could not upload the image.');
          if (typeof data.url !== 'string') throw new Error('The image upload returned an invalid URL.');
          onUploaded(data.url);
        } catch (failure) {
          failures.push(`${file.name}: ${failure instanceof Error ? failure.message : 'Could not upload the image.'}`);
        }
      }
      if (failures.length) setError(failures.join(' '));
    } finally { setBusy(false); }
  }

  return <div>
    <label className="adm-btn ghost adm-image-picker">
      <ImagePlus size={16} />{busy ? 'Uploading…' : label}
      <input type="file" disabled={busy} multiple={multiple} accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={upload} />
    </label>
    {error && <p role="alert">{error}</p>}
  </div>;
}
