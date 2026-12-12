import type { PaymentGateway } from "../../src/payments/gateway.js";
import { SandboxGateway } from "../../src/payments/sandbox-gateway.js";

/** The sandbox, with switches to make it fail the way real gateways sometimes do. */
export class TroubledGateway extends SandboxGateway implements PaymentGateway {
  failIntents = false;
  failRefunds = 0;
  refunds = 0;
  cancels: string[] = [];

  override async createIntent(...args: Parameters<SandboxGateway["createIntent"]>) {
    if (this.failIntents) throw new Error("gateway timed out");
    return super.createIntent(...args);
  }

  override async refund(...args: Parameters<SandboxGateway["refund"]>) {
    if (this.failRefunds > 0) {
      this.failRefunds--;
      throw new Error("gateway timed out");
    }
    this.refunds++;
    return super.refund(...args);
  }

  override async cancel(gatewayRef: string) {
    this.cancels.push(gatewayRef);
  }
}
