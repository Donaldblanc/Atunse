import { Money } from "@/shared/money/money";
import type { HandoffLine } from "./pricing";

/** A Handoff Fee's amount: "$10", "FREE", or a waived fee as the struck-through base fee plus FREE. */
export function HandoffFeeAmount({ line }: { line: HandoffLine }) {
  if (line.waived) {
    return (
      <>
        <s>
          <span className="landing-visually-hidden">was </span>
          {Money.fromCents(line.baseFeeCents).format()}
        </s>{" "}
        FREE
      </>
    );
  }
  return <>{line.feeCents === 0 ? "FREE" : Money.fromCents(line.feeCents).format()}</>;
}
