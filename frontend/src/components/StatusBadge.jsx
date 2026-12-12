import { statusClasses, titleCase } from "../utils/format";

export default function StatusBadge({ status }) {
  return (
    <span className={`badge ${statusClasses(status)}`}>
      {titleCase(status) || "-"}
    </span>
  );
}
