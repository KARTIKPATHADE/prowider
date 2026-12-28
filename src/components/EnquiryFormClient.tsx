'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileUp,
  Loader2,
  Mail,
  Paperclip,
  Phone,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { SERVICES_CONFIG, type ServiceCode } from '@/lib/constants';
import { parseServiceCode } from '@/lib/validation';

interface EnquiryApiSuccess {
  ok: true;
  lead: {
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceCode: string;
    serviceName: string;
    description: string;
    attachmentKey: string | null;
    status: 'ALLOCATED' | 'PENDING_ALLOCATION';
    pendingReason: string | null;
    createdAt: string;
  };
  assignedProviders: Array<{
    id: number;
    name: string;
    role: 'MANDATORY' | 'ROTATING';
  }>;
  notifications: Array<{
    notificationId: string;
    providerId: number;
    recipientEmail: string;
    status: 'SENT' | 'FAILED';
    lastError: string | null;
  }>;
}

export function EnquiryFormClient() {
  const searchParams = useSearchParams();
  const initialService = parseServiceCode(searchParams.get('service')) ?? 'SERVICE_1';

  const [customerName, setCustomerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [city, setCity] = useState('');
  const [serviceType, setServiceType] = useState<ServiceCode>(initialService);
  const [description, setDescription] = useState('');
  const [attachmentKey, setAttachmentKey] = useState<string | null>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<EnquiryApiSuccess | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setErrorCode(null);
    setFieldErrors({});

    try {
      const response = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          mobileNumber,
          city,
          serviceType,
          description,
          ...(attachmentKey ? { attachmentKey } : {}),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.error ?? 'Failed to submit enquiry.');
        setErrorCode(data.code ?? null);
        setFieldErrors(data.fieldErrors ?? {});
        return;
      }

      setResult(data as EnquiryApiSuccess);
    } catch {
      setErrorMsg('Network error submitting enquiry. Please check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleTryAnotherService() {
    setResult(null);
    setErrorMsg(null);
    setErrorCode(null);
    const nextMap: Record<ServiceCode, ServiceCode> = {
      SERVICE_1: 'SERVICE_2',
      SERVICE_2: 'SERVICE_3',
      SERVICE_3: 'SERVICE_1',
    };
    setServiceType(nextMap[serviceType]);
  }

  function handleResetBlank() {
    setResult(null);
    setErrorMsg(null);
    setErrorCode(null);
    setFieldErrors({});
    setCustomerName('');
    setMobileNumber('');
    setCity('');
    setDescription('');
    setAttachmentKey(null);
    setAttachmentUrl(null);
    setAttachmentName(null);
    setAiNotice(null);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/storage/attachments', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? 'Failed to upload attachment to Neon Object Storage.');
        return;
      }
      setAttachmentKey(json.key);
      setAttachmentUrl(json.presignedUrl);
      setAttachmentName(file.name);
    } catch {
      setErrorMsg('Failed to upload attachment.');
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleAiTriage() {
    if (description.trim().length < 5) {
      setAiNotice('Please write at least 5 characters in the requirement description first.');
      return;
    }
    setAiLoading(true);
    setAiNotice(null);
    try {
      const res = await fetch('/api/ai/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description, city }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiNotice(json.message ?? json.error ?? 'AI Gateway unavailable.');
        return;
      }
      if (json.suggestedService) {
        setServiceType(json.suggestedService);
      }
      const prefix =
        json.mode === 'free-rule-classifier'
          ? 'Smart Suggestion (Free Classifier)'
          : `AI (${json.modelId})`;
      setAiNotice(`${prefix} suggested ${json.suggestedService}: ${json.summary}`);
    } catch {
      setAiNotice('Unable to reach Neon AI Gateway.');
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-600/25 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-700 dark:border-cyan-400/30 dark:text-cyan-300">
          <Sparkles className="h-3.5 w-3.5" />
          Public Customer Enquiry Form — Automatic 3-Provider Distribution
        </div>
        <h1 className="title-gradient text-2xl sm:text-3xl">
          Request a Service
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          No login or provider selection is required. Submit your requirement below and Prowider
          automatically delivers it to three eligible providers according to persistent allocation
          rules.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className={`rounded-xl border p-4 backdrop-blur-xl ${
            errorCode === 'DUPLICATE_ENQUIRY'
              ? 'border-amber-400/50 bg-amber-50/90 text-amber-950 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-100'
              : 'border-rose-400/50 bg-rose-50/90 text-rose-950 dark:border-rose-400/40 dark:bg-rose-500/15 dark:text-rose-100'
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="text-sm font-semibold">
                {errorCode === 'DUPLICATE_ENQUIRY'
                  ? 'Duplicate Enquiry Prevented'
                  : 'Unable to Submit Enquiry'}
              </div>
              <p className="text-sm">{errorMsg}</p>
              {errorCode === 'DUPLICATE_ENQUIRY' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-amber-800 dark:text-amber-200">
                    Tip: The same mobile number can submit enquiries for different services.
                  </span>
                  <button
                    type="button"
                    onClick={handleTryAnotherService}
                    className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-500 dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300"
                  >
                    Switch Service Type
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {result ? (
        <div className="glass-panel space-y-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-white/10">
            <div className="flex items-start gap-3">
              {result.lead.status === 'ALLOCATED' ? (
                <CheckCircle2 className="mt-0.5 h-6 w-6 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Clock className="mt-0.5 h-6 w-6 text-amber-600 dark:text-amber-400" />
              )}
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {result.lead.status === 'ALLOCATED'
                    ? 'Enquiry Submitted & Distributed to 3 Providers'
                    : 'Enquiry Saved — Marked Pending Allocation'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Lead ID: <span className="font-mono text-cyan-700 dark:text-cyan-300">{result.lead.id}</span>{' '}
                  &middot; {result.lead.serviceName} &middot; Mobile:{' '}
                  <span className="font-mono text-slate-800 dark:text-slate-200">{result.lead.mobileNumber}</span>
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                result.lead.status === 'ALLOCATED'
                  ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-800 dark:border-emerald-400/35 dark:text-emerald-300'
                  : 'border border-amber-500/35 bg-amber-500/15 text-amber-900 dark:border-amber-400/35 dark:text-amber-200'
              }`}
            >
              {result.lead.status}
            </span>
          </div>

          {result.lead.status === 'PENDING_ALLOCATION' && result.lead.pendingReason && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-50/90 p-4 text-sm text-amber-950 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-100">
              <div className="font-semibold">Allocation Pending Reason</div>
              <p className="mt-1">{result.lead.pendingReason}</p>
              <p className="mt-1 text-xs text-amber-800 dark:text-amber-200/80">
                Your enquiry is safely stored in PostgreSQL and was not partially assigned. It can
                be retried once eligible providers are active with quota.
              </p>
            </div>
          )}

          {result.assignedProviders.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Assigned Service Providers
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                {result.assignedProviders.map((provider) => {
                  const notif = result.notifications.find((n) => n.providerId === provider.id);
                  return (
                    <div
                      key={provider.id}
                      className="glass-inner p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {provider.name}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            provider.role === 'MANDATORY'
                              ? 'bg-cyan-500/15 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200'
                              : 'bg-emerald-500/15 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                          }`}
                        >
                          {provider.role}
                        </span>
                      </div>
                      {notif && (
                        <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                          <Mail className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                          <span>Email: {notif.status}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/dashboard" className="btn-aurora px-4 py-2 text-sm">
              View on Provider Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={handleTryAnotherService}
              className="rounded-xl border border-slate-300 bg-white/80 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
            >
              Submit Another Service (Same Mobile)
            </button>
            <button
              type="button"
              onClick={handleResetBlank}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
            >
              New Customer Enquiry
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="glass-panel space-y-5 p-6">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="customerName"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Customer Name <span className="text-rose-500 dark:text-rose-400">*</span>
              </label>
              <input
                id="customerName"
                name="customerName"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="ui-field px-3.5 py-2.5"
              />
              {fieldErrors.customerName && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{fieldErrors.customerName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="mobileNumber"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Mobile Number <span className="text-rose-500 dark:text-rose-400">*</span>
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-cyan-600/75 dark:text-cyan-400/70" />
                <input
                  id="mobileNumber"
                  name="mobileNumber"
                  type="tel"
                  required
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="e.g. 9999999999"
                  className="ui-field py-2.5 pr-3.5 pl-9 font-mono"
                />
              </div>
              {fieldErrors.mobileNumber && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{fieldErrors.mobileNumber}</p>
              )}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="city" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                City <span className="text-rose-500 dark:text-rose-400">*</span>
              </label>
              <input
                id="city"
                name="city"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Pune"
                className="ui-field px-3.5 py-2.5"
              />
              {fieldErrors.city && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{fieldErrors.city}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="serviceType"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Service Type <span className="text-rose-500 dark:text-rose-400">*</span>
              </label>
              <select
                id="serviceType"
                name="serviceType"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value as ServiceCode)}
                className="ui-field px-3.5 py-2.5"
              >
                {SERVICES_CONFIG.map((svc) => (
                  <option key={svc.code} value={svc.code}>
                    {svc.name}
                  </option>
                ))}
              </select>
              {fieldErrors.serviceType && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{fieldErrors.serviceType}</p>
              )}
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {SERVICES_CONFIG.map((svc) => {
              const selected = serviceType === svc.code;
              return (
                <button
                  key={svc.code}
                  type="button"
                  onClick={() => setServiceType(svc.code)}
                  className={`rounded-xl border p-3 text-left transition ${
                    selected
                      ? 'border-cyan-500 bg-cyan-500/12 ring-1 ring-cyan-500/60 dark:border-cyan-400 dark:bg-cyan-500/15 dark:ring-cyan-400/70'
                      : 'border-slate-200/90 bg-slate-50/70 hover:border-slate-300 hover:bg-white dark:border-white/10 dark:bg-slate-950/50 dark:hover:border-white/25 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {svc.name}
                    </span>
                    {selected && (
                      <span className="rounded bg-gradient-to-r from-cyan-500 to-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white dark:from-cyan-400 dark:to-emerald-400 dark:text-slate-950">
                        Selected
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{svc.description}</p>
                </button>
              );
            })}
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="description"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Description of the Requirement <span className="text-rose-500 dark:text-rose-400">*</span>
              </label>
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAiTriage}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-600/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-800 hover:bg-cyan-500/20 disabled:opacity-50 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25"
              >
                {aiLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                AI Suggest Service
              </button>
            </div>
            <textarea
              id="description"
              name="description"
              required
              minLength={5}
              maxLength={2000}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your service requirement, timeline, and location details..."
              className="ui-field px-3.5 py-2.5"
            />
            {aiNotice && (
              <p className="mt-1.5 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-900 dark:border-cyan-400/25 dark:text-cyan-200">
                {aiNotice}
              </p>
            )}
            {fieldErrors.description && (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{fieldErrors.description}</p>
            )}
          </div>

          <div className="rounded-xl border border-dashed border-cyan-600/35 bg-slate-50/75 p-3.5 dark:border-cyan-400/30 dark:bg-slate-950/50">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <Paperclip className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                <span>
                  Optional Requirement Brief (stored in private Neon Object Storage bucket{' '}
                  <code className="font-mono text-cyan-700 dark:text-cyan-300">uploads</code>)
                </span>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/15">
                {uploadingFile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileUp className="h-3.5 w-3.5" />
                )}
                <span>{uploadingFile ? 'Uploading...' : 'Attach File'}</span>
                <input type="file" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
            {attachmentKey && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                <span>
                  Uploaded: <span className="font-semibold">{attachmentName}</span> (
                  <span className="font-mono">{attachmentKey}</span>)
                </span>
                {attachmentUrl && (
                  <a
                    href={attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline hover:text-emerald-900 dark:hover:text-emerald-200"
                  >
                    Presigned Link
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/80 pt-4 dark:border-white/10">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Duplicate enquiries for the same mobile &amp; service are blocked at DB level.</span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="btn-aurora px-5 py-2.5 text-sm"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting &amp; Distributing...
                </>
              ) : (
                <>
                  Submit Enquiry
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
