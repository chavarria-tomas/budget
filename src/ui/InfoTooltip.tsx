interface InfoTooltipProps {
  text: string;
}

export default function InfoTooltip({ text }: InfoTooltipProps) {
  return (
    <span className="info-tooltip" tabIndex={0}>
      <span className="info-tooltip-mark" aria-hidden="true">
        ?
      </span>
      <span className="info-tooltip-bubble" role="tooltip">
        {text}
      </span>
      <span className="visually-hidden">{text}</span>
    </span>
  );
}
