import { ArrowClockwiseIcon, LockSimpleIcon, ShieldCheckIcon, TimerIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { api } from "@/lib/api";
import { formatExpiry, formatCardNumber, parseExpiry, TEST_CARD } from "@/lib/cards";
import { countdown, useTicker } from "@/lib/countdown";
import { ProblemError } from "@/lib/http";
import { CheckoutClosed, payWithRazorpay } from "@/lib/razorpay";
import { formatRupees } from "@/lib/money";
import type { Booking } from "@/lib/types";
import { buttonBase, buttonStyles } from "@/ui/buttonStyles";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/Field";

const pad = (n: number) => String(n).padStart(2, "0");

/** "Seats held for 9:41": the hold the API placed while the guest pays. */
function HoldClock({ until, onLapse }: { until: string; onLapse(): void }) {
  const now = useTicker(1000);
  const left = countdown(new Date(until), now);
  useEffect(() => {
    if (left.done) onLapse();
  }, [left.done, onLapse]);
  const urgent = !left.done && left.hours === 0 && left.minutes < 2;
  return (
    <p
      role="timer"
      aria-live="off"
      className={clsx(
        "flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm",
        urgent ? "border-bad/40 bg-bad/10 text-bad" : "border-footlight/30 bg-footlight/8 text-cream/90",
      )}
    >
      <TimerIcon className="size-5 shrink-0" aria-hidden />
      <span>
        Seats held for{" "}
        <span className="tabular font-semibold">
          {left.hours * 60 + left.minutes}:{pad(left.seconds)}
        </span>
        . Pay before then to keep them.
      </span>
    </p>
  );
}

/** Shown when the hold has run out: the seats are back on sale and nothing was charged. */
export function HoldLapsed({ onAgain }: { onAgain?: () => void }) {
  return (
    <div className="pop-in rounded-3xl border border-seam bg-velvet/50 p-6">
      <TimerIcon className="size-8 text-footlight" weight="duotone" aria-hidden />
      <h3 className="display mt-3 text-3xl">Your hold ran out</h3>
      <p className="mt-2 text-haze">The seats went back on sale and nothing was charged. If there are still seats, you can book again.</p>
      {onAgain && (
        <Button className="mt-5 w-full" onClick={onAgain}>
          Book again
        </Button>
      )}
    </div>
  );
}

/**
 * Razorpay: the API opens an order for the held seats (amount from the
 * database), Checkout takes the payment, and the API checks Razorpay's
 * signature before confirming. A closed window or failed attempt keeps the
 * hold, so the guest can try again until the clock runs out.
 */
function RazorpayPay({ booking, hold, onResult, onLapse }: { booking: Booking; hold: ReactNode; onResult(b: Booking): void; onLapse(): void }) {
  const amount = formatRupees(booking.payment!.amount);
  const pay = useMutation({
    mutationFn: async () => {
      const order = await api.createOrder(booking.id);
      const proof = await payWithRazorpay(order);
      return api.verifyPayment(proof);
    },
    onSuccess: onResult,
    onError: (error) => {
      if (error instanceof ProblemError && error.slug === "hold-expired") onLapse();
    },
  });
  const dismissed = pay.error instanceof CheckoutClosed && pay.error.reason === "dismissed";

  return (
    <div className="flex flex-col gap-5">
      <h3 className="display text-3xl">Pay {amount}</h3>
      {hold}
      <ol aria-label="Checkout steps" className="grid grid-cols-3 gap-2 text-center text-xs font-medium">
        {["Seats held", "Pay securely", "QR passes"].map((step, i) => (
          <li
            key={step}
            aria-current={i === 1 ? "step" : undefined}
            className={clsx("rounded-full px-2 py-1.5 ring-1", i === 0 ? "bg-footlight/15 text-footlight ring-footlight/40" : i === 1 ? "bg-cream text-velvet ring-cream" : "text-haze ring-seam")}
          >
            {i + 1}. {step}
          </li>
        ))}
      </ol>
      <p className="text-haze">Razorpay opens over this page: pay by UPI, card, netbanking or wallet. Your passes appear the moment the payment is verified.</p>
      {pay.isError && (
        <p
          role="alert"
          className={clsx(
            "flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm font-medium",
            dismissed ? "border-footlight/40 bg-footlight/10 text-cream" : "border-bad/40 bg-bad/10 text-bad",
          )}
        >
          <WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          {pay.error.message}
        </p>
      )}
      <Button busy={pay.isPending} onClick={() => pay.mutate()} className="min-h-14 w-full text-lg">
        {pay.isError ? <ArrowClockwiseIcon className="size-5" aria-hidden /> : <LockSimpleIcon className="size-5" aria-hidden />}
        {pay.isError ? `Try again: pay ${amount}` : `Pay ${amount} with Razorpay`}
      </Button>
      <p className="flex items-start gap-2 text-sm text-haze">
        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-footlight" aria-hidden />
        <span>The amount is set by Nocturne's server and every payment is verified with Razorpay's signature before your booking is confirmed.</span>
      </p>
    </div>
  );
}

type Errors = Partial<Record<"number" | "expiry" | "cvc" | "holder", string>>;

/**
 * Paying for a held booking. With the built-in gateway the card is typed
 * here and sent once to the API (never stored in the browser); with Stripe
 * the guest pays on Stripe's own page. Either way the API confirms the
 * booking only once the money is in.
 */
export function PaymentStep({ booking, onPaid }: { booking: Booking; onPaid(booking: Booking): void }) {
  const [current, setCurrent] = useState(booking);
  const [lapsed, setLapsed] = useState(booking.status === "expired");
  const [number, setNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvc, setCvc] = useState("");
  const [holder, setHolder] = useState("");
  const [otp, setOtp] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const payment = current.payment!;
  const lapse = useCallback(() => setLapsed(true), []);
  const amount = formatRupees(payment.amount);

  const settle = (result: Booking) => {
    setCurrent(result);
    if (result.status === "confirmed") onPaid(result);
    else if (result.status === "expired") setLapsed(true);
  };
  const onError = (error: Error) => {
    if (error instanceof ProblemError) {
      if (error.slug === "hold-expired" || error.slug === "booking-expired") setLapsed(true);
      setErrors({
        number: error.fieldErrors["card.number"],
        expiry: error.fieldErrors["card.exp_month"] ?? error.fieldErrors["card.exp_year"],
        cvc: error.fieldErrors["card.cvc"],
        holder: error.fieldErrors["card.holder"],
      });
    }
  };

  const pay = useMutation({
    mutationFn: () => {
      const when = parseExpiry(expiry);
      return api.payWithCard(payment.id, {
        number: number.replace(/\s/g, ""),
        exp_month: when?.month ?? 0,
        exp_year: when?.year ?? 0,
        cvc,
        holder: holder.trim(),
      });
    },
    onSuccess: settle,
    onError,
  });
  const challenge = useMutation({ mutationFn: () => api.answerChallenge(payment.id, otp.trim()), onSuccess: settle, onError });

  if (lapsed) return <HoldLapsed />;

  const hold = current.hold_expires_at && <HoldClock until={current.hold_expires_at} onLapse={lapse} />;
  const failure = (pay.isError ? pay.error : challenge.isError ? challenge.error : null) as Error | null;
  const alert = failure && !Object.values(errors).some(Boolean) && (
    <p role="alert" className="rounded-2xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm font-medium text-bad">
      {failure.message}
    </p>
  );

  if (payment.gateway === "razorpay") {
    return <RazorpayPay booking={current} hold={hold} onResult={settle} onLapse={lapse} />;
  }

  if (payment.gateway === "stripe" && payment.checkout_url) {
    return (
      <div className="flex flex-col gap-5">
        <h3 className="display text-3xl">Pay {amount}</h3>
        {hold}
        <p className="text-haze">You'll pay on Stripe's secure page and come straight back to your tickets.</p>
        <a href={payment.checkout_url} className={clsx(buttonBase, buttonStyles.primary, "min-h-14 w-full text-lg")}>
          <LockSimpleIcon className="size-5" aria-hidden />
          Pay {amount} with Stripe
        </a>
      </div>
    );
  }

  if (payment.status === "requires_action") {
    return (
      <form
        className="pop-in flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          challenge.mutate();
        }}
      >
        <h3 className="display text-3xl">Confirm with your bank</h3>
        {hold}
        <TextField
          label="One-time password"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
          hint={payment.next_action?.message}
          className="tabular tracking-[0.4em]"
          autoFocus
        />
        {alert}
        <Button type="submit" busy={challenge.isPending} disabled={otp.length < 4} className="min-h-14 w-full text-lg">
          Confirm payment
        </Button>
      </form>
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        setErrors({});
        pay.mutate();
      }}
    >
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="display text-3xl">Pay {amount}</h3>
        <button
          type="button"
          onClick={() => {
            setNumber(TEST_CARD.number);
            setExpiry(TEST_CARD.expiry);
            setCvc(TEST_CARD.cvc);
            setErrors({});
          }}
          className="press cursor-pointer text-sm font-medium text-footlight underline-offset-4 hover:underline"
        >
          Use the test card
        </button>
      </div>
      {hold}
      <TextField
        label="Card number"
        inputMode="numeric"
        autoComplete="cc-number"
        placeholder="1234 5678 9012 3456"
        value={number}
        onChange={(e) => setNumber(formatCardNumber(e.target.value))}
        error={errors.number}
        className="tabular tracking-[0.08em]"
      />
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="Expiry (MM/YY)"
          inputMode="numeric"
          autoComplete="cc-exp"
          placeholder="MM/YY"
          value={expiry}
          onChange={(e) => setExpiry(formatExpiry(e.target.value))}
          error={errors.expiry}
          className="tabular"
        />
        <TextField
          label="Security code"
          inputMode="numeric"
          autoComplete="cc-csc"
          placeholder="CVC"
          maxLength={4}
          value={cvc}
          onChange={(e) => setCvc(e.target.value.replace(/\D/g, ""))}
          error={errors.cvc}
          className="tabular"
        />
      </div>
      <TextField label="Name on card" autoComplete="cc-name" value={holder} onChange={(e) => setHolder(e.target.value)} error={errors.holder} />
      {alert}
      <Button type="submit" busy={pay.isPending} className="min-h-14 w-full text-lg">
        Pay {amount}
      </Button>
      <p className="flex items-start gap-2 text-sm text-haze">
        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-footlight" aria-hidden />
        <span>
          Sandbox payments: nothing is really charged. 4242 4242 4242 4242 approves, 4000 0000 0000 0002 is declined, and
          4000 0027 6000 3184 asks for a one-time password (123456).
        </span>
      </p>
    </form>
  );
}
