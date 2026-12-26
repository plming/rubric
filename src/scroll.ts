/** 모델과 화면은 같은 GPU를 쓴다. 스크롤이 끊기지 않도록 이 시각까지는 다음 채점을 미룬다. */
let quietAt = 0;

export function delayGrading(milliseconds: number) {
  quietAt = Math.max(quietAt, performance.now() + milliseconds);
}

export async function waitForScrollEnd() {
  while (quietAt > performance.now()) {
    await new Promise((resolve) =>
      setTimeout(resolve, quietAt - performance.now()),
    );
  }
}

for (const name of ["wheel", "touchmove", "scroll"]) {
  window.addEventListener(name, () => delayGrading(180), {
    passive: true,
    capture: true,
  });
}
