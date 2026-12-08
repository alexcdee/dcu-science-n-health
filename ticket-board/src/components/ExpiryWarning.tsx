import { EXPIRY_DAYS } from "@/lib/config";

export function ExpiryWarning() {
  return (
    <p className="warning">
      <strong>Posts are deleted after {EXPIRY_DAYS} days</strong>, along with the list of
      interested buyers. Save any contacts you need before then.
    </p>
  );
}
