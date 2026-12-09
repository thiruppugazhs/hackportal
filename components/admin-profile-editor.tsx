'use client';

import {useEffect, useRef, useState, useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {Camera, Check, Loader2, Trash2, Upload} from 'lucide-react';
import {updateAdminProfile} from '@/app/actions';
import {ALLOWED_AVATAR_MIME_TYPES, MAX_AVATAR_BYTES, validateAvatarFile} from '@/lib/support.mjs';

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'A'
  );
}

export default function AdminProfileEditor({
  name,
  avatarUrl,
}: {
  name: string;
  avatarUrl: string | null;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(name);
  const [savedAvatarUrl, setSavedAvatarUrl] = useState<string | null>(avatarUrl);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setDisplayName(name);
    setSavedAvatarUrl(avatarUrl);
  }, [name, avatarUrl]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const effectivePreview = previewUrl || (removeAvatar ? null : savedAvatarUrl);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setNotice(null);
    const file = event.target.files?.[0];
    if (!file) return;
    const check = validateAvatarFile({type: file.type, size: file.size});
    if (check.error) {
      setError(check.error);
      event.target.value = '';
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(objectUrl);
    setRemoveAvatar(false);
  };

  const handleRemovePhoto = () => {
    setError(null);
    setNotice(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setRemoveAvatar(Boolean(savedAvatarUrl));
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const trimmed = displayName.trim();
    if (trimmed.length < 2 || trimmed.length > 100) {
      setError('Display name must be between 2 and 100 characters.');
      return;
    }

    const formData = new FormData();
    formData.set('name', trimmed);
    if (selectedFile) {
      formData.set('avatar', selectedFile);
    } else if (removeAvatar) {
      formData.set('remove_avatar', '1');
    }

    startTransition(async () => {
      const result = await updateAdminProfile(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setRemoveAvatar(false);
      setDisplayName(result.name);
      setSavedAvatarUrl(result.avatarUrl);
      setNotice('Admin profile updated.');
      router.refresh();
    });
  };

  return (
    <section className="card admin-profile-editor stack" aria-labelledby="admin-profile-edit-heading">
      <div className="profile-section-head">
        <h3 id="admin-profile-edit-heading">Edit admin profile</h3>
        <p className="muted">Update your display name or upload a custom profile picture shown across the workspace.</p>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          <Check size={16} aria-hidden="true" style={{verticalAlign: '-3px', marginRight: 6}} />
          {notice}
        </p>
      )}

      <form className="admin-profile-form" onSubmit={handleSubmit}>
        <div className="admin-avatar-upload">
          <div className="admin-avatar-preview" aria-hidden="true">
            {effectivePreview ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={effectivePreview} alt="" className="profile-avatar-img" />
            ) : (
              <span>{getInitials(displayName || name)}</span>
            )}
          </div>
          <div className="admin-avatar-controls">
            <div className="admin-avatar-buttons">
              <button
                type="button"
                className="btn secondary"
                onClick={() => fileInputRef.current?.click()}
                disabled={isPending}
              >
                {effectivePreview ? <Camera size={15} aria-hidden="true" /> : <Upload size={15} aria-hidden="true" />}
                {effectivePreview ? 'Change photo' : 'Upload photo'}
              </button>
              {effectivePreview && (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={handleRemovePhoto}
                  disabled={isPending}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Remove photo
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={ALLOWED_AVATAR_MIME_TYPES.join(',')}
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Upload admin profile picture"
            />
            <p className="muted admin-avatar-hint">
              PNG, JPG, WebP, or GIF up to {Math.round(MAX_AVATAR_BYTES / (1024 * 1024))} MB.
              {selectedFile ? ` Selected: ${selectedFile.name}` : removeAvatar ? ' Photo will be removed on save.' : ''}
            </p>
          </div>
        </div>

        <div className="admin-profile-name-row">
          <label className="field">
            <span>Display name</span>
            <input
              type="text"
              name="name"
              value={displayName}
              onChange={(event) => {
                setDisplayName(event.target.value);
                setError(null);
                setNotice(null);
              }}
              minLength={2}
              maxLength={100}
              required
              placeholder="Enter admin name"
              disabled={isPending}
            />
          </label>
          <button type="submit" className="btn admin-profile-save-btn" disabled={isPending}>
            {isPending ? (
              <>
                <Loader2 size={15} className="spin" aria-hidden="true" />
                Saving…
              </>
            ) : (
              'Save changes'
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
