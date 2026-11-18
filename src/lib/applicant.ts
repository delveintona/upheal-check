import "server-only";
import { createClient } from "./supabase/server";
import { readAnswers, type Answers } from "./completeness";
import type { MySubmission } from "./types";

// 신청자 포털 스위치. DB(app_settings)가 기준이며, 꺼져 있으면 DB 함수도 제출을 거부한다. (ADR-008)
export async function portalEnabled(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("applicant_portal_enabled").maybeSingle();
  return data?.applicant_portal_enabled === true;
}

export async function getDraft(): Promise<{ answers: Answers; updated_at: string } | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("applicant_drafts").select("answers, updated_at").maybeSingle();
  if (error) throw new Error(`임시 저장본 조회 실패: ${error.message}`);
  if (!data) return null;
  return { answers: readAnswers(data.answers as Record<string, unknown>), updated_at: data.updated_at as string };
}

export async function saveDraft(answers: Answers, userId: string) {
  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("applicant_drafts")
    .update({ answers, updated_at: new Date().toISOString() })
    .eq("applicant_id", userId)
    .select("id");
  if (error) throw new Error(`임시 저장 실패: ${error.message}`);
  if (updated && updated.length > 0) return;
  const { error: insertError } = await supabase.from("applicant_drafts").insert({ answers });
  if (insertError) throw new Error(`임시 저장 실패: ${insertError.message}`);
}

export async function submitIntake(answers: Answers): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_intake", { p_answers: answers });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function mySubmissions(): Promise<MySubmission[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_submissions");
  if (error) throw new Error(`제출 현황 조회 실패: ${error.message}`);
  return (data ?? []) as MySubmission[];
}

export async function respondToRequest(requestId: string, text: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_info_request", { p_request_id: requestId, p_text: text });
  if (error) throw new Error(error.message);
}
