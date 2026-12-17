import { auth } from "@/auth";
import { redirect } from "next/navigation";
import type { ReturnRow } from "@/app/lib/api";
import { AnswerInfoRequest } from "./AnswerInfoRequest";
import { FileAppeal } from "./FileAppeal";
import { LiveRefresh } from "@/app/components/LiveRefresh";

const BACKEND = process.env.BACKEND_URL ?? "http://localhost:8000";

const STAGES = ["under review", "decided", "refunded"];

export default async function ReturnStatusPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session) redirect("/api/auth/signin");
  const { id } = await params;
  const token = (session as unknown as { accessToken?: string }).accessToken;
  const h = { authorization: `Bearer ${token}` };
  const [retRes, infoRes] = await Promise.all([
    fetch(`${BACKEND}/returns/${id}`, { headers: h, cache: "no-store" }),
    fetch(`${BACKEND}/returns/${id}/info-request`, {
      headers: h,
      cache: "no-store",
    }),
  ]);
  // expired session / someone else's return must not crash the page with a 500
  if (retRes.status === 401) redirect("/api/auth/signin");
  if (!retRes.ok) {
    return (
      <div className="card" style={{ padding: 14 }}>
        {retRes.status === 404
          ? "We could not find this return on your account. Are you signed in as the customer who submitted it?"
          : `Cannot load this return (HTTP ${retRes.status}). Try again in a moment.`}
      </div>
    );
  }
  const r: ReturnRow = await retRes.json();
  const infoReq: { id?: string; question?: string } = infoRes.ok
    ? await infoRes.json()
    : {};

  const stageIdx =
    r.refund_state === "refunded"
      ? 2
      : ["approved", "denied"].includes(r.status)
        ? 1
        : 0;

  // keep polling until the case reaches a final state for the customer:
  // refunded, or denied (an appeal re-opens it via the FileAppeal action, which refreshes)
  const settled = r.refund_state === "refunded" || r.status === "denied";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <LiveRefresh active={!settled} />
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>
        Return #{r.id.slice(0, 8)}
      </h1>

      <div style={{ display: "flex", gap: 8 }}>
        {STAGES.map((s, i) => (
          <div
            key={s}
            className="card"
            style={{
              padding: "6px 12px",
              opacity: i <= stageIdx ? 1 : 0.4,
              borderColor: i === stageIdx ? "var(--accent)" : "var(--border)",
            }}
          >
            {s}
          </div>
        ))}
      </div>

      {infoReq?.question && (
        <AnswerInfoRequest returnId={id} question={infoReq.question} />
      )}

      <div className="card" style={{ padding: 14 }}>
        <div>
          <strong>Status:</strong> {r.status}
        </div>
        <div>
          <strong>Reason:</strong> {r.reason_code}
          {r.reason_text ? ` — ${r.reason_text}` : ""}
        </div>
        <div>
          <strong>Amount:</strong> ${r.amount}
        </div>
        {r.final_decision && (
          <div>
            <strong>Decision:</strong> {r.final_decision}
          </div>
        )}
        {r.decision_reason && (
          <div style={{ marginTop: 8 }}>
            <strong>Explanation:</strong>
            <p className="muted">{r.decision_reason}</p>
          </div>
        )}
      </div>

      {r.status === "denied" && <FileAppeal returnId={id} />}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {r.photo_urls.map((u) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={u}
            src={u}
            alt="return"
            style={{ width: 200, borderRadius: 8 }}
          />
        ))}
      </div>
    </div>
  );
}
