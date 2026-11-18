import { STATUS_LABEL } from "@/lib/labels";
import type { Status } from "@/lib/types";

const STYLE: Record<Status, string> = {
  new: "border-accent/40 bg-accent-light text-accent-dark",
  reviewing: "border-gray-300 bg-gray-50 text-gray-700",
  needs_info: "border-amber-300 bg-amber-50 text-amber-800",
  in_progress: "border-gray-400 bg-gray-700 text-white",
  closed: "border-gray-200 bg-white text-gray-400",
};

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium ${STYLE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}
