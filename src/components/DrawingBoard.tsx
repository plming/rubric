import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import type { Stroke } from "../domain.ts";
import { drawingHeight, drawStrokes } from "../drawing.ts";

/** 그림 답안을 그리는 칸 */
export function DrawingBoard({
  name,
  strokes,
  isReadOnly,
  onChange,
}: {
  name: string;
  strokes: Stroke[];
  isReadOnly: boolean;
  onChange: (strokes: Stroke[]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** 지금 긋고 있는 획. 점이 늘 때마다 컴포넌트를 다시 그리지 않도록 상태가 아닌 ref에 둔다. */
  const currentRef = useRef<Stroke>(undefined);
  const [isDrawing, setIsDrawing] = useState(false);

  function paint() {
    const canvas = canvasRef.current!;
    const width = Math.round(canvas.clientWidth * devicePixelRatio);
    if (!width) return;
    const height = Math.round(width * drawingHeight);
    const context = canvas.getContext("2d")!;
    // 크기를 다시 정하면 메모리도 새로 잡으므로, 크기가 바뀌지 않으면 지우기만 한다.
    if (canvas.width === width && canvas.height === height) {
      context.clearRect(0, 0, width, height);
    } else {
      canvas.width = width;
      canvas.height = height;
    }
    context.strokeStyle = getComputedStyle(canvas).color;
    const current = currentRef.current;
    drawStrokes(
      context,
      current ? [...strokes, current] : strokes,
      width,
      0,
      0,
      2.5 * devicePixelRatio,
    );
  }

  // 획이나 칸의 크기, 화면 모드(라이트·다크)가 바뀌면 다시 그린다.
  const repaint = useEffectEvent(paint);
  useEffect(() => {
    repaint();
    const observer = new ResizeObserver(repaint);
    observer.observe(canvasRef.current!);
    const darkMode = matchMedia("(prefers-color-scheme: dark)");
    darkMode.addEventListener("change", repaint);
    return () => {
      observer.disconnect();
      darkMode.removeEventListener("change", repaint);
    };
  }, [strokes]);

  function addPoint({
    clientX,
    clientY,
  }: {
    clientX: number;
    clientY: number;
  }) {
    const { left, top, width } = canvasRef.current!.getBoundingClientRect();
    const round = (value: number) => Math.round(value * 1000) / 1000;
    currentRef.current?.push([
      round((clientX - left) / width),
      round((clientY - top) / width),
    ]);
  }

  function finishStroke(event: PointerEvent) {
    if (!currentRef.current || !event.isPrimary) return;
    onChange([...strokes, currentRef.current]);
    currentRef.current = undefined;
    setIsDrawing(false);
  }

  return (
    <div className="drawing-board">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={name}
        style={{ aspectRatio: 1 / drawingHeight }}
        onPointerDown={(event) => {
          if (isReadOnly || !event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          currentRef.current = [];
          setIsDrawing(true);
          addPoint(event);
          paint();
        }}
        onPointerMove={(event) => {
          if (!currentRef.current || !event.isPrimary) return;
          // 브라우저가 한 번에 모아 보낸 중간 점까지 넣어야 선이 매끄럽다.
          for (const point of event.nativeEvent.getCoalescedEvents?.() ?? [
            event,
          ])
            addPoint(point);
          paint();
        }}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      />
      {!strokes.length && !isDrawing && <p>여기에 그림을 그려 주세요.</p>}
      {strokes.length > 0 && (
        <button
          type="button"
          disabled={isReadOnly}
          onClick={() => onChange(strokes.slice(0, -1))}
        >
          되돌리기
        </button>
      )}
    </div>
  );
}
