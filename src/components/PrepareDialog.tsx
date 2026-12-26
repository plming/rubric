import { useEffect, useRef } from "react";
import { modelSize } from "../model-files.ts";

/** 채점하기를 눌렀는데 AI가 아직 없을 때, 받기 전에 크기와 다음에 일어날 일을 알려 준다. */
export function PrepareDialog({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => dialogRef.current!.showModal(), []);
  return (
    <dialog
      ref={dialogRef}
      className="prepare-dialog"
      aria-labelledby="prepare-title"
      onClose={onClose}
    >
      <h2 id="prepare-title">채점할 AI를 준비할게요</h2>
      <p>
        처음 한 번만 약 {modelSize}를 받으면 돼요.
        <br />
        와이파이에서 받는 걸 추천해요.
      </p>
      <div className="dialog-actions">
        <button type="button" onClick={() => dialogRef.current!.close()}>
          닫기
        </button>
        <button type="button" className="primary" onClick={onConfirm}>
          받고 채점하기
        </button>
      </div>
    </dialog>
  );
}
