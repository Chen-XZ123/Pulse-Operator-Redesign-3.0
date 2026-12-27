"use client";

import QRCode from "qrcode";
import { useI18n } from "./i18n";

export function StudentEntryQr({
  value,
  className,
}: {
  readonly value: string;
  readonly className?: string | undefined;
}) {
  const { t } = useI18n();
  let code: ReturnType<typeof QRCode.create>;
  try {
    code = QRCode.create(value, { errorCorrectionLevel: "M" });
  } catch {
    return <p role="status">{t("operator.session.qrFailure")}</p>;
  }
  const quiet = 4;
  const size = code.modules.size + quiet * 2;
  const path: string[] = [];
  for (let row = 0; row < code.modules.size; row += 1) {
    for (let column = 0; column < code.modules.size; column += 1) {
      if (code.modules.get(row, column))
        path.push(`M${column + quiet} ${row + quiet}h1v1h-1z`);
    }
  }
  return (
    <svg
      role="img"
      aria-label={t("operator.session.qrLabel")}
      className={className}
      focusable="false"
      shapeRendering="crispEdges"
      viewBox={`0 0 ${size} ${size}`}
      width="240"
      height="240"
      style={{ maxWidth: "100%", height: "auto" }}
    >
      <rect fill="white" height={size} width={size} />
      <path d={path.join("")} fill="black" />
    </svg>
  );
}
