import type { PendingRefund } from "../api";
import { money } from "./DataTable";

export function RefundCard({
  refund,
  disabled,
  onDecide,
}: {
  refund: PendingRefund;
  disabled: boolean;
  onDecide: (d: "approve" | "reject") => void;
}) {
  return (
    <div className="refund-card card" role="group" aria-label="Refund approval">
      <div className="refund-head">
        <span className="pause">⏸ Paused</span>
        <strong>Refund needs approval</strong>
      </div>
      <dl>
        <dt>Payment</dt><dd>#{refund.paymentId}{refund.product ? ` · ${refund.product}` : ""}</dd>
        <dt>Amount</dt><dd className="amount">{money(refund.amount)}</dd>
        {refund.method && (<><dt>Paid with</dt><dd>{refund.method}</dd></>)}
        <dt>Reason</dt><dd>{refund.reason}</dd>
      </dl>
      <p className="muted small">The agent called <code>issue_refund</code>. Nothing changes in the database until you approve.</p>
      <div className="actions">
        <button className="danger" disabled={disabled} onClick={() => onDecide("reject")}>Reject</button>
        <button className="primary" disabled={disabled} onClick={() => onDecide("approve")}>Approve refund</button>
      </div>
    </div>
  );
}
