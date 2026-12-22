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
        <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          <Sparkles className="h-3.5 w-3.5" />
          Public Customer Enquiry Form — Automatic 3-Provider Distribution
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Request a Service
        </h1>
        <p className="text-sm text-slate-600">
          No login or provider selection is required. Submit your requirement below and Prowider
          automatically delivers it to three eligible providers according to persistent allocation
          rules.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className={`rounded-xl border p-4 ${
            errorCode === 'DUPLICATE_ENQUIRY'
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-rose-300 bg-rose-50 text-rose-950'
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
                  <span className="text-xs text-amber-800">
                    Tip: The same mobile number can submit enquiries for different services.
                  </span>
                  <button
                    type="button"
                    onClick={handleTryAnotherService}
                    className="rounded-lg bg-amber-900 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-800"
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
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-start gap-3">
              {result.lead.status === 'ALLOCATED' ? (
                <CheckCircle2 className="mt-0.5 h-6 w-6 text-emerald-600" />
              ) : (
                <Clock className="mt-0.5 h-6 w-6 text-amber-600" />
              )}
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {result.lead.status === 'ALLOCATED'
                    ? 'Enquiry Submitted & Distributed to 3 Providers'
                    : 'Enquiry Saved — Marked Pending Allocation'}
                </h2>
                <p className="text-xs text-slate-500">
                  Lead ID: <span className="font-mono">{result.lead.id}</span> &middot;{' '}
                  {result.lead.serviceName} &middot; Mobile:{' '}
                  <span className="font-mono">{result.lead.mobileNumber}</span>
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                result.lead.status === 'ALLOCATED'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              {result.lead.status}
            </span>
          </div>

          {result.lead.status === 'PENDING_ALLOCATION' && result.lead.pendingReason && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <div className="font-semibold">Allocation Pending Reason</div>
              <p className="mt-1">{result.lead.pendingReason}</p>
              <p className="mt-1 text-xs text-amber-700">
                Your enquiry is safely stored in PostgreSQL and was not partially assigned. It can
                be retried once eligible providers are active with quota.
              </p>
            </div>
          )}

          {result.assignedProviders.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-800">Assigned Service Providers</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                {result.assignedProviders.map((provider) => {
                  const notif = result.notifications.find((n) => n.providerId === provider.id);
                  return (
                    <div
                      key={provider.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{provider.name}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            provider.role === 'MANDATORY'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {provider.role}
                        </span>
                      </div>
                      {notif && (
                        <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                          <Mail className="h-3.5 w-3.5" />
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
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              View on Provider Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={handleTryAnotherService}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Submit Another Service (Same Mobile)
            </button>
            <button
              type="button"
              onClick={handleResetBlank}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              New Customer Enquiry
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="customerName"
                className="mb-1.5 block text-sm font-medium text-slate-800"
              >
                Customer Name <span className="text-rose-500">*</span>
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
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.customerName && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.customerName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="mobileNumber"
                className="mb-1.5 block text-sm font-medium text-slate-800"
              >
                Mobile Number <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                <input
                  id="mobileNumber"
                  name="mobileNumber"
                  type="tel"
                  required
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="e.g. 9999999999"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 pl-9 font-mono text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              {fieldErrors.mobileNumber && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.mobileNumber}</p>
              )}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="city" className="mb-1.5 block text-sm font-medium text-slate-800">
                City <span className="text-rose-500">*</span>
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
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.city && <p className="mt-1 text-xs text-rose-600">{fieldErrors.city}</p>}
            </div>

            <div>
              <label
                htmlFor="serviceType"
                className="mb-1.5 block text-sm font-medium text-slate-800"
              >
                Service Type <span className="text-rose-500">*</span>
              </label>
              <select
                id="serviceType"
                name="serviceType"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value as ServiceCode)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              >
                {SERVICES_CONFIG.map((svc) => (
                  <option key={svc.code} value={svc.code}>
                    {svc.name}
                  </option>
                ))}
              </select>
              {fieldErrors.serviceType && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.serviceType}</p>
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
                      ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                      : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">{svc.name}</span>
                    {selected && (
                      <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        Selected
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{svc.description}</p>
                </button>
              );
            })}
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="description"
                className="block text-sm font-medium text-slate-800"
              >
                Description of the Requirement <span className="text-rose-500">*</span>
              </label>
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAiTriage}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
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
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
            {aiNotice && (
              <p className="mt-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-700">
                {aiNotice}
              </p>
            )}
            {fieldErrors.description && (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.description}</p>
            )}
          </div>

          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <Paperclip className="h-4 w-4 text-slate-500" />
                <span>
                  Optional Requirement Brief (stored in private Neon Object Storage bucket{' '}
                  <code className="font-mono">uploads</code>)
                </span>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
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
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-800">
                <span>
                  Uploaded: <span className="font-semibold">{attachmentName}</span> (
                  <span className="font-mono">{attachmentKey}</span>)
                </span>
                {attachmentUrl && (
                  <a
                    href={attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline"
                  >
                    Presigned Link
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Duplicate enquiries for the same mobile &amp; service are blocked at DB level.</span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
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
