import { ArrowClockwiseIcon, CaretLeftIcon, CaretRightIcon, EnvelopeSimpleIcon, EyeIcon } from "@phosphor-icons/react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useState } from "react";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { formatAgo, formatDay, formatTime } from "@/lib/dates";
import type { EmailStatus, OutboxEmail } from "@/lib/types";
import { Button } from "@/ui/Button";
import { control } from "@/ui/Field";
import { Modal } from "@/ui/Modal";
import { ErrorPanel, LoadingRows } from "@/ui/States";
import { tabId } from "@/ui/tabId";
import { Tabs } from "@/ui/Tabs";

const PAGE_SIZE = 25;

const STATUS: Record<EmailStatus, { label: string; tone: string }> = {
  queued: { label: "Queued", tone: "bg-box text-cream/85 ring-1 ring-seam" },
  sending: { label: "Sending", tone: "bg-footlight text-on-footlight" },
  sent: { label: "Sent", tone: "bg-good/15 text-good" },
  failed: { label: "Failed", tone: "bg-bad/15 text-bad" },
};

const KIND: Record<string, string> = {
  welcome: "Welcome",
  booking_confirmed: "Booking confirmed",
  hold_expired: "Hold expired",
  booking_cancelled: "Booking cancelled",
  refund_issued: "Refund",
  event_withdrawn: "Event cancelled",
};

type Format = "html" | "text";

/** The email as the guest saw it: the HTML in a sandboxed frame, or the plain-text twin. */
function Preview({ email, onClose }: { email: OutboxEmail; onClose(): void }) {
  const [format, setFormat] = useState<Format>("html");
  const detail = useQuery({ queryKey: ["boxoffice", "email", email.id], queryFn: () => api.email(email.id) });

  return (
    <Modal title={email.subject} wide onClose={onClose}>
      <p className="mt-2 text-sm text-haze">
        To {email.to_name} &lt;{email.to_address}&gt;
        {email.sent_at ? ` · sent ${formatDay(email.sent_at)}, ${formatTime(email.sent_at)}` : ` · ${STATUS[email.status].label.toLowerCase()}`}
      </p>
      <div className="mt-5">
        <Tabs<Format>
          label="Email format"
          idBase="email-format"
          panelId="email-format-panel"
          value={format}
          onChange={setFormat}
          options={[
            { value: "html", label: "HTML" },
            { value: "text", label: "Plain text" },
          ]}
        />
      </div>
      <div id="email-format-panel" role="tabpanel" aria-labelledby={tabId("email-format", format)} className="mt-4">
        {detail.isPending ? (
          <LoadingRows rows={1} />
        ) : detail.isError ? (
          <ErrorPanel error={detail.error} onRetry={() => detail.refetch()} />
        ) : format === "html" ? (
          // sandbox="" : no scripts, no forms, no navigation of this page.
          <iframe
            title="Email preview"
            sandbox=""
            srcDoc={detail.data.html_body}
            className="h-[60vh] w-full rounded-2xl bg-velvet ring-1 ring-seam"
          />
        ) : (
          <pre className="max-h-[60vh] overflow-auto rounded-2xl bg-velvet p-5 font-sans text-sm leading-relaxed whitespace-pre-wrap text-cream/90 ring-1 ring-seam">
            {detail.data.text_body}
          </pre>
        )}
      </div>
    </Modal>
  );
}

/**
 * The outbox: every email the notifier queued, whether it went, and why not
 * when it didn't. A failed email can be sent again from here.
 */
