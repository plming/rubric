type MarkShape = "circle" | "triangle" | "slash";

const paths: Record<MarkShape, string> = {
  circle: "M41 10C25 5 9 17 9 34c0 14 10 22 23 22s23-10 23-23C55 19 45 9 29 11",
  triangle: "M33 8C26 24 17 40 8 53c16-2 32-2 48-1C48 38 40 23 31 9",
  slash: "M50 9C38 24 26 40 13 56",
};

/** 빨간 펜으로 그린 채점 표시. 다 맞으면 동그라미, 일부만 맞으면 세모, 틀리면 빗금이다. */
export function Mark({ score, points }: { score: number; points: number }) {
  const shape =
    score === points ? "circle" : score === 0 ? "slash" : "triangle";
  return (
    <svg
      viewBox="0 0 64 64"
      className={`mark mark-${shape}`}
      aria-hidden="true"
    >
      <path d={paths[shape]} pathLength="1" />
    </svg>
  );
}

export const scoreFormat = new Intl.NumberFormat("ko-KR", {
  maximumFractionDigits: 4,
});
