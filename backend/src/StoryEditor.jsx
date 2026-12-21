import { useEffect, useState } from "react";
import { Check, ImagePlus, X } from "lucide-react";
import { api } from "./api.js";

export default function StoryEditor({ token }) {
  const [story, setStory] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [published, setPublished] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api("/story", { signal: controller.signal }).then(({ story }) => {
      if (!controller.signal.aborted) setStory(story);
    }).catch((error) => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [loadAttempt]);

  function edit(field, value) {
    setStory((current) => ({ ...current, [field]: value }));
    setPublished(false);
    setError("");
  }

  async function uploadImage(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    setUploadingImage(true);
    setPublished(false);
    setError("");
    try {
      const formData = new FormData();
      formData.append("image", file);
      const result = await api("/admin/story/image", { token, method: "POST", body: formData });
      setStory((current) => current && ({ ...current, image: result.image }));
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setUploadingImage(false);
    }
  }

  async function publishStory(event) {
    event.preventDefault();
    setSaving(true);
    setPublished(false);
    setError("");
    try {
      const result = await api("/admin/story", { token, method: "PUT", body: story });
      setStory(result.story);
      setPublished(true);
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-content">
      <header className="admin-page-heading">
        <div>
          <h1>Our story</h1>
          <p>Publish to save your story in the store database and show it on the storefront homepage.</p>
        </div>
      </header>
      {error && <p className="form-error" role="alert">{error}</p>}
      {story ? (
        <form className="admin-panel story-editor" onSubmit={publishStory} aria-busy={saving || uploadingImage}>
          <label>
            Heading
            <textarea rows={2} value={story.heading} onChange={(event) => edit("heading", event.target.value)} maxLength={120} required disabled={saving || uploadingImage} />
          </label>
          <label>
            Story
            <textarea rows={7} value={story.body} onChange={(event) => edit("body", event.target.value)} maxLength={4000} required disabled={saving || uploadingImage} />
          </label>
          <div className="story-image-editor">
            <div className="story-image-header">
              <div><strong>Story image</strong><small>Optional · JPG, PNG or WebP · up to 8 MB</small></div>
              <label className="upload-button"><ImagePlus size={16} />{uploadingImage ? "Uploading…" : story.image?.url ? "Replace image" : "Upload image"}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadImage} disabled={saving || uploadingImage} /></label>
            </div>
            {uploadingImage && <p role="status">Uploading image…</p>}
            {story.image?.url && (
              <div className="story-image-preview">
                <img src={story.image.url} alt={story.image.alt || story.heading} />
                <div className="story-image-fields">
                  <label>Image description<input value={story.image.alt || ""} onChange={(event) => edit("image", { ...story.image, alt: event.target.value })} maxLength={250} disabled={saving || uploadingImage} /></label>
                  <button className="admin-secondary" type="button" onClick={() => edit("image", null)} disabled={saving || uploadingImage}><X size={15} />Remove image</button>
                </div>
              </div>
            )}
          </div>
          <div className="story-editor-actions">
            <button className="admin-primary" type="submit" disabled={saving || uploadingImage}><Check size={16} />{saving ? "Publishing…" : "Publish story"}</button>
            {published && <span role="status">Story published.</span>}
          </div>
        </form>
      ) : error ? (
        <button className="admin-secondary" type="button" onClick={() => { setError(""); setLoadAttempt((attempt) => attempt + 1); }}>Try again</button>
      ) : <p role="status">Loading story…</p>}
    </section>
  );
}
