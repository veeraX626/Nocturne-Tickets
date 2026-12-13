/**
 * Razorpay Standard Checkout in the browser. The script is loaded on demand
 * from Razorpay's CDN; the order (and its amount) always comes from our API,
 * and what Checkout returns is only a claim until the API verifies it.
 */
import type { CheckoutOrder, CheckoutProof } from "./types";

interface RazorpayFailure {
  error?: { description?: string; reason?: string };
}

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", handler: (response: RazorpayFailure) => void): void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
let loading: Promise<RazorpayConstructor> | null = null;

function loadCheckout(): Promise<RazorpayConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Razorpay Checkout did not load.")));
    script.onerror = () => {
      loading = null;
      reject(new Error("Razorpay Checkout could not be loaded. Check your connection and try again."));
    };
    document.head.append(script);
  });
  return loading;
}

/** Why Checkout closed without a payment. */
export class CheckoutClosed extends Error {
  constructor(
    readonly reason: "dismissed" | "failed",
    message: string,
  ) {
    super(message);
    this.name = "CheckoutClosed";
  }
}

/** Open Checkout for `order`; resolves with Razorpay's signed result, or rejects with {@link CheckoutClosed}. */
export async function payWithRazorpay(order: CheckoutOrder): Promise<CheckoutProof> {
  const Razorpay = await loadCheckout();
  return new Promise((resolve, reject) => {
    // Checkout stays open after a failed attempt so the guest can retry there;
    // the failure is reported only if they then close it.
    let failure: string | null = null;
    const checkout = new Razorpay({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount_paise,
      currency: order.currency,
      name: order.name,
      description: order.description,
      prefill: order.prefill,
      theme: { color: "#ffb547" },
      handler: (response: CheckoutProof) => resolve(response),
      modal: {
        ondismiss: () =>
          reject(
            failure
              ? new CheckoutClosed("failed", `${failure} Nothing was charged; your seats are still held, so you can try again.`)
              : new CheckoutClosed("dismissed", "Payment window closed. Your seats are still held."),
          ),
      },
    });
    checkout.on("payment.failed", (response) => {
      failure = response.error?.description ?? "The payment did not go through.";
    });
    checkout.open();
  });
}
