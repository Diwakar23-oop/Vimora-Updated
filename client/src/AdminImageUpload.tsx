import React, { useState } from 'react';
import { ImagePlus } from 'lucide-react';

export default function AdminImageUpload({ onUploaded, label = 'Upload image' }: { onUploaded: (url: string) => void; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (file.size > 2 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a PNG, JPEG or WEBP image under 2 MB.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/admin/media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not upload the image.');
      onUploaded(data.url);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <div>
    <label className="adm-btn ghost adm-image-picker">
      <ImagePlus size={16} />{busy ? 'Uploading…' : label}
      <input type="file" disabled={busy} accept="image/png,image/jpeg,image/webp" onChange={upload} />
    </label>
    {error && <p role="alert">{error}</p>}
  </div>;
}