export function EmailsPanel() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<EmailStatus | "">("");
  const [offset, setOffset] = useState(0);
  const [viewing, setViewing] = useState<OutboxEmail | null>(null);

  const query = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset), ...(status ? { status } : {}) });
  const emails = useQuery({
    queryKey: ["boxoffice", "emails", query.toString()],
    queryFn: () => api.emails(query),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });

  const retry = useMutation({
    mutationFn: (email: OutboxEmail) => api.retryEmail(email.id),
    onSuccess: (email) => {
      toast.success(`Email to ${email.to_name} is back in the queue.`);
      void queryClient.invalidateQueries({ queryKey: ["boxoffice", "emails"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const first = offset + 1;
  const last = Math.min(offset + PAGE_SIZE, emails.data?.total ?? 0);

  return (
    <section aria-label="Emails">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-xl text-haze">
          Confirmations, refunds and notices to guests. Failed sends are retried automatically with growing gaps; after the last
          attempt they wait here for you.
        </p>
        <div className="w-48">
          <label htmlFor="email-status" className="mb-2 block text-sm font-medium text-cream/90">
            Status
          </label>
          <select
            id="email-status"
            className={clsx(control, "appearance-auto")}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as EmailStatus | "");
              setOffset(0);
            }}
          >
            <option value="">All</option>
            <option value="queued">Queued</option>
            <option value="sending">Sending</option>
            <option value="sent">Sent</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      <div className="relative mt-6 min-w-0 overflow-x-auto rounded-3xl bg-stalls ring-1 ring-seam">
        {emails.isPending ? (
          <div className="p-6">
            <LoadingRows />
          </div>
        ) : emails.isError ? (
          <div className="p-6">
            <ErrorPanel error={emails.error} onRetry={() => emails.refetch()} />
          </div>
        ) : emails.data.total === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span aria-hidden className="grid size-14 place-items-center rounded-full bg-footlight/10 text-footlight">
              <EnvelopeSimpleIcon className="size-7" weight="duotone" />
            </span>
            <p className="mt-4 text-haze">{status ? "No emails with that status." : "No emails yet. They go out as guests join and book."}</p>
          </div>
        ) : (
          <>
            <table className={clsx("w-full min-w-[60rem] text-left", emails.isPlaceholderData && "opacity-60")}>
              <caption className="sr-only">Emails, newest first</caption>
              <thead className="border-b border-seam text-sm text-haze">
                <tr>
                  <th scope="col" className="py-4 pr-4 pl-6 font-medium">
                    To
                  </th>
                  <th scope="col" className="px-4 font-medium">
                    Email
                  </th>
                  <th scope="col" className="px-4 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 text-right font-medium">
                    Attempts
                  </th>
                  <th scope="col" className="px-4 font-medium">
                    When
                  </th>
                  <th scope="col" className="px-4 pr-6 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {emails.data.items.map((email) => (
                  <tr key={email.id} className="border-b border-seam align-top last:border-0">
                    <td className="py-3.5 pr-4 pl-6">
                      <p className="font-medium">{email.to_name}</p>
                      <p className="text-sm text-haze">{email.to_address}</p>
                    </td>
                    <td className="max-w-[22rem] px-4 py-3.5">
                      <p className="truncate font-medium" title={email.subject}>
                        {email.subject}
                      </p>
                      <p className="text-sm text-haze">{KIND[email.kind] ?? email.kind}</p>
                      {email.last_error && email.status !== "sent" && (
                        <p className="mt-1 line-clamp-2 text-sm text-bad/90" title={email.last_error}>
                          {email.last_error}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={clsx("rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap", STATUS[email.status].tone)}>
                        {STATUS[email.status].label}
                      </span>
                    </td>
                    <td className="tabular px-4 py-3.5 text-right">{email.attempts}</td>
                    <td className="px-4 py-3.5 text-sm whitespace-nowrap text-haze">
                      {email.sent_at
                        ? `Sent ${formatAgo(email.sent_at)}`
                        : email.status === "queued" && email.attempts > 0
                          ? `Next try ${formatTime(email.next_attempt_at)}`
                          : `Queued ${formatAgo(email.created_at)}`}
                    </td>
                    <td className="px-4 py-2.5 pr-6">
                      <div className="flex justify-end gap-2">
                        {email.status === "failed" && (
                          <Button
                            variant="quiet"
                            className="min-h-10 px-3.5 text-sm whitespace-nowrap"
                            busy={retry.isPending && retry.variables?.id === email.id}
                            onClick={() => retry.mutate(email)}
                          >
                            <ArrowClockwiseIcon className="size-4" aria-hidden />
                            Send again
                          </Button>
                        )}
                        <Button variant="quiet" className="min-h-10 px-3.5 text-sm" onClick={() => setViewing(email)}>
                          <EyeIcon className="size-4" aria-hidden />
                          View
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-seam px-6 py-3">
              <p className="tabular text-sm text-haze">
                Showing {first}–{last} of {emails.data.total}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="quiet"
                  className="px-3"
                  aria-label="Previous page"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                >
                  <CaretLeftIcon className="size-5" aria-hidden />
                </Button>
                <Button
                  variant="quiet"
                  className="px-3"
                  aria-label="Next page"
                  disabled={last >= emails.data.total}
                  onClick={() => setOffset(offset + PAGE_SIZE)}
                >
                  <CaretRightIcon className="size-5" aria-hidden />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      {viewing && <Preview email={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}
