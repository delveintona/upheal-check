"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { ComboInput, FIELD, SelectField } from "@/components/combo-input";
import { ConfirmBox } from "@/components/confirm-box";
import { REASON_LABEL } from "@/lib/labels";
import { OCCURRED_YEAR_MIN } from "@/lib/occurred-year";
import type { OwnCaseOption, SharedBoardData, SharedCase, ShareRequestRow, ShareRequestStatus } from "@/lib/shared-cases";
import { REASONS } from "@/lib/types";
import { answerRequest, registerShared, sendShareRequest, withdrawShared, type SharedState } from "./actions";

// 공유 DB 화면 (ADR-041): 목록(국가·사유 조건) · 등록 · 내리기 · 정보 공유 요청 · 받은 요청과 답 · 보낸 요청.
// 누가 무엇을 할 수 있는지는 DB 함수가 정한다 — 여기서는 할 수 없는 버튼을 보이지 않을 뿐이다.

const btn =
  "h-8 whitespace-nowrap rounded-lg border border-[#CBD2DC] bg-white px-3.5 text-[13px] font-medium hover:bg-canvas disabled:opacity-60";
const primary = "h-8 whitespace-nowrap rounded-lg bg-ink px-3.5 text-[13px] font-medium text-white hover:bg-accent-dark disabled:opacity-60";
const area =
  "w-full rounded-lg border border-[#CBD2DC] bg-white px-2.5 py-2 text-[13px] text-ink placeholder:text-muted focus:border-ink focus:outline-none";
const MESSAGE_MAX = 1000;

const STATUS_LABEL: Record<ShareRequestStatus, string> = { open: "답 대기", accepted: "수락", declined: "거절" };
const STATUS_TONE: Record<ShareRequestStatus, string> = {
  open: "border-amber-200 bg-amber-50 text-amber-800",
  accepted: "border-green-200 bg-green-50 text-green-800",
  declined: "border-line bg-white text-muted",
};

const yearText = (y: number | null) => (y === null ? "미입력" : `${y}년`);
// "A국 · 2021년 · 정치" — 요청이 어느 건에 대한 것인지
function caseText(c: { country: string | null; occurred_year: number | null; reason: SharedCase["reason"] | null }) {
  return [c.country ?? "국가 미입력", yearText(c.occurred_year), c.reason ? REASON_LABEL[c.reason] : "사유 미입력"].join(" · ");
}

