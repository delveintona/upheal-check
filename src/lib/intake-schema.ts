// 공익법센터 어필 인테이크 폼(구글폼)의 문항 설정 — 문항 ID · 원문 제목 · 화면 섹션 · 유형을 한 곳에서 관리한다 (ADR-063).
// Q번호는 폼 항목 순서(0부터)로 만든 ID이고 시트 열 번호가 아니다. 섹션 제목·이미지도 번호를 차지한다(문항이 아닌 항목은 빠진다).
// title은 매핑용 제목 — 실제 시트 제목이 더 길 수 있어 "시트 제목이 이 제목으로 시작하면" 같은 문항으로 본다.
// 같은 제목이 여러 번 나오는 문항(Q17/Q18 등)은 열 순서(몇 번째로 나왔는지)로 가른다. 제목만으로 객체 키를 만들지 않는다.

export type QType = "short" | "long" | "choice" | "multi" | "date" | "file" | "dropdown";

export type SectionKey = "basic" | "stay" | "reason" | "apply" | "appeal" | "suit" | "past" | "etc";

export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "basic", label: "기본 정보·연락처" },
  { key: "stay", label: "체류·절차 현황" },
  { key: "reason", label: "난민신청 사유·증거" },
  { key: "apply", label: "난민신청·재신청" },
  { key: "appeal", label: "이의신청" },
  { key: "suit", label: "소송" },
  { key: "past", label: "과거 난민신청 서류" },
  { key: "etc", label: "기타·동의·확인 필요" },
];

export type Question = {
  id: string; // "Q00"…
  title: string;
  section: SectionKey;
  group?: "1심" | "2심" | "3심"; // 소송 섹션의 하위 구분
  type: QType;
  required: boolean;
};

const q = (n: number, title: string, section: SectionKey, type: QType, required = false, group?: Question["group"]): Question => ({
  id: `Q${String(n).padStart(2, "0")}`,
  title,
  section,
  type,
  required,
  group,
});

export const QUESTIONS: Question[] = [
  // 1. 기본 정보·연락처
  q(0, "이름(전체)", "basic", "short", true),
  q(1, "성", "basic", "short", true),
  q(2, "출신국", "basic", "dropdown", true),
  q(3, "생년월일", "basic", "date", true),
  q(4, "성별", "basic", "choice", true),
  q(5, "취약성", "basic", "multi", true),
  q(6, "사용 언어", "basic", "multi", true),
  q(7, "전화번호", "basic", "short", true),
  q(8, "이메일 주소", "basic", "short", true),
  q(9, "현재 위치", "basic", "multi", true),
  q(10, "동거 가족 정보", "basic", "multi", true),
  // 2. 체류·절차 현황
  q(11, "한국 도착일", "stay", "date"),
  q(12, "현재 체류자격", "stay", "choice", true),
  q(13, "체류기간 만료일", "stay", "date"),
  q(14, "난민재신청 여부", "stay", "choice", true),
  q(15, "난민인정절차 진행 단계", "stay", "choice", true),
  // 3. 난민신청 사유·증거 (Q17·Q18은 제목이 같다)
  q(17, "출신국을 떠난 이유가 무엇입니까?", "reason", "short", true),
  q(18, "출신국을 떠난 이유가 무엇입니까?", "reason", "short", true),
  q(19, "난민신청을 하는 이유가 무엇입니까?", "reason", "multi", true),
  q(20, "난민신청 사유와 관련하여 과거에 귀하의 국가에서 겪은 어려움에 대해서 적어 주세요", "reason", "long", true),
  q(21, "본국으로 돌아가면 본인의 신변 관련 가장 걱정되는 점이 무엇입니까?", "reason", "long", true),
  q(22, "박해 위험을 증명할 수 있는 문서나 사진을 제출해 주세요", "reason", "file"),
  q(23, "난민신청 관련하여 본인이 나온 기사 및 동영상 URL주소를 입력해 주세요", "reason", "long"),
  // 4. 난민신청·재신청
  q(25, "이번이 첫번째 난민신청입니까?", "apply", "choice", true),
  q(27, "난민신청일", "apply", "date"),
  q(28, "난민 거부 처분 결정 통지서 받은 날짜", "apply", "date"),
  q(29, "출입국에 제출한 난민신청서를 업로드 해주세요", "apply", "file"),
  q(30, "난민불인정결정 통지서를 업로드 해주세요", "apply", "file", true),
  q(31, "난민불인정 사유서를 업로드 해주세요", "apply", "file", true),
  q(32, "난민면접조서 전체를 업로드 해주세요", "apply", "file", true),
  q(33, "법무부에 이의신청서를 접수했습니까?", "apply", "choice", true),
  // 5. 이의신청
  q(35, "이의신청을 제기(접수)한 날은 언제입니까?", "appeal", "date", true),
  q(36, "이의신청 기각 결정을 받았습니까?", "appeal", "choice", true),
  q(38, "이의신청 기각 결정 통지서를 출입국관리사무소에 가서 실제 받은 날짜는 언제입니까?", "appeal", "date", true),
  q(39, "이의신청 접수증, 이의신청서가 있다면 사진을 업로드 해주세요.", "appeal", "file"),
  q(40, "이의신청 기각 결정 통지서를 업로드 해주세요", "appeal", "file", true),
  q(41, "법원에 소를 제기하였습니까? 소를 제기하였다면 현재 몇 심 단계에 있습니까?", "appeal", "choice", true),
  // 6. 소송
  q(43, "사건번호가 적혀 있는 법원 서류 제출", "suit", "file", true, "1심"),
  q(44, "1심 법원의 판결이 나왔습니까?", "suit", "choice", true, "1심"),
  q(46, "1심 법원 판결문을 업로드 해주세요", "suit", "file", true, "1심"),
  q(48, "사건번호가 적혀 있는 법원 서류 제출", "suit", "file", true, "2심"),
  q(49, "1심 법원 판결문", "suit", "file", true, "2심"),
  q(50, "2심 판결문이 나왔습니까?", "suit", "choice", true, "2심"),
  q(52, "2심 판결문을 업로드 해주세요", "suit", "file", true, "2심"),
  q(54, "사건 번호가 적혀 있는 법원 서류 제출", "suit", "file", true, "3심"),
  q(55, "1심 법원 판결문을 업로드 해주세요", "suit", "file", false, "3심"),
  q(56, "2심 법원 판결문을 업로드 해주세요", "suit", "file", false, "3심"),
  q(57, "3심 법원 판결문이 나왔습니까?", "suit", "choice", true, "3심"),
  q(59, "3심 법원 판결문을 업로드 해주세요", "suit", "file", false, "3심"),
  // 7. 과거 난민신청 서류
  q(61, "과거 난민불인정처분 결정통지서를 업로드 해주세요", "past", "file", true),
  q(63, "과거 난민불인정처분 사유서를 업로드 해주세요", "past", "file", true),
  q(65, "과거 난민면접조서를 업로드 해주세요", "past", "file", true),
  q(68, "과거 난민소송에서 받은 법원 판결문을 업로드 해주세요", "past", "file", true),
  q(69, "새로운 난민신청서를 접수하였습니까?", "past", "choice", true),
  // 8. 기타·동의·확인 필요
  q(71, "지금까지 작성하지 않은 추가 정보나 추가 하실 말씀이 있으시면 여기에 적어주세요", "etc", "long"),
  q(73, "개인정보를 제공하시는 것에 동의하십니까?", "etc", "choice", true),
  q(74, "Message", "etc", "short"), // 용도 확인 필요
  q(75, "Image Urls", "etc", "short"), // 용도 확인 필요
];

