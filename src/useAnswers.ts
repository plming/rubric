import { useRef, useState } from "react";
import type { Answer } from "./domain.ts";
import { exam } from "./exam.ts";

const key = `self-grading:${exam.schoolYear}:${exam.subject}:answers:v2`;
/** 모델이나 프롬프트를 바꾸면 올린다. 답안은 남고 옛 채점 결과만 버려진다. */
const gradingVersion = 3;
const gradedWith = JSON.stringify([gradingVersion, exam.questions]);

/** 사용자의 답안. 바꾸면 화면에 반영하고 브라우저에도 저장한다. */
export function useAnswers() {
  const [answers, setAnswers] = useState(readAnswers);
  /** 오래 걸리는 작업이 끝난 뒤에도 가장 최근 답안을 읽을 수 있게 둔다. */
  const latestAnswersRef = useRef(answers);
  const [draftMessage, setDraftMessage] =
    useState("이 브라우저에 자동으로 저장해요.");

  function changeAnswers(next: Answer[]) {
    latestAnswersRef.current = next;
    setAnswers(next);
    try {
      saveAnswers(next);
      setDraftMessage("이 브라우저에 자동으로 저장해요.");
    } catch {
      setDraftMessage(
        "답안을 저장하지 못했어요. 창을 닫기 전에 복사해 두세요.",
      );
    }
  }

  return { answers, latestAnswersRef, changeAnswers, draftMessage };
}

function readAnswers(): Answer[] {
  try {
    const stored = localStorage.getItem(key);
    if (!stored) return [];
    const data = JSON.parse(stored) as {
      gradedWith: string;
      answers: Answer[];
    };
    if (data.gradedWith === gradedWith) return data.answers;
    return data.answers.map((answer) => ({
      ...answer,
      gradingResults: undefined,
    }));
  } catch {
    // 브라우저가 저장소를 막아 두면 읽기만 해도 오류가 난다. 그래도 채점은 할 수 있게 빈 답안으로 시작한다.
    return [];
  }
}

function saveAnswers(answers: Answer[]) {
  localStorage.setItem(key, JSON.stringify({ gradedWith, answers }));
}