export function SharedBoard({
  cases,
  received,
  sent,
  ownCases,
  countries,
  isAdmin,
  yearMax,
}: SharedBoardData & { countries: string[]; isAdmin: boolean; yearMax: number }) {
  // 동작 결과 한 줄 — 어느 동작이든 여기 한곳에 보인다
  const [result, setResult] = useState<SharedState | null>(null);
  const [pending, start] = useTransition();
  const run = (action: () => Promise<SharedState>, after?: (ok: boolean) => void) =>
    start(async () => {
      const res = await action();
      setResult(res);
      after?.(res.ok);
    });

  const [adding, setAdding] = useState(false);
  const [country, setCountry] = useState("");
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState<{ id: string; kind: "withdraw" | "request" } | null>(null);

  const listCountries = [...new Set(cases.map((c) => c.country))].sort((a, b) => a.localeCompare(b, "ko"));
  const shown = cases.filter((c) => (!country || c.country === country) && (!reason || c.reason === reason));
  const waiting = received.filter((r) => r.status === "open").length;

  return (
    <div className="space-y-6">
      {(pending || result?.message) && (
        <p
          role="status"
          className={`rounded-lg border px-3 py-2 text-[13px] ${
            pending ? "border-line bg-white text-muted" : result?.ok ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {pending ? "처리 중…" : result?.message}
        </p>
      )}

      <section aria-labelledby="shared-list-title" className="rounded-xl border border-line bg-white">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
          <h2 id="shared-list-title" className="font-medium">
            등록된 사건 <span className="font-normal tabular-nums text-muted">{shown.length}건</span>
          </h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SelectField aria-label="국가 조건" value={country} onChange={(e) => setCountry(e.target.value)} className="w-36">
              <option value="">국가 전체</option>
              {listCountries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </SelectField>
            <SelectField aria-label="사유 조건" value={reason} onChange={(e) => setReason(e.target.value)} className="w-32">
              <option value="">사유 전체</option>
              {REASONS.map((r) => (
                <option key={r} value={r}>
                  {REASON_LABEL[r]}
                </option>
              ))}
            </SelectField>
            {!adding && (
              <button type="button" onClick={() => setAdding(true)} className={primary}>
                공유 DB에 등록
              </button>
            )}
          </div>
        </div>

        {adding && (
          <RegisterForm
            ownCases={ownCases}
            countries={countries}
            yearMax={yearMax}
            pending={pending}
            onCancel={() => setAdding(false)}
            onRegister={(input) => run(() => registerShared(input), (ok) => ok && setAdding(false))}
          />
        )}

        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-muted">
            {cases.length === 0 ? "아직 등록된 사건이 없습니다." : "조건에 맞는 사건이 없습니다."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-gray-50 text-muted">
                <tr>
                  <Th>단체</Th>
                  <Th>국가</Th>
                  <Th>발생 연도</Th>
                  <Th>사유</Th>
                  <Th>등록 날짜</Th>
                  <Th>
                    <span className="sr-only">할 일</span>
                  </Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {shown.map((c) => (
                  <CaseRows
                    key={c.id}
                    c={c}
                    mode={open?.id === c.id ? open.kind : null}
                    pending={pending}
                    onOpen={(kind) => setOpen(kind ? { id: c.id, kind } : null)}
                    onWithdraw={() => run(() => withdrawShared(c.id), () => setOpen(null))}
                    onRequest={(message) => run(() => sendShareRequest(c.id, message), (ok) => ok && setOpen(null))}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="shared-received-title" className="rounded-xl border border-line bg-white">
        <div className="border-b border-line px-4 py-3">
          <h2 id="shared-received-title" className="font-medium">
            받은 요청 <span className="font-normal tabular-nums text-muted">답 대기 {waiting}건</span>
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            다른 단체가 우리가 올린 건에 보낸 요청입니다. 수락과 거절은 관리자가 합니다. 수락해도 사건 내용이 넘어가지 않습니다 —
            자료는 단체끼리 주고받습니다.
          </p>
        </div>
        {received.length === 0 ? (
          <p className="px-4 py-6 text-muted">받은 요청이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {received.map((r) => (
              <RequestItem
                key={r.id}
                r={r}
                direction="received"
                canAnswer={isAdmin}
                pending={pending}
                onAnswer={(accept, reply) => run(() => answerRequest(r.id, accept, reply))}
              />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="shared-sent-title" className="rounded-xl border border-line bg-white">
        <div className="border-b border-line px-4 py-3">
          <h2 id="shared-sent-title" className="font-medium">
            보낸 요청 <span className="font-normal tabular-nums text-muted">{sent.length}건</span>
          </h2>
        </div>
        {sent.length === 0 ? (
          <p className="px-4 py-6 text-muted">보낸 요청이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {sent.map((r) => (
              <RequestItem key={r.id} r={r} direction="sent" canAnswer={false} pending={pending} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="whitespace-nowrap px-4 py-2 font-medium">{children}</th>;
}

// 목록 한 줄 + (열었을 때) 그 아래 내리기 확인 · 요청 쓰기
function CaseRows({
  c,
  mode,
  pending,
  onOpen,
  onWithdraw,
  onRequest,
}: {
  c: SharedCase;
  mode: "withdraw" | "request" | null;
  pending: boolean;
  onOpen: (kind: "withdraw" | "request" | null) => void;
  onWithdraw: () => void;
  onRequest: (message: string) => void;
}) {
  return (
    <>
      <tr className={c.mine ? "bg-brand-soft/30" : ""}>
        <td className="px-4 py-2">
          {c.org_name}
          {c.mine && <span className="ml-2 rounded border border-line bg-white px-1.5 py-0.5 text-xs text-muted">우리 단체</span>}
          {/* 어느 사건인지는 올린 단체에게만 보인다 */}
          {c.mine && c.case_no && c.intake_id && (
            <Link href={`/intakes/${c.intake_id}`} className="ml-2 text-xs text-accent hover:underline">
              {c.case_no}
            </Link>
          )}
        </td>
        <td className="whitespace-nowrap px-4 py-2">{c.country}</td>
        <td className={`whitespace-nowrap px-4 py-2 tabular-nums ${c.occurred_year === null ? "text-muted" : ""}`}>{yearText(c.occurred_year)}</td>
        <td className="whitespace-nowrap px-4 py-2">{REASON_LABEL[c.reason]}</td>
        <td className="whitespace-nowrap px-4 py-2 tabular-nums">{c.registered_on}</td>
        <td className="whitespace-nowrap px-4 py-2 text-right">
          {mode ? null : c.mine ? (
            <button type="button" disabled={pending} onClick={() => onOpen("withdraw")} className={btn}>
              내리기
            </button>
          ) : c.requested ? (
            <span className="text-[13px] text-muted">요청함 · 답 대기</span>
          ) : (
            <button type="button" disabled={pending} onClick={() => onOpen("request")} className={btn}>
              정보 공유 요청
            </button>
          )}
        </td>
      </tr>
      {mode === "withdraw" && (
        <tr>
          <td colSpan={6} className="px-4 pb-3">
            <ConfirmBox
              message={`${caseText(c)} 건을 공유 DB에서 내릴까요? 이 건에 온 정보 공유 요청도 함께 지워집니다.`}
              confirmLabel="내리기"
              onConfirm={onWithdraw}
              onCancel={() => onOpen(null)}
            />
          </td>
        </tr>
      )}
      {mode === "request" && (
        <tr>
          <td colSpan={6} className="px-4 pb-3">
            <RequestForm label={`${c.org_name}에 보내는 요청 — ${caseText(c)}`} pending={pending} onSend={onRequest} onCancel={() => onOpen(null)} />
          </td>
        </tr>
      )}
    </>
  );
}

function RequestForm({
  label,
  pending,
  onSend,
  onCancel,
}: {
  label: string;
  pending: boolean;
  onSend: (message: string) => void;
  onCancel: () => void;
}) {
  const [message, setMessage] = useState("");
  const noteId = useId();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (message.trim()) onSend(message);
      }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
      className="space-y-2 rounded-lg border border-line bg-panel p-3"
    >
      <label className="block">
        <span className="mb-1 block text-[13px] font-medium">{label}</span>
        <textarea
          autoFocus
          required
          rows={3}
          maxLength={MESSAGE_MAX}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="무엇을 알고 싶은지, 어디로 답을 받으면 되는지 적습니다"
          aria-describedby={noteId}
          className={area}
        />
      </label>
      <p id={noteId} className="text-xs text-[#A3461A]">
        개인정보를 적지 마세요. 수락해도 사건 내용이 넘어오지 않습니다 — 자료는 단체끼리 주고받습니다
      </p>
      <div className="flex gap-2">
        <button type="submit" disabled={pending || !message.trim()} className={primary}>
          요청 보내기
        </button>
        <button type="button" onClick={onCancel} className={btn}>
          취소
        </button>
      </div>
    </form>
  );
}

// 받은 요청 · 보낸 요청 한 건
function RequestItem({
  r,
  direction,
  canAnswer,
  pending,
  onAnswer,
}: {
  r: ShareRequestRow;
  direction: "received" | "sent";
  canAnswer: boolean;
  pending: boolean;
  onAnswer?: (accept: boolean, reply: string) => void;
}) {
  const [reply, setReply] = useState("");
  const [asking, setAsking] = useState<boolean | null>(null); // 수락(true)·거절(false)을 한 번 더 묻는 중
  const received = direction === "received";
  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">
          {received ? `${r.other_org}에서` : `${r.other_org}에`}
        </span>
        <span className="text-[13px] text-ink-soft">{caseText(r)}</span>
        {r.case_no && r.intake_id && (
          <Link href={`/intakes/${r.intake_id}`} className="text-xs text-accent hover:underline">
            {r.case_no}
          </Link>
        )}
        <span className={`rounded border px-1.5 py-0.5 text-xs ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
        <span className="ml-auto text-xs tabular-nums text-muted">{r.requested_on} 요청</span>
      </div>
      <p className="whitespace-pre-wrap break-words text-[13px]">{r.message}</p>

      {r.status !== "open" && (
        <div className="rounded-lg bg-panel px-3 py-2 text-[13px]">
          <p className="text-xs text-muted">
            {received ? "우리 단체의 답" : `${r.other_org}의 답`}
            {r.answered_on ? ` · ${r.answered_on}` : ""}
          </p>
          <p className={`mt-0.5 whitespace-pre-wrap break-words ${r.reply ? "" : "text-muted"}`}>{r.reply ?? "적은 답이 없습니다."}</p>
        </div>
      )}

      {received && r.status === "open" && !canAnswer && <p className="text-xs text-muted">답은 단체 관리자가 합니다.</p>}

      {received && r.status === "open" && canAnswer && onAnswer && (
        <div className="space-y-2">
          <label className="block">
            <span className="mb-1 block text-xs text-muted">답 — 비워 둘 수 있습니다</span>
            <textarea
              rows={2}
              maxLength={MESSAGE_MAX}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder="자료를 어떻게 주고받을지 등을 적습니다. 개인정보는 적지 마세요"
              className={area}
            />
          </label>
          {asking === null ? (
            <div className="flex gap-2">
              <button type="button" disabled={pending} onClick={() => setAsking(true)} className={primary}>
                수락
              </button>
              <button type="button" disabled={pending} onClick={() => setAsking(false)} className={btn}>
                거절
              </button>
            </div>
          ) : (
            <ConfirmBox
              message={
                asking
                  ? `${r.other_org}의 요청을 수락할까요? 답을 보낸 뒤에는 고칠 수 없습니다. 수락해도 사건 내용이 넘어가지 않습니다.`
                  : `${r.other_org}의 요청을 거절할까요? 답을 보낸 뒤에는 고칠 수 없습니다.`
              }
              confirmLabel={asking ? "수락" : "거절"}
              cancelLabel="그대로 두기"
              onConfirm={() => {
                const accept = asking;
                setAsking(null);
                onAnswer(accept, reply);
              }}
              onCancel={() => setAsking(null)}
            />
          )}
        </div>
      )}
    </li>
  );
}

// 등록 폼 — 국가·사유·발생 연도만 올라간다. "우리 사건에서 불러오기"는 칸을 채우고 그 사건과 묶어 둔다(묶음은 우리 단체만 본다).
function RegisterForm({
  ownCases,
  countries,
  yearMax,
  pending,
  onCancel,
  onRegister,
}: {
  ownCases: OwnCaseOption[];
  countries: string[];
  yearMax: number;
  pending: boolean;
  onCancel: () => void;
  onRegister: (input: { country: string; reason: string; year: string; intakeId: string }) => void;
}) {
  const [intakeId, setIntakeId] = useState("");
  const [country, setCountry] = useState("");
  const [reason, setReason] = useState("");
  const [year, setYear] = useState("");
  const [asking, setAsking] = useState(false);
  const countryId = useId();
  const noteId = useId();

  const pick = (id: string) => {
    setIntakeId(id);
    setAsking(false);
    const own = ownCases.find((o) => o.id === id);
    if (!own) return;
    // 사건의 정리 항목으로 채운다 — 비어 있는 항목은 직접 적는다
    setCountry(own.country ?? "");
    setReason(own.reason ?? "");
    setYear(own.occurred_year === null ? "" : String(own.occurred_year));
  };

  const summary = [country.trim(), year.trim() ? `${year.trim()}년` : "연도 미입력", reason ? REASON_LABEL[reason as keyof typeof REASON_LABEL] : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setAsking(true); // 다른 단체에 보이게 되는 동작이라 한 번 더 묻는다
      }}
      className="space-y-3 border-b border-line bg-panel p-4"
    >
      <h3 className="text-sm font-semibold">공유 DB에 등록</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block sm:col-span-2 lg:col-span-4">
          <span className="mb-1 block text-muted">우리 사건에서 불러오기 — 고르지 않아도 됩니다</span>
          <SelectField value={intakeId} onChange={(e) => pick(e.target.value)} className="max-w-xl">
            <option value="">불러오지 않고 직접 적기</option>
            {ownCases.map((o) => (
              <option key={o.id} value={o.id}>
                {o.case_no} · {caseText(o)}
              </option>
            ))}
          </SelectField>
        </label>
        <div>
          <label htmlFor={countryId} className="mb-1 block text-muted">
            국가
          </label>
          <ComboInput id={countryId} value={country} onValueChange={setCountry} options={countries} label="국가" placeholder="직접 입력" />
        </div>
        <label className="block">
          <span className="mb-1 block text-muted">사유</span>
          <SelectField required value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="" disabled>
              고르세요
            </option>
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {REASON_LABEL[r]}
              </option>
            ))}
          </SelectField>
        </label>
        <label className="block">
          <span className="mb-1 block text-muted">발생 연도 — 모르면 비움</span>
          <input
            type="number"
            inputMode="numeric"
            min={OCCURRED_YEAR_MIN}
            max={yearMax}
            step={1}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            placeholder="미입력"
            className={FIELD}
          />
        </label>
      </div>
      <div id={noteId} className="space-y-1 text-xs">
        <p className="text-[#A3461A]">드문 국가·연도·사유는 그것만으로 사건이 짐작될 수 있습니다</p>
        <p className="text-muted">
          등록하면 다른 단체 실무자에게 우리 단체 이름과 국가·발생 연도·사유·등록 날짜가 보입니다. 접수번호와 원문은 보이지 않습니다.
          고치기는 없습니다 — 내리고 다시 올립니다.
        </p>
      </div>
      {asking ? (
        <ConfirmBox
          message={`${summary} 건을 공유 DB에 등록할까요? 다른 단체 실무자에게 보입니다.`}
          confirmLabel="등록"
          onConfirm={() => {
            setAsking(false);
            onRegister({ country, reason, year, intakeId });
          }}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <div className="flex gap-2">
          <button type="submit" disabled={pending || !country.trim() || !reason} aria-describedby={noteId} className={primary}>
            등록
          </button>
          <button type="button" onClick={onCancel} className={btn}>
            닫기
          </button>
        </div>
      )}
    </form>
  );
}
