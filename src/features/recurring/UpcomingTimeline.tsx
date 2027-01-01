import type { RecurringRule } from './types';
import { previewUpcoming } from './scheduler';

interface UpcomingTimelineProps {
  rules: RecurringRule[];
  envelopeNameBySeriesId: Map<string, string>;
  occurrencesPerRule?: number;
}

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

export default function UpcomingTimeline({
  rules,
  envelopeNameBySeriesId,
  occurrencesPerRule = 3,
}: UpcomingTimelineProps) {
  const active = rules.filter((r) => r.active);
  const items = active
    .flatMap((rule) =>
      previewUpcoming(rule, occurrencesPerRule).map((date) => ({ date, rule })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  if (items.length === 0) {
    return <p>No upcoming recurring items.</p>;
  }

  return (
    <ul className="upcoming-timeline">
      {items.map(({ date, rule }, i) => (
        <li key={`${rule.id}-${date}-${i}`}>
          <strong>{date}</strong> — {rule.payee || envelopeNameBySeriesId.get(rule.envelopeId) || 'Recurring'} (
          {envelopeNameBySeriesId.get(rule.envelopeId) ?? '—'}): {money(rule.amountOriginal)} {rule.currency}
        </li>
      ))}
    </ul>
  );
}
