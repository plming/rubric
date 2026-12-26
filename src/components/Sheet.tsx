import type { ReactNode } from "react";
import { Link } from "react-router";
import { answerSheets } from "../answer-sheet.ts";
import type { Question } from "../domain.ts";
import { exam } from "../exam.ts";

/** 답안지 한 쪽의 양식. 문항 칸은 children으로 받는다. */
export function Sheet({
  paper,
  page,
  children,
}: {
  paper: Question["paper"];
  page: number;
  children: ReactNode;
}) {
  const headingId = `heading-${paper}-${page}`;

  return (
    <section
      id={`sheet-${paper}-${page}`}
      className={`sheet sheet-${paper.toLowerCase()}-${page}`}
      tabIndex={-1}
      aria-labelledby={headingId}
    >
      <header className="sheet-title">
        <span className="sheet-period">{answerSheets[paper].period}교시</span>
        <h3 id={headingId}>
          <span>
            {exam.schoolYear}학년도 중등학교교사 임용후보자 선정경쟁시험
          </span>{" "}
          <strong>제1차 시험 답안지</strong>
        </h3>
      </header>
      <div className="sheet-meta">
        <div className="sheet-field sheet-booklet">
          <strong>전공 {paper}</strong>
          <span>전용 답안지</span>
        </div>
        <nav
          className="sheet-pages"
          aria-label={`전공 ${paper} 답안지 쪽 이동`}
        >
          <span>쪽 번호</span>
          {[1, 2].map((number) => (
            <Link
              key={number}
              to={`?paper=${paper}#sheet-${paper}-${number}`}
              aria-label={`${number}쪽`}
              aria-current={number === page ? "page" : undefined}
            >
              {number}
            </Link>
          ))}
        </nav>
        <div className="sheet-field">
          <span>응시 과목</span>
          <strong>{exam.subject}</strong>
        </div>
      </div>
      <div className="answer-grid">{children}</div>
    </section>
  );
}
