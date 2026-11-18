"use server";

import { refresh } from "next/cache";
import { requireStaff } from "@/lib/dal";
import { failMessage } from "@/lib/errors";
import { isUuid } from "@/lib/intakes";
import { occurredYearRule, parseOccurredYear } from "@/lib/occurred-year";
import { answerShareRequest, registerSharedCase, requestShare, withdrawSharedCase } from "@/lib/shared-cases";
import { REASONS, type Reason } from "@/lib/types";

export type SharedState = { ok: boolean; message: string | null };

// Server Action은 공개 엔드포인트다 — 매번 실무자를 다시 확인한다. 누가 무엇을 할 수 있는지는 DB 함수가 최종으로 정한다 (ADR-041).

const MESSAGE_MAX = 1000; // share_requests.message · reply의 DB 제한과 같다
const COUNTRY_MAX = 60;

// DB 함수가 거절하며 낸 말 가운데 그대로 보여 줘도 되는 것 — 사건 내용이 들어가지 않는 정해진 문장이다.
const KNOWN = [
  "이미 공유 DB에 올린 사건입니다",
  "우리 단체의 사건이 아닙니다",
  "우리 단체가 올린 건이 아닙니다",
  "우리 단체가 올린 건입니다",
  "공유 DB에 없는 건입니다",
  "이미 요청해 답을 기다리는 건입니다",
  "관리자만 공유 요청에 답할 수 있습니다",
  "답할 수 있는 요청이 아닙니다",
];

function fail(doing: string, e: unknown): SharedState {
  const text = e instanceof Error ? e.message : String(e);
  const known = KNOWN.find((k) => text.includes(k));
  if (known) {
    refresh(); // 그 사이 바뀐 것(이미 내려갔거나 답이 달림)을 다시 보여 준다
    return { ok: false, message: `${known}.` };
  }
  return { ok: false, message: failMessage(doing, e) };
}

// 공유 DB에 등록 — 국가·사유·발생 연도만. intakeId를 주면 우리 사건과 묶는다(다른 단체에는 보이지 않는다).
export async function registerShared(input: {
  country: string;
  reason: string;
  year: string;
  intakeId: string;
}): Promise<SharedState> {
  await requireStaff();
  const country = String(input.country ?? "").trim();
  if (!country) return { ok: false, message: "국가를 입력하세요." };
  if (country.length > COUNTRY_MAX) return { ok: false, message: `국가는 ${COUNTRY_MAX}자 안으로 적어 주세요.` };
  if (!(REASONS as readonly string[]).includes(input.reason)) return { ok: false, message: "사유를 고르세요." };
  const year = parseOccurredYear(input.year);
  if (year === undefined) return { ok: false, message: occurredYearRule() };
  const intakeId = String(input.intakeId ?? "");
  if (intakeId && !isUuid(intakeId)) return { ok: false, message: "잘못된 요청입니다." };

  try {
    await registerSharedCase({ country, reason: input.reason as Reason, year, intakeId: intakeId || null });
  } catch (e) {
    return fail("공유 DB에 등록", e);
  }
  refresh();
  return { ok: true, message: "공유 DB에 등록했습니다." };
}

// 내리기 — 우리 단체가 올린 건만. 딸린 요청도 함께 지워진다.
export async function withdrawShared(id: string): Promise<SharedState> {
  await requireStaff();
  if (!isUuid(id)) return { ok: false, message: "잘못된 요청입니다." };
  try {
    await withdrawSharedCase(id);
  } catch (e) {
    return fail("공유 DB에서 내리기를", e);
  }
  refresh();
  return { ok: true, message: "공유 DB에서 내렸습니다." };
}

// 정보 공유 요청 — 다른 단체가 올린 건에. 아프로는 요청 글과 답만 전한다.
export async function sendShareRequest(sharedCaseId: string, message: string): Promise<SharedState> {
  await requireStaff();
  if (!isUuid(sharedCaseId)) return { ok: false, message: "잘못된 요청입니다." };
  const text = String(message ?? "").trim();
  if (!text) return { ok: false, message: "요청 내용을 적어 주세요." };
  if (text.length > MESSAGE_MAX) return { ok: false, message: `요청 내용은 ${MESSAGE_MAX}자 안으로 적어 주세요.` };
  try {
    await requestShare(sharedCaseId, text);
  } catch (e) {
    return fail("정보 공유를 요청", e);
  }
  refresh();
  return { ok: true, message: "정보 공유를 요청했습니다. 답은 보낸 요청에서 확인하세요." };
}

// 받은 요청에 답 — 관리자만 수락·거절한다 (단체 밖으로 정보를 내보내는 결정)
export async function answerRequest(id: string, accept: boolean, reply: string): Promise<SharedState> {
  const user = await requireStaff();
  if (!user.isAdmin) return { ok: false, message: "관리자만 공유 요청에 답할 수 있습니다." };
  if (!isUuid(id)) return { ok: false, message: "잘못된 요청입니다." };
  const text = String(reply ?? "").trim();
  if (text.length > MESSAGE_MAX) return { ok: false, message: `답은 ${MESSAGE_MAX}자 안으로 적어 주세요.` };
  try {
    await answerShareRequest(id, accept, text || null);
  } catch (e) {
    return fail("공유 요청에 답", e);
  }
  refresh();
  return { ok: true, message: accept ? "요청을 수락했습니다." : "요청을 거절했습니다." };
}