// 문항이 아닌 항목(섹션 구분·샘플 이미지)의 번호 — ID가 비는 자리를 설명하려고 둔다
export const NON_QUESTION_IDS = ["Q16", "Q24", "Q26", "Q34", "Q37", "Q42", "Q45", "Q47", "Q51", "Q53", "Q58", "Q60", "Q62", "Q64", "Q66", "Q67", "Q70", "Q72"];

export const QUESTION_BY_ID = new Map(QUESTIONS.map((x) => [x.id, x]));

// 값을 가린 채 보여 줄 문항 — 필요할 때 눌러서 본다 (접근 권한을 대신하지 않는다)
export const MASKED_IDS = new Set(["Q03", "Q07", "Q08"]);

// 화면 맨 위 요약에 쓰는 문항
export const SUMMARY_IDS = ["Q00", "Q01", "Q02", "Q05", "Q09", "Q12", "Q13", "Q15"] as const;

// 직접 작성 화면의 고르기 선택지 (ADR-066) — 폼에 있는 선택지 그대로. 없는 문항은 글로 쓴다.
// Q15는 폼 선택지를 줄인 표현이다 (화면에 보이는 응답은 원문 그대로 받는다).
const YN = ["예", "아니오"];
export const OPTIONS: Record<string, string[]> = {
  Q04: ["여성 Woman", "남성 Man", "논바이너리 또는 젠더 비순응 Non-binary or gender non-conforming", "응답을 원하지 않음 Prefer not to respond"],
  Q05: ["미성년자(20세 미만)", "장애인", "임산부", "60세 이상 노인", "해당 없음", "기타"],
  Q06: ["영어", "아랍어", "프랑스어", "러시아어", "스페인어", "중국어", "기타"],
  Q09: ["한국 내 지역 체류", "외국인보호소", "출입국항 (예. 공항, 항만)", "기타"],
  Q10: ["동거 가족 없음", "배우자", "미성년 자녀 1명", "미성년 자녀 2명", "미성년 자녀 3명", "미성년 자녀 4명", "미성년 자녀 5명", "미성년 자녀 6명", "기타"],
  Q12: ["G-1-5 (난민신청자)", "G-1-6 (인도적체류자)", "G-1-99", "미등록체류", "기타"],
  Q14: ["처음 신청", "거부 후 재신청"],
  Q15: ["1차 심사 중", "1차 심사 완료 및 불복 전", "이의신청 중", "이의신청 완료 및 소제기 전", "1심 중", "1심 완료 및 불복 전", "2심 중", "2심 완료 및 불복 전", "3심 중", "기타"],
  Q19: ["인종 때문에", "종교 때문에", "정치적 견해 때문에", "기타"],
  Q25: ["처음 신청", "거부 후 재신청"],
  Q33: YN,
  Q36: YN,
  Q41: ["미제기", "1심 제기", "2심까지 제기", "3심까지 제기"],
  Q44: YN,
  Q50: YN,
  Q57: YN,
  Q69: YN,
  Q73: ["네. 동의합니다.", "아니오. 동의하지 않습니다."],
};
