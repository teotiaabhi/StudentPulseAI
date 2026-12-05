import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, Eye, FileText, Trash2, Upload, X } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, Card, EmptyState, Modal, Skeleton } from '@/components/ui/Primitives';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import type { UploadedDocumentItem } from '@/types';

const DOC_CATEGORIES = ['Resume', 'Transcript', 'Certificate', 'Project Report', 'Other'];

export default function DocumentsPage() {
  const { user, dataMode, setUser, setDataMode, toast } = useApp();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isSetupRoute = searchParams.get('onboarding') === '1';
  const isSetup = isSetupRoute && !user?.onboarding_completed;
  const setupComplete = isSetupRoute && Boolean(user?.onboarding_completed);
  const isDemo = dataMode === 'demo' && !isSetup && !setupComplete;
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<UploadedDocumentItem[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<UploadedDocumentItem | null>(null);
  const [category, setCategory] = useState('Resume');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [college, setCollege] = useState(user?.college || '');
  const [degree, setDegree] = useState(user?.degree || '');
  const [semester, setSemester] = useState(user?.semester || 1);
  const [targetRole, setTargetRole] = useState(user?.target_role || '');
  const [careerGoals, setCareerGoals] = useState(user?.career_goals || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const loadDocuments = useCallback(async () => {
    try {
      const res = await api.getDocuments(isSetup);
      setDocuments(res.documents);
    } catch {
      toast('Failed to load documents', 'error');
    } finally {
      setLoading(false);
    }
  }, [isSetup, toast]);

  useEffect(() => {
    loadDocuments();
  }, [dataMode, loadDocuments, setupComplete]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      toast('Select a PDF, DOCX, or TXT file first.', 'info');
      return;
    }
    setUploading(true);
    try {
      const doc = await api.uploadDocument(file, category, isSetup);
      toast(isDemo
        ? `Sample metadata added for "${doc.original_filename}"; file contents were not uploaded or saved.`
        : `Uploaded "${doc.original_filename}" — Status: ${doc.processing_status}`, isDemo ? 'info' : 'success');
      setFile(null);
      const input = document.getElementById('doc-file-input') as HTMLInputElement | null;
      if (input) input.value = '';
      await loadDocuments();
      setSelectedDoc(doc);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleReviewField = async (docId: number, fieldId: number, action: 'confirm' | 'reject', fieldValue?: string) => {
    try {
      const updated = await api.reviewExtractedField(docId, fieldId, action, fieldValue, isSetup);
      setSelectedDoc(updated);
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      if (isSetup && action === 'confirm') {
        const me = await api.me();
        setUser(me.user);
        setCollege(me.user.college || '');
        setDegree(me.user.degree || '');
        setSemester(me.user.semester || 1);
        setTargetRole(me.user.target_role || '');
      }
      toast(action === 'confirm' ? 'Field confirmed & added (unverified)' : 'Field rejected', 'info');
    } catch {
      toast('Could not update field review', 'error');
    }
  };

  const handleCategoryChange = async (docId: number, newCat: string) => {
    try {
      const updated = await api.updateDocumentCategory(docId, newCat);
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      if (selectedDoc?.id === updated.id) setSelectedDoc(updated);
      toast('Document category updated', 'success');
    } catch {
      toast('Could not update category', 'error');
    }
  };

  const handleDelete = async (doc: UploadedDocumentItem) => {
    const prompt = isDemo
      ? `Remove the sample record for "${doc.original_filename}" from this tab session?`
      : `Delete "${doc.original_filename}" permanently from private storage?`;
    if (!window.confirm(prompt)) return;
    try {
      await api.deleteDocument(doc.id);
      toast('Document deleted', 'info');
      if (selectedDoc?.id === doc.id) setSelectedDoc(null);
      await loadDocuments();
    } catch {
      toast('Failed to delete document', 'error');
    }
  };

  const handleFinishSetup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!college.trim() || !degree.trim() || !targetRole.trim()) {
      toast('Enter your college, degree, and target role to finish setup.', 'info');
      return;
    }
    setSavingProfile(true);
    try {
      const result = await api.completeOnboarding({
        college: college.trim(),
        degree: degree.trim(),
        semester,
        technical_interests: user?.technical_interests || [],
        current_skills: [],
        target_role: targetRole.trim(),
        career_goals: careerGoals.trim(),
      });
      setUser(result.user);
      toast('Profile setup saved. Your Demo data is unchanged.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save profile setup.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const switchToMyData = async () => {
    try {
      await setDataMode('real');
      navigate('/app');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not switch to My Data.', 'error');
    }
  };

  const updateExtractedValue = (fieldId: number, fieldValue: string) => {
    setSelectedDoc((current) =>
      current
        ? {
            ...current,
            extracted_fields: current.extracted_fields.map((field) =>
              field.id === fieldId ? { ...field, field_value: fieldValue } : field,
            ),
          }
        : current,
    );
  };

  const statusBadge = (status: string) => {
    if (status === 'Completed') return <Badge variant="emerald">{status}</Badge>;
    if (status === 'Needs Review') return <Badge variant="indigo">{status}</Badge>;
    if (status === 'Needs OCR') return <Badge variant="amber">{status}</Badge>;
    if (status === 'Failed') return <Badge variant="rose">{status}</Badge>;
    return <Badge variant="neutral">{status}</Badge>;
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (setupComplete) {
    return (
      <Card className="mx-auto max-w-2xl space-y-4 p-6 sm:p-8">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Profile setup complete</h1>
          <p className="mt-1 text-sm text-slate-600">
            Your confirmed profile fields are saved. The sample dashboard remains separate until you choose My Data.
          </p>
        </div>
        <Button onClick={() => void switchToMyData()}>Switch to My Data</Button>
        <Link to="/app" className="block text-xs font-medium text-slate-500 hover:text-slate-800">Continue in Demo / Sample Data</Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Document Intelligence</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {isSetup
            ? 'Upload a resume or transcript, review each extracted field, then confirm the profile details you want to save.'
            : 'Securely upload PDF, DOCX, or TXT resumes, transcripts, and certificates to extract and review profile claims.'}
        </p>
      </div>

      {isDemo && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          Demo document records are session-only. Adding a record stores only the selected file's name, type, and size; file contents are never read, uploaded, or downloadable.
        </div>
      )}

      {!setupComplete && (
        <Card className="p-6">
          <form onSubmit={handleUpload} className="grid grid-cols-1 items-end gap-4 md:grid-cols-12">
            <div className="md:col-span-6">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">{isDemo ? 'Select a file for a metadata-only sample record' : isSetup ? 'Resume or transcript' : 'Select Document'} (PDF, DOCX, TXT • max 10 MB)</label>
              <input
                id="doc-file-input"
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#4338CA]"
              />
            </div>
            <div className="md:col-span-3">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Document type</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium">
                {DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="md:col-span-3">
              <Button type="submit" className="w-full" disabled={uploading}>
                <Upload className="h-4 w-4" /> {uploading ? 'Processing...' : isDemo ? 'Add Sample Record' : 'Upload & Extract'}
              </Button>
            </div>
          </form>
          <p className="mt-3 text-xs text-slate-500">Your Google name is used automatically: <strong>{user?.full_name}</strong>. Uploaded content is processed locally and is not sent to an AI provider.</p>
        </Card>
      )}

      {isSetup && (
        <Card className="p-6">
          <form onSubmit={handleFinishSetup} className="space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Confirm your profile</h2>
              <p className="mt-1 text-xs text-slate-500">Only the information you enter or explicitly confirm is saved. Your name and email come from verified Google sign-in.</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                College / University
                <input value={college} onChange={(e) => setCollege(e.target.value)} maxLength={255} required className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Degree program
                <input value={degree} onChange={(e) => setDegree(e.target.value)} maxLength={255} required className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Current semester
                <select value={semester} onChange={(e) => setSemester(Number(e.target.value))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal">
                  {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>Semester {value}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Target role
                <input value={targetRole} onChange={(e) => setTargetRole(e.target.value)} maxLength={255} required className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
              </label>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              Career goal (optional)
              <textarea value={careerGoals} onChange={(e) => setCareerGoals(e.target.value)} maxLength={2000} rows={3} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal" />
            </label>
            <Button type="submit" disabled={savingProfile}>{savingProfile ? 'Saving profile...' : 'Save confirmed profile details'}</Button>
          </form>
        </Card>
      )}

      {/* Document List */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            {isDemo ? 'Sample Documents' : 'Your Private Documents'} ({documents.length})
          </h2>
          <Badge variant="neutral">{isDemo ? 'Session-only Metadata' : 'Private Storage'}</Badge>
        </div>

        {documents.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-5 w-5" />}
            title="No documents uploaded yet"
            description="Upload a PDF resume, transcript, or certificate above to check extraction & processing status."
          />
        ) : (
          <div className="space-y-3">
            {documents.map((d) => (
              <div key={d.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="h-4 w-4 text-[#4338CA] shrink-0" />
                    <span className="text-sm font-semibold text-slate-900 truncate">{d.original_filename}</span>
                    {statusBadge(d.processing_status)}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {(d.file_size / 1024).toFixed(1)} KB • {d.page_count} page(s) • {isDemo ? 'Added' : 'Uploaded'} {d.created_at}
                  </p>
                  {d.error_reason && <p className="text-xs text-amber-700 mt-1">{d.error_reason}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isSetup && (
                    <select
                      value={d.category}
                      onChange={(e) => handleCategoryChange(d.id, e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      aria-label="Document category"
                    >
                      {DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  )}
                  <Button size="sm" variant="outline" onClick={() => setSelectedDoc(d)}>
                    <Eye className="h-3.5 w-3.5" /> Inspect
                  </Button>
                  {!isDemo && !isSetup && (
                    <button
                      onClick={() => void api.downloadDocument(d.id, d.original_filename)}
                      className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      aria-label="Download document"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {!isSetup && (
                      <button
                        onClick={() => void handleDelete(d)}
                        className="rounded-lg border border-slate-200 bg-white p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        aria-label="Delete document"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Extraction & Review Modal */}
      <Modal
        open={Boolean(selectedDoc)}
        onClose={() => setSelectedDoc(null)}
        title={selectedDoc?.original_filename || ''}
        subtitle={selectedDoc ? `${selectedDoc.category} • Processing Status: ${selectedDoc.processing_status}` : ''}
      >
        {selectedDoc && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">Processing Status</span>
              {statusBadge(selectedDoc.processing_status)}
            </div>

            {selectedDoc.extracted_fields.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-slate-800">Extracted Fields (Review Required)</p>
                {selectedDoc.extracted_fields.map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <div>
                      {f.review_status === 'pending' ? (
                        <input
                          value={f.field_value}
                          onChange={(event) => updateExtractedValue(f.id, event.target.value)}
                          aria-label={`Edit extracted ${f.field_type}`}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-900"
                        />
                      ) : (
                        <span className="font-semibold text-slate-900">{f.field_value}</span>
                      )}
                      <span className="text-slate-500 ml-2">({f.field_type})</span>
                      <p className="text-[11px] text-slate-400">{f.confidence_note}</p>
                    </div>
                    {f.review_status === 'pending' ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleReviewField(selectedDoc.id, f.id, 'confirm', f.field_value)}
                          className="rounded-lg bg-emerald-50 border border-emerald-200 p-1.5 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                          title="Confirm extracted field"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleReviewField(selectedDoc.id, f.id, 'reject', f.field_value)}
                          className="rounded-lg bg-rose-50 border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          title="Reject extracted field"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <Badge variant={f.review_status === 'confirmed' ? 'emerald' : 'neutral'}>{f.review_status}</Badge>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div>
              <p className="font-semibold text-slate-800 mb-1.5">Extracted Text Preview</p>
              <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700">
                {selectedDoc.extracted_text || selectedDoc.error_reason || 'No selectable text extracted.'}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
