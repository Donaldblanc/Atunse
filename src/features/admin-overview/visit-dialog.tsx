import { ClockIcon, EnvelopeSimpleIcon, MapPinIcon, PhoneIcon } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { APPOINTMENT_KIND_LABELS } from "@/features/orders/domain";
import { AdminDialog } from "@/shared/ui/admin-dialog";
import { CompleteVisitForm } from "./complete-visit-form";
import { overviewHref, rangeSearchParams, type OverviewSelection } from "./overview-range";
import { PairThumb } from "./pair-thumb";
import type { ScheduledVisitDetail } from "./scheduled-visit";


const STATUS_LABELS: Record<ScheduledVisitDetail["status"], string> = { SCHEDULED: "Scheduled", COMPLETED: "Completed", CANCELLED: "Cancelled" };
const STATUS_TONE: Record<ScheduledVisitDetail["status"], string> = { SCHEDULED: "blue", COMPLETED: "green", CANCELLED: "muted" };

/** "Sarah Kim" -> "SK". */
function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/**
 * The Overview's Schedule Item dialog (`?visit=`): who the visit is with and
 * where, the Order it belongs to, and the visit's own status. `visit` is null
 * when the link points at an Appointment that no longer exists.
 *
 * `calendarMonth` is set when the visit was opened from the Calendar screen
 * (`?calendarMonth=YYYY-MM`), so closing the dialog or opening Reschedule
 * returns there instead of the Overview.
 */
export function VisitDialog({
  visit,
  selection,
  calendarMonth,
}: {
  visit: ScheduledVisitDetail | null;
  selection: OverviewSelection;
  calendarMonth?: string | null;
}) {
  const closeHref = calendarMonth ? `/admin/calendar?month=${calendarMonth}` : overviewHref(selection);
  const title = (
    <span className="visit-title">
      <ClockIcon size={22} aria-hidden="true" /> Schedule Item
    </span>
  );

  if (!visit) {
    return (
      <AdminDialog title={title} closeHref={closeHref} size="sm">
        <p className="ov-empty">This visit no longer exists. It may have been removed.</p>
      </AdminDialog>
    );
  }

  const detailsLabel = `${APPOINTMENT_KIND_LABELS[visit.kind]} Details`;
  const orderHref = overviewHref(selection, { order: visit.order.id });
  return (
    <AdminDialog title={title} closeHref={closeHref} size="lg">
      <div className="visit-summary">
        <span className="visit-summary-icon" aria-hidden="true">
          <ClockIcon size={26} />
        </span>
        <div className="visit-summary-text">
          <p className="visit-summary-name">
            {APPOINTMENT_KIND_LABELS[visit.kind]} – {visit.customer.name}{" "}
            <span className="ov-tag" data-kind={visit.kind}>
              {APPOINTMENT_KIND_LABELS[visit.kind]}
            </span>
          </p>
          <p className="ov-cell-sub">
            {visit.window} · {visit.date}
          </p>
        </div>
      </div>

      <div className="visit-columns">
        <div className="visit-column">
          <section className="visit-section" aria-labelledby="visit-customer">
            <h3 id="visit-customer" className="visit-heading">
              Customer Information
            </h3>
            <div className="visit-customer">
              <span className="ov-review-avatar" aria-hidden="true">
                {initials(visit.customer.name)}
              </span>
              <div className="visit-customer-lines">
                <strong>{visit.customer.name}</strong>
                <a className="visit-line" href={`tel:${visit.customer.phone.replace(/[^\d+]/g, "")}`}>
                  <PhoneIcon size={16} aria-hidden="true" /> {visit.customer.phone}
                </a>
                <a className="visit-line" href={`mailto:${visit.customer.email}`}>
                  <EnvelopeSimpleIcon size={16} aria-hidden="true" /> {visit.customer.email}
                </a>
                <span className="visit-line">
                  <MapPinIcon size={16} aria-hidden="true" /> {visit.customer.address}
                </span>
              </div>
            </div>
          </section>

          <section className="visit-section" aria-labelledby="visit-order">
            <h3 id="visit-order" className="visit-heading">
              Order Details
            </h3>
            <div className="visit-order">
              <PairThumb photo={visit.order.photo} className="ov-thumb visit-thumb" iconSize={28} />
              <div className="visit-order-lines">
                <Link className="ov-ref visit-order-link" href={orderHref} scroll={false}>
                  {visit.order.reference}
                </Link>
                {visit.order.firstPair && <span className="ov-cell-main">{visit.order.firstPair}</span>}
                {visit.order.pairCount > 1 && <span className="ov-cell-sub">{visit.order.pairCount} pairs</span>}
                <span className="ov-cell-sub">
                  Estimate {visit.order.estimateIsMinimum ? "from " : ""}
                  {visit.order.estimate.format()}
                </span>
                {visit.order.services && <span className="ov-cell-sub">Services: {visit.order.services}</span>}
              </div>
            </div>
          </section>
        </div>

        <section className="visit-section" aria-labelledby="visit-details">
          <h3 id="visit-details" className="visit-heading">
            {detailsLabel}
          </h3>
          <dl className="visit-facts">
            <div>
              <dt>Time</dt>
              <dd>{visit.window}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <span className="ov-pill" data-tone={STATUS_TONE[visit.status]}>
                  {STATUS_LABELS[visit.status]}
                </span>
              </dd>
            </div>
            <div>
              <dt>Location</dt>
              <dd>{visit.customer.address}</dd>
            </div>
            {visit.customer.accessNotes && (
              <div>
                <dt>Access notes</dt>
                <dd>{visit.customer.accessNotes}</dd>
              </div>
            )}
            <div>
              <dt>Notes</dt>
              <dd>{visit.notes ?? <span className="ov-cell-sub">No notes</span>}</dd>
            </div>
          </dl>
        </section>
      </div>

      <div className="visit-actions">
        <CompleteVisitForm
          appointmentId={visit.appointmentId}
          scheduled={visit.status === "SCHEDULED"}
          plan={visit.plan}
          pairLabels={visit.pairLabels}
          rangeFields={[...rangeSearchParams(selection)]}
        />
        <a className="admin-btn" data-variant="secondary" href={`tel:${visit.customer.phone.replace(/[^\d+]/g, "")}`}>
          <PhoneIcon size={18} aria-hidden="true" /> Contact Customer
        </a>
        {visit.status === "SCHEDULED" && (
          <Link
            className="admin-btn"
            data-variant="secondary"
            href={overviewHref(selection, { visit: visit.appointmentId, reschedule: "1", ...(calendarMonth ? { calendarMonth } : {}) })}
            scroll={false}
          >
            Reschedule
          </Link>
        )}
      </div>
    </AdminDialog>
  );
}
